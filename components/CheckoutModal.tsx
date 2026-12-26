"use client";

import React, { useState, useEffect, useRef } from "react";
import Image from "next/image";
import confetti from "canvas-confetti";
import {
  X,
  Mail,
  ShieldCheck,
  Zap,
  CheckCircle,
  Copy,
  Check,
  ExternalLink,
  Headset,
  AlertCircle,
  ArrowRight,
  QrCode,
  Smartphone,
  Lock,
  Coins,
  Wallet,
  Ticket,
  Tag,
  Percent,
} from "lucide-react";
import { useCart } from "@/lib/cart-context";
import { useCurrency } from "@/lib/currency-context";
import { ProductIcon } from "./ProductIcons";
import { APP_CONFIG } from "@/lib/config";
import { TurnstileWidget } from "./TurnstileWidget";

interface FamGatewayOrder {
  order_id: string;
  amount: number | string;
  payable_amount: number | string;
  quantity?: number;
  upi_id?: string;
  qr_url: string;
  checkout_url: string;
  upi_intent: string;
  expires_at_ist?: string;
}

interface CryptoOrderData {
  order_id: string;
  amount_inr: number;
  amount_usd: number;
  quantity: number;
  merchant_id: string;
  email: string;
  productName: string;
}

async function safeReadJson(res: Response): Promise<Record<string, any>> {
  try {
    const raw = await res.text();
    if (!raw || !raw.trim()) return {};
    return JSON.parse(raw);
  } catch {
    return {};
  }
}

interface CredentialResult {
  id?: string;
  email: string;
  emailPassword?: string;
  discordPassword?: string;
  password?: string;
  token?: string;
  domain?: string;
  twoFactorKey?: string;
  keyweb?: string;
  productName?: string;
  productId?: string;
  fields?: Record<string, string>;
}

export function CheckoutModal() {
  const {
    isCheckoutOpen,
    setIsCheckoutOpen,
    checkoutProduct,
    checkoutQuantity,
    setCheckoutQuantity,
    items,
    subtotal,
    clearCart,
  } = useCart();
  const { currency, formatPrice, inrToUsdRate } = useCurrency();

  const ACTIVE_ORDER_STORAGE_KEY = "trinitymart_active_checkout_v2";

  // Selected payment gateway method: "upi" (FamGateway) or "crypto" (Atlos)
  const [paymentMethod, setPaymentMethod] = useState<"upi" | "crypto">("upi");
  const [email, setEmail] = useState("");
  const [emailError, setEmailError] = useState("");
  const [loading, setLoading] = useState(false);
  const [order, setOrder] = useState<FamGatewayOrder | null>(null);
  const [cryptoOrder, setCryptoOrder] = useState<CryptoOrderData | null>(null);
  const [paymentStatus, setPaymentStatus] = useState<
    "idle" | "pending" | "underpaid" | "success" | "failed"
  >("idle");
  const [timeLeft, setTimeLeft] = useState(300);
  const [expiredOrderId, setExpiredOrderId] = useState<string>("");
  const [underpaidInfo, setUnderpaidInfo] = useState<{
    orderId: string;
    expectedAmount: number;
    paidAmount: number;
    remainingAmount: number;
    expectedUsd?: number;
    paidUsd?: number;
    remainingUsd?: number;
    message?: string;
  } | null>(null);
  const [topupMethod, setTopupMethod] = useState<"upi" | "crypto">("upi");
  const [topupTurnstileToken, setTopupTurnstileToken] = useState("");
  const [topupTurnstileReady, setTopupTurnstileReady] = useState(false);
  const [topupTurnstileReset, setTopupTurnstileReset] = useState(0);
  const [topupLoading, setTopupLoading] = useState(false);
  const [topupError, setTopupError] = useState("");
  const [deliveredCreds, setDeliveredCreds] = useState<CredentialResult | null>(
    null,
  );
  const [deliveredList, setDeliveredList] = useState<CredentialResult[]>([]);
  const [failReason, setFailReason] = useState("");
  const [copiedField, setCopiedField] = useState("");
  const [showCancelConfirm, setShowCancelConfirm] = useState(false);

  // Bank UTR submission & verification state (for UPI)
  const [utrInput, setUtrInput] = useState("");
  const [verifyingPayment, setVerifyingPayment] = useState(false);
  const [verificationError, setVerificationError] = useState("");

  // Blockchain Transaction Hash (TxID) verification state (for Crypto)
  const [cryptoHashInput, setCryptoHashInput] = useState("");
  const [verifyingCryptoHash, setVerifyingCryptoHash] = useState(false);
  const [cryptoHashError, setCryptoHashError] = useState("");
  const [cryptoHashNotice, setCryptoHashNotice] = useState("");
  const [mempoolDetected, setMempoolDetected] = useState(false);

  // Coupon / Promo code state
  const [couponInput, setCouponInput] = useState("");
  const [appliedCoupon, setAppliedCoupon] = useState<{
    code: string;
    discountAmount: number;
    discountType: string;
    discountValue: number;
  } | null>(null);
  const [couponLoading, setCouponLoading] = useState(false);
  const [couponError, setCouponError] = useState("");
  const [couponSuccessMsg, setCouponSuccessMsg] = useState("");
  const [turnstileToken, setTurnstileToken] = useState("");
  const [turnstileReady, setTurnstileReady] = useState(false);
  const [turnstileReset, setTurnstileReset] = useState(0);

  const pollIntervalRef = useRef<NodeJS.Timeout | null>(null);
  const isPollingRef = useRef(false);

  // Lazy-load Atlos payment script only when checkout modal opens
  useEffect(() => {
    if (!isCheckoutOpen || typeof window === "undefined") return;
    if ((window as any).atlos || document.querySelector('script[src="https://atlos.io/packages/app/atlos.js"]')) {
      return;
    }
    const script = document.createElement("script");
    script.src = "https://atlos.io/packages/app/atlos.js";
    script.async = true;
    document.body.appendChild(script);
  }, [isCheckoutOpen]);

  // Automatically recommend crypto for USD users and UPI for INR users (after states are initialized)
  useEffect(() => {
    if (isCheckoutOpen && paymentStatus === "idle") {
      if (currency === "USD") {
        setPaymentMethod("crypto");
      } else {
        setPaymentMethod("upi");
      }
    }
  }, [isCheckoutOpen, currency, paymentStatus]);

  // Determine active purchase items & total amount
  const isSingleProduct = checkoutProduct !== null;
  const activeQuantity = isSingleProduct
    ? Math.max(1, checkoutQuantity || 1)
    : items.reduce((acc, curr) => acc + curr.quantity, 0);
  const rawSubtotal = isSingleProduct
    ? checkoutProduct.price * activeQuantity
    : subtotal;
  const currentTitle = isSingleProduct
    ? checkoutProduct.name
    : `${items.length} items in cart`;

  // Apply coupon discount if active (keep minimum 1 INR for gateway processing)
  const discountAmount = appliedCoupon ? appliedCoupon.discountAmount : 0;
  const currentTotal = Math.max(1, Math.round(rawSubtotal - discountAmount));

  // Calculated USD amount for Atlos crypto gateway
  const inrRate = inrToUsdRate || APP_CONFIG.inrToUsdRate || 0.01;
  const equivalentUsd = Math.max(
    0.01,
    Number((currentTotal * inrRate).toFixed(2)),
  );

  const isOutOfStock = isSingleProduct
    ? !checkoutProduct.inStock ||
      (checkoutProduct.stockCount !== undefined &&
        checkoutProduct.stockCount <= 0)
    : items.some(
        (item) =>
          !item.product.inStock ||
          (item.product.stockCount !== undefined &&
            item.product.stockCount <= 0),
      );

  // Poll for payment confirmation (supports both UPI and Atlos Crypto auto-checks)
  const startPolling = (
    orderId: string,
    emailToPoll?: string,
    method: "upi" | "crypto" = paymentMethod,
  ) => {
    if (pollIntervalRef.current) clearInterval(pollIntervalRef.current);
    const targetEmail = (emailToPoll || email).trim().toLowerCase();

    pollIntervalRef.current = setInterval(async () => {
      // Guard against overlapping poll requests choking browser socket pool
      if (isPollingRef.current) return;
      isPollingRef.current = true;

      try {
        const queryParams = new URLSearchParams({
          order_id: orderId,
          orderId,
          method,
        });
        if (targetEmail) queryParams.set("email", targetEmail);

        const res = await fetch(
          `/api/confirm-payment?${queryParams.toString()}`,
          {
            cache: "no-store",
          },
        );
        const data = await safeReadJson(res);

        // Automatic mempool detection indicator
        if (data.status === "mempool_detected") {
          setMempoolDetected(true);
        } else if (
          data.status === "COMPLETED" ||
          data.status === "SUCCESS" ||
          data.status === "confirmed"
        ) {
          if (pollIntervalRef.current) clearInterval(pollIntervalRef.current);
          setPaymentStatus("success");
          if (
            data.credentials &&
            Array.isArray(data.credentials) &&
            data.credentials.length > 0
          ) {
            setDeliveredCreds(data.credentials[0]);
            setDeliveredList(data.credentials);
          } else if (data.credential) {
            setDeliveredCreds(data.credential);
          }

          // Confetti explosion
          confetti({
            particleCount: 100,
            spread: 70,
            origin: { y: 0.6 },
          });
        } else if (data.status === "underpaid" || data.underpaid === true) {
          if (pollIntervalRef.current) clearInterval(pollIntervalRef.current);
          setUnderpaidInfo({
            orderId: data.orderId || orderId,
            expectedAmount: Number(data.expectedAmount) || currentTotal,
            paidAmount: Number(data.paidAmount) || 0,
            remainingAmount: Number(data.remainingAmount) || 1,
            expectedUsd: data.expectedUsd,
            paidUsd: data.paidUsd,
            remainingUsd: data.remainingUsd,
            message: data.message,
          });
          setTopupError("");
          setPaymentStatus("underpaid");
        } else if (data.status === "FAILED" || data.status === "failed") {
          if (pollIntervalRef.current) clearInterval(pollIntervalRef.current);
          setExpiredOrderId(orderId);
          setPaymentStatus("failed");
          setFailReason(
            data.message || data.reason || "Payment transaction was rejected.",
          );
        }
      } catch (err) {
        console.warn("Polling payment error:", err);
      } finally {
        isPollingRef.current = false;
      }
    }, 2500);
  };

  // Restore active payment session across page refreshes or accidental reloads
  useEffect(() => {
    try {
      const savedRaw = localStorage.getItem(ACTIVE_ORDER_STORAGE_KEY);
      if (savedRaw) {
        const saved = JSON.parse(savedRaw);
        const age = Date.now() - (saved.timestamp || 0);
        // Valid for up to 15 minutes
        if (age < 15 * 60 * 1000 && (saved.order || saved.cryptoOrder)) {
          setEmail(saved.email || "");
          if (saved.order) setOrder(saved.order);
          if (saved.cryptoOrder) setCryptoOrder(saved.cryptoOrder);
          if (saved.paymentMethod) setPaymentMethod(saved.paymentMethod);
          setPaymentStatus(saved.paymentStatus || "pending");
          if (saved.timeLeft) {
            const remaining = Math.max(
              10,
              saved.timeLeft - Math.floor(age / 1000),
            );
            setTimeLeft(remaining);
          }
          if (saved.deliveredCreds) setDeliveredCreds(saved.deliveredCreds);
          if (saved.deliveredList) setDeliveredList(saved.deliveredList);
          setIsCheckoutOpen(true);

          if (saved.paymentStatus === "pending") {
            const activeId =
              saved.cryptoOrder?.order_id || saved.order?.order_id;
            if (activeId) {
              startPolling(activeId, saved.email, saved.paymentMethod || "upi");
            }
          }
        } else {
          localStorage.removeItem(ACTIVE_ORDER_STORAGE_KEY);
        }
      }
    } catch (e) {
      console.warn("Could not restore active checkout:", e);
    }
  }, []);

  // Save active order state to localStorage whenever pending or success
  useEffect(() => {
    if (paymentStatus === "pending" && (order || cryptoOrder)) {
      try {
        localStorage.setItem(
          ACTIVE_ORDER_STORAGE_KEY,
          JSON.stringify({
            order,
            cryptoOrder,
            paymentMethod,
            email,
            paymentStatus,
            timeLeft,
            timestamp: Date.now(),
            deliveredCreds,
            deliveredList,
          }),
        );
      } catch {}
    } else if (paymentStatus === "success" && (order || cryptoOrder)) {
      try {
        localStorage.setItem(
          ACTIVE_ORDER_STORAGE_KEY,
          JSON.stringify({
            order,
            cryptoOrder,
            paymentMethod,
            email,
            paymentStatus,
            timestamp: Date.now(),
            deliveredCreds,
            deliveredList,
          }),
        );
      } catch {}
    } else if (paymentStatus === "idle" || paymentStatus === "failed") {
      try {
        localStorage.removeItem(ACTIVE_ORDER_STORAGE_KEY);
      } catch {}
    }
  }, [
    paymentStatus,
    order,
    cryptoOrder,
    paymentMethod,
    email,
    timeLeft,
    deliveredCreds,
    deliveredList,
  ]);

  // Dispatch beacon when user cuts, refreshes, cancels, or closes the payment window
  const notifyWindowCut = (isCancel: boolean = false) => {
    const activeId = cryptoOrder?.order_id || order?.order_id;
    if (!activeId) return;
    const targetEmail = email?.trim().toLowerCase();
    const payload = JSON.stringify({
      orderId: activeId,
      email: targetEmail,
      method: paymentMethod,
      ...(isCancel ? { cancelled: true } : {}),
    });
    try {
      if (typeof navigator !== "undefined" && navigator.sendBeacon) {
        const blob = new Blob([payload], { type: "application/json" });
        navigator.sendBeacon("/api/payment/on-window-cut", blob);
      } else {
        fetch("/api/payment/on-window-cut", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: payload,
          keepalive: true,
        }).catch(() => {});
      }
    } catch (e) {
      console.warn("Could not send window-cut beacon:", e);
    }
  };

  // Window beforeunload & pagehide protection:
  // Warns user if they refresh, and automatically dispatches a beacon so server continues
  // monitoring the gateway and auto-sends the fulfillment email even if window is cut!
  useEffect(() => {
    if (paymentStatus !== "pending") return;

    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      notifyWindowCut();
      e.preventDefault();
      e.returnValue =
        "Payment in progress! Safe to close if paid: your credentials will automatically be sent to your email.";
      return e.returnValue;
    };

    const handlePageHide = () => {
      notifyWindowCut();
    };

    window.addEventListener("beforeunload", handleBeforeUnload);
    window.addEventListener("pagehide", handlePageHide);
    return () => {
      window.removeEventListener("beforeunload", handleBeforeUnload);
      window.removeEventListener("pagehide", handlePageHide);
    };
  }, [paymentStatus, order, cryptoOrder, email, paymentMethod]);

  // Reset modal state on close
  const handleClose = () => {
    if (paymentStatus === "pending") {
      notifyWindowCut();
    }
    setIsCheckoutOpen(false);
    if (paymentStatus === "success") {
      clearCart();
      try {
        localStorage.removeItem(ACTIVE_ORDER_STORAGE_KEY);
      } catch {}
    }
    setOrder(null);
    setCryptoOrder(null);
    setPaymentStatus("idle");
    setUtrInput("");
    setVerificationError("");
    setCryptoHashInput("");
    setCryptoHashError("");
    setCryptoHashNotice("");
    setMempoolDetected(false);
    setShowCancelConfirm(false);
    setUnderpaidInfo(null);
    setExpiredOrderId("");
    setTopupError("");
    setTopupTurnstileToken("");
    setAppliedCoupon(null);
    setCouponInput("");
    setCouponError("");
    setCouponSuccessMsg("");
    setTurnstileToken("");
    setTurnstileReset((n) => n + 1);
    isPollingRef.current = false;
    if (pollIntervalRef.current) clearInterval(pollIntervalRef.current);
  };

  const handleForceClose = () => {
    if (paymentStatus === "pending") {
      notifyWindowCut(true);
    }
    try {
      localStorage.removeItem(ACTIVE_ORDER_STORAGE_KEY);
    } catch {}
    handleClose();
  };

  // Coupon application logic
  const handleApplyCoupon = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const clean = couponInput.trim().toUpperCase();
    if (!clean) {
      setCouponError("Please enter a coupon code");
      return;
    }
    setCouponError("");
    setCouponLoading(true);
    try {
      const res = await fetch("/api/coupons/validate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          code: clean,
          amount: rawSubtotal,
        }),
      });
      const data = await safeReadJson(res);
      if (!res.ok || !data.valid) {
        setCouponError(data.error || "Invalid coupon code");
        setAppliedCoupon(null);
      } else {
        setAppliedCoupon({
          code: data.code,
          discountAmount: data.discountAmount,
          discountType: data.discountType,
          discountValue: data.discountValue,
        });
        setCouponSuccessMsg(data.message || `Coupon ${data.code} applied!`);
        setCouponError("");
      }
    } catch {
      setCouponError("Could not validate coupon. Please try again.");
    } finally {
      setCouponLoading(false);
    }
  };

  const handleRemoveCoupon = () => {
    setAppliedCoupon(null);
    setCouponInput("");
    setCouponSuccessMsg("");
    setCouponError("");
  };

  // Timer countdown: perform one final live gateway verification & background sync on timeout
  useEffect(() => {
    if (paymentStatus !== "pending") return;
    const interval = setInterval(() => {
      setTimeLeft((prev) => {
        if (prev <= 1) {
          clearInterval(interval);
          const activeId = cryptoOrder?.order_id || order?.order_id || "";
          if (activeId) {
            setExpiredOrderId(activeId);
            notifyWindowCut(false);
            const targetEmail = email.trim().toLowerCase();
            fetch(
              `/api/confirm-payment?orderId=${encodeURIComponent(activeId)}&method=${encodeURIComponent(paymentMethod)}${targetEmail ? `&email=${encodeURIComponent(targetEmail)}` : ""}`,
              { cache: "no-store" }
            )
              .then(safeReadJson)
              .then((finalData) => {
                if (finalData.status === "confirmed") {
                  setPaymentStatus("success");
                  if (Array.isArray(finalData.credentials) && finalData.credentials.length > 0) {
                    setDeliveredCreds(finalData.credentials[0]);
                    setDeliveredList(finalData.credentials);
                  } else if (finalData.credential) {
                    setDeliveredCreds(finalData.credential);
                  }
                  return;
                }
                if (finalData.status === "underpaid" || finalData.underpaid) {
                  setUnderpaidInfo({
                    orderId: finalData.orderId || activeId,
                    expectedAmount: Number(finalData.expectedAmount) || currentTotal,
                    paidAmount: Number(finalData.paidAmount) || 0,
                    remainingAmount: Number(finalData.remainingAmount) || 1,
                    expectedUsd: finalData.expectedUsd,
                    paidUsd: finalData.paidUsd,
                    remainingUsd: finalData.remainingUsd,
                    message: finalData.message,
                  });
                  setPaymentStatus("underpaid");
                  return;
                }
                setPaymentStatus("failed");
                setFailReason(
                  "Payment session expired (5 minutes). If you already sent payment, click 'Check Live Order Status' below — your keys & email auto-deliver as soon as settled."
                );
              })
              .catch(() => {
                setPaymentStatus("failed");
                setFailReason(
                  "Payment session expired (5 minutes). If you already paid, check your Order Status page to sync & claim credentials."
                );
              });
          } else {
            setPaymentStatus("failed");
            setFailReason("Payment session expired (5 minutes). Please try again.");
          }
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(interval);
  }, [paymentStatus, cryptoOrder, order, email, paymentMethod, currentTotal]);

  // Clean up poll on unmount
  useEffect(() => {
    return () => {
      if (pollIntervalRef.current) clearInterval(pollIntervalRef.current);
    };
  }, []);

  // Helper to launch Atlos Crypto Payment modal
  const handleOpenAtlosModal = (customCrypto?: CryptoOrderData) => {
    const activeCrypto = customCrypto || cryptoOrder;
    const targetOrderId = activeCrypto?.order_id || order?.order_id;
    const targetUsd = activeCrypto?.amount_usd || equivalentUsd;
    const merchantId =
      activeCrypto?.merchant_id ||
      APP_CONFIG.atlosMerchantId ||
      process.env.ATLOS_MERCHANT_ID ||
      process.env.ATLOS_MERCHANT_ID ||
      "ADK7QABYR0";

    if (!targetOrderId) return;

    if (typeof window !== "undefined" && (window as any).atlos) {
      try {
        (window as any).atlos.Pay({
          merchantId: merchantId || "demo",
          orderId: targetOrderId,
          orderAmount: targetUsd,
          orderCurrency: "USD",
          userEmail: email,
          theme: "light",
          onSuccess: (blockchain: string, asset: string, txid: string) => {
            console.log(
              "Atlos tx broadcast detected:",
              blockchain,
              asset,
              txid,
            );
            setMempoolDetected(true);
            if (txid) {
              setCryptoHashInput(txid);
              // Immediately auto-verify and fulfill order with broadcast txid
              handleConfirmWithCryptoHash(txid);
            }
          },
          onCompleted: () => {
            console.log("Atlos onCompleted callback triggered");
            startPolling(targetOrderId, email, "crypto");
          },
          onCanceled: () => {
            console.log("Atlos modal closed");
          },
        });
      } catch (err) {
        console.warn("Could not invoke atlos.Pay:", err);
      }
    } else {
      console.warn("Atlos widget script not loaded yet");
    }
  };

  const handleInitiatePayment = async (e: React.FormEvent) => {
    e.preventDefault();

    if (isOutOfStock) {
      setEmailError(
        isSingleProduct
          ? `"${checkoutProduct.name}" is currently out of stock.`
          : "Your cart contains out-of-stock items. Please remove them before checkout.",
      );
      return;
    }

    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setEmailError("Please enter a valid email to receive your keys/receipt.");
      return;
    }
    if (turnstileReady && !turnstileToken) {
      setEmailError("Please complete the Cloudflare security check before proceeding.");
      return;
    }
    setEmailError("");
    setLoading(true);

    try {
      const quantity = activeQuantity;

      const cartItemsPayload = isSingleProduct
        ? [
            {
              productId: checkoutProduct.id,
              productName: checkoutProduct.name,
              quantity: activeQuantity,
              price: checkoutProduct.price,
            },
          ]
        : items.map((item) => ({
            productId: item.product.id,
            productName: item.product.name,
            quantity: item.quantity,
            price: item.product.price,
          }));

      if (paymentMethod === "crypto") {
        const res = await fetch("/api/crypto/create-order", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            email: cleanEmail,
            quantity,
            amount: currentTotal,
            productId: isSingleProduct ? checkoutProduct.id : "cart",
            productName: currentTitle,
            cartItems: cartItemsPayload,
            couponCode: appliedCoupon?.code,
            discountAmount,
            turnstileToken,
          }),
        });

        const json = await safeReadJson(res);
        if (!res.ok || json.error || !json.data) {
          setEmailError(
            json.error ||
              "Unable to generate live Atlos crypto checkout session. Please try again.",
          );
          setTurnstileReset((n) => n + 1);
        } else {
          const cryptoData: CryptoOrderData = json.data;
          setCryptoOrder(cryptoData);
          setOrder({
            order_id: cryptoData.order_id,
            amount: currentTotal,
            payable_amount: cryptoData.amount_usd,
            quantity: activeQuantity,
            qr_url: "",
            checkout_url: "",
            upi_intent: "",
          });
          setPaymentStatus("pending");
          setTimeLeft(300);
          setTurnstileReset((n) => n + 1);
          startPolling(cryptoData.order_id, cleanEmail, "crypto");
          handleOpenAtlosModal(cryptoData);
        }
      } else {
        const res = await fetch("/api/famgateway/create-order", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            email: cleanEmail,
            quantity,
            amount: currentTotal,
            productId: isSingleProduct ? checkoutProduct.id : "cart",
            productName: currentTitle,
            cartItems: cartItemsPayload,
            couponCode: appliedCoupon?.code,
            discountAmount,
            turnstileToken,
          }),
        });

        const json = await safeReadJson(res);
        if (!res.ok || json.error || !json.data) {
          setEmailError(
            json.error ||
              "Unable to generate live UPI payment session. Please try again.",
          );
          setTurnstileReset((n) => n + 1);
        } else {
          setOrder(json.data);
          setPaymentStatus("pending");
          setTimeLeft(300);
          setTurnstileReset((n) => n + 1);
          startPolling(json.data.order_id, cleanEmail, "upi");
        }
      }
    } catch {
      setEmailError(
        "Failed to connect to payment gateway. Please check your internet connection.",
      );
      setTurnstileReset((n) => n + 1);
    } finally {
      setLoading(false);
    }
  };

  // Verify and confirm payment with Blockchain Transaction Hash (TxID)
  const handleConfirmWithCryptoHash = async (providedHash?: string) => {
    const targetOrderId = cryptoOrder?.order_id || order?.order_id;
    if (!targetOrderId) return;

    const finalHash = (providedHash || cryptoHashInput).trim();
    if (!finalHash) {
      setCryptoHashError(
        "Please enter your blockchain Transaction Hash (TxID).",
      );
      return;
    }

    setVerifyingCryptoHash(true);
    setCryptoHashError("");
    setCryptoHashNotice("");

    try {
      const res = await fetch("/api/crypto/verify-hash", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          orderId: targetOrderId,
          email,
          txHash: finalHash,
        }),
      });

      const data = await safeReadJson(res);
      if (data.status === "underpaid" || data.underpaid === true) {
        if (pollIntervalRef.current) clearInterval(pollIntervalRef.current);
        setUnderpaidInfo({
          orderId: data.orderId || cryptoOrder?.order_id || order?.order_id || "",
          expectedAmount: Number(data.expectedAmount) || currentTotal,
          paidAmount: Number(data.paidAmount) || 0,
          remainingAmount: Number(data.remainingAmount) || 1,
          expectedUsd: data.expectedUsd,
          paidUsd: data.paidUsd,
          remainingUsd: data.remainingUsd,
          message: data.message,
        });
        setTopupError("");
        setPaymentStatus("underpaid");
      } else if (res.ok && data.success) {
        if (pollIntervalRef.current) clearInterval(pollIntervalRef.current);
        setPaymentStatus("success");
        if (
          data.credentials &&
          Array.isArray(data.credentials) &&
          data.credentials.length > 0
        ) {
          setDeliveredCreds(data.credentials[0]);
          setDeliveredList(data.credentials);
        } else if (data.credential) {
          setDeliveredCreds(data.credential);
        }

        confetti({
          particleCount: 120,
          spread: 80,
          origin: { y: 0.6 },
        });
      } else if (data.pendingVerification) {
        setMempoolDetected(true);
        setCryptoHashNotice(
          data.message ||
            "Payment detected in Atlos mempool for your order. Your stock is locked and auto-delivery will email you shortly."
        );
      } else {
        setCryptoHashError(
          data.error ||
            "Transaction verification failed. Please check the TxID or allow 30-60 seconds for blockchain confirmation.",
        );
      }
    } catch {
      setCryptoHashError("Network error while verifying transaction hash.");
    } finally {
      setVerifyingCryptoHash(false);
    }
  };

  // Confirm payment in database with UTR (for UPI)
  const handleConfirmWithUtr = async (providedUtr?: string) => {
    if (!order) return;
    setVerifyingPayment(true);
    setVerificationError("");

    const finalUtr = (providedUtr || utrInput).trim();
    if (!finalUtr) {
      setVerificationError(
        "Please enter your 12-digit UPI Bank Reference / UTR number.",
      );
      setVerifyingPayment(false);
      return;
    }
    if (!/^\d{12}$/.test(finalUtr)) {
      setVerificationError(
        "Invalid UTR: Bank Transaction Reference must be exactly 12 numeric digits (e.g. 423456789012).",
      );
      setVerifyingPayment(false);
      return;
    }

    try {
      const quantity = activeQuantity;

      const cartItemsPayload = isSingleProduct
        ? [
            {
              productId: checkoutProduct.id,
              productName: checkoutProduct.name,
              quantity: activeQuantity,
              price: checkoutProduct.price,
            },
          ]
        : items.map((item) => ({
            productId: item.product.id,
            productName: item.product.name,
            quantity: item.quantity,
            price: item.product.price,
          }));

      const res = await fetch("/api/payment/record", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "confirm",
          orderId: order.order_id,
          email,
          utr: finalUtr,
          amount: order.amount || currentTotal,
          quantity,
          productId: isSingleProduct ? checkoutProduct.id : "cart",
          productName: currentTitle,
          cartItems: cartItemsPayload,
        }),
      });

      const data = await safeReadJson(res);
      if (data.status === "underpaid" || data.underpaid === true) {
        if (pollIntervalRef.current) clearInterval(pollIntervalRef.current);
        setUnderpaidInfo({
          orderId: data.orderId || cryptoOrder?.order_id || order?.order_id || "",
          expectedAmount: Number(data.expectedAmount) || currentTotal,
          paidAmount: Number(data.paidAmount) || 0,
          remainingAmount: Number(data.remainingAmount) || 1,
          expectedUsd: data.expectedUsd,
          paidUsd: data.paidUsd,
          remainingUsd: data.remainingUsd,
          message: data.message,
        });
        setTopupError("");
        setPaymentStatus("underpaid");
      } else if (res.ok && data.success) {
        if (pollIntervalRef.current) clearInterval(pollIntervalRef.current);
        setPaymentStatus("success");
        if (
          data.credentials &&
          Array.isArray(data.credentials) &&
          data.credentials.length > 0
        ) {
          setDeliveredCreds(data.credentials[0]);
          setDeliveredList(data.credentials);
        } else if (data.credential) {
          setDeliveredCreds(data.credential);
        }

        confetti({
          particleCount: 120,
          spread: 80,
          origin: { y: 0.6 },
        });
      } else {
        setVerificationError(
          data.error ||
            "Payment verification failed: No matching bank settlement found. Please ensure payment is completed in UPI.",
        );
      }
    } catch {
      setVerificationError(
        "Network error while verifying payment with database.",
      );
    } finally {
      setVerifyingPayment(false);
    }
  };

  const handleInitiateRemainingPayment = async () => {
    if (!underpaidInfo) return;
    if (topupTurnstileReady && !topupTurnstileToken) {
      setTopupError("Please complete the Cloudflare security check first.");
      return;
    }

    setTopupLoading(true);
    setTopupError("");

    try {
      const targetEmail = email.trim().toLowerCase();
      const endpoint =
        topupMethod === "crypto"
          ? "/api/crypto/create-order"
          : "/api/famgateway/create-order";

      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: targetEmail,
          parentOrderId: underpaidInfo.orderId,
          amount: underpaidInfo.remainingAmount,
          quantity: 1,
          turnstileToken: topupTurnstileToken,
        }),
      });

      const json = await safeReadJson(res);
      if (!res.ok || json.error || !json.data) {
        setTopupError(json.error || "Could not create remaining balance payment session.");
        setTopupTurnstileReset((n) => n + 1);
        return;
      }

      setPaymentMethod(topupMethod);
      setTimeLeft(300);
      setTopupTurnstileReset((n) => n + 1);
      setUtrInput("");
      setCryptoHashInput("");
      setVerificationError("");
      setCryptoHashError("");

      if (topupMethod === "crypto") {
        const cryptoData: CryptoOrderData = json.data;
        setCryptoOrder(cryptoData);
        setOrder({
          order_id: cryptoData.order_id,
          amount: cryptoData.amount_inr,
          payable_amount: cryptoData.amount_usd,
          quantity: 1,
          qr_url: "",
          checkout_url: "",
          upi_intent: "",
        });
        setPaymentStatus("pending");
        startPolling(cryptoData.order_id, targetEmail, "crypto");
        handleOpenAtlosModal(cryptoData);
      } else {
        setCryptoOrder(null);
        setOrder(json.data);
        setPaymentStatus("pending");
        startPolling(json.data.order_id, targetEmail, "upi");
      }
    } catch {
      setTopupError("Network error while creating remaining balance session.");
    } finally {
      setTopupLoading(false);
    }
  };

  const copyToClipboard = (text: string, label: string) => {
    navigator.clipboard.writeText(text);
    setCopiedField(label);
    setTimeout(() => setCopiedField(""), 2000);
  };

  const handleBackdropClick = () => {
    if (paymentStatus === "pending") {
      setShowCancelConfirm(true);
      return;
    }
    if (paymentStatus === "success") {
      // Prevent accidental close until user finishes copying their credentials
      return;
    }
    handleClose();
  };

  const handleCloseButtonClick = () => {
    if (paymentStatus === "pending") {
      setShowCancelConfirm(true);
      return;
    }
    handleClose();
  };

  if (!isCheckoutOpen) return null;

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto flex items-center justify-center p-4">
      {/* Backdrop — Safe against accidental click closing */}
      <div
        onClick={handleBackdropClick}
        className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm transition-opacity"
      />

      {/* Modal Box */}
      <div className="relative w-full max-w-lg bg-white dark:bg-[#0c1410] rounded-3xl shadow-2xl border border-slate-200 dark:border-white/10 text-slate-900 dark:text-slate-100 z-10 overflow-hidden animate-in fade-in zoom-in-95">
        {/* Cancel Confirmation Prompt for Active Payment */}
        {showCancelConfirm && (
          <div className="absolute inset-0 z-30 bg-white/95 dark:bg-[#0c1410]/95 backdrop-blur-md p-6 flex flex-col items-center justify-center text-center space-y-4 animate-in fade-in">
            <div className="w-14 h-14 rounded-full bg-amber-50 dark:bg-amber-500/15 text-amber-600 dark:text-amber-400 flex items-center justify-center border border-amber-200 dark:border-amber-500/30">
              <AlertCircle className="w-7 h-7" />
            </div>
            <div>
              <h4 className="text-base font-bold text-slate-900 dark:text-white">
                Payment In Progress
              </h4>
              <p className="text-xs text-slate-600 dark:text-slate-300 mt-1.5 max-w-sm leading-relaxed">
                If you already sent payment or opened your UPI / Crypto app,{" "}
                <strong>rest assured:</strong> your credentials and receipt will{" "}
                <span className="text-emerald-700 dark:text-emerald-400 font-bold">automatically be sent to {email || "your email"}</span>{" "}
                as soon as the gateway confirms your payment.
              </p>
            </div>
            <div className="flex flex-col sm:flex-row gap-2.5 w-full max-w-xs pt-1">
              <button
                type="button"
                onClick={() => setShowCancelConfirm(false)}
                className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-sm transition-all cursor-pointer"
              >
                Keep Open &amp; Confirm
              </button>
              <button
                type="button"
                onClick={handleForceClose}
                className="w-full py-2.5 rounded-xl bg-rose-50 dark:bg-rose-500/15 hover:bg-rose-100 dark:hover:bg-rose-500/25 text-rose-700 dark:text-rose-300 text-xs font-semibold border border-rose-200 dark:border-rose-500/30 transition-all cursor-pointer"
              >
                Cancel Session
              </button>
            </div>
          </div>
        )}

        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#08100c]">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-emerald-50 dark:bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-500/30">
              <Lock className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">
                Secure Instant Checkout
              </h3>
              <p className="text-[11px] text-emerald-700 dark:text-emerald-400 font-medium">
                256-Bit SSL Encrypted • 100% Buyer Protection
              </p>
            </div>
          </div>
          <button
            onClick={handleCloseButtonClick}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-200/60 dark:hover:bg-white/10 transition-colors cursor-pointer"
            title="Close"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Modal Body */}
        <div className="p-6">
          {paymentStatus === "idle" && (
            <form onSubmit={handleInitiatePayment} className="space-y-5">
              {/* Product preview banner */}
              <div className="p-4 rounded-2xl bg-slate-50 dark:bg-[#08100c] border border-slate-200 dark:border-white/10 flex items-center gap-3.5">
                {isSingleProduct ? (
                  <ProductIcon
                    type={checkoutProduct.iconType}
                    customLogoUrl={checkoutProduct.customLogoUrl}
                    logoSize={checkoutProduct.logoSize}
                    className="w-12 h-12 shrink-0 rounded-xl bg-white dark:bg-[#0c1410] border border-slate-200 dark:border-white/10 p-1"
                    size={22}
                  />
                ) : (
                  <div className="w-12 h-12 rounded-2xl bg-emerald-600 flex items-center justify-center text-white font-black text-sm">
                    {items.length}x
                  </div>
                )}
                <div className="flex-1 min-w-0">
                  <h4 className="text-sm font-bold text-slate-900 dark:text-white truncate">
                    {currentTitle}
                  </h4>
                  <div className="flex items-baseline flex-wrap gap-2 mt-1">
                    <span className="text-base font-black text-emerald-700 dark:text-emerald-400">
                      {formatPrice(currentTotal)}
                    </span>
                    {discountAmount > 0 && (
                      <span className="text-xs text-slate-400 line-through">
                        {formatPrice(rawSubtotal)}
                      </span>
                    )}
                    <span className="text-xs text-slate-500 dark:text-slate-400">
                      {currency === "USD"
                        ? `(~₹${currentTotal} INR)`
                        : `(~$${equivalentUsd} USD)`}
                    </span>
                    {isSingleProduct && activeQuantity > 1 && (
                      <span className="text-xs text-slate-500 dark:text-slate-400">
                        ({formatPrice(checkoutProduct.price)} × {activeQuantity})
                      </span>
                    )}
                    {discountAmount > 0 && (
                      <span className="text-[10px] px-2 py-0.5 rounded-full font-bold text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-200 dark:border-emerald-500/30">
                        -₹{discountAmount} COUPON
                      </span>
                    )}
                    <span
                      className={`text-[10px] px-2 py-0.5 rounded-full font-semibold ${
                        isOutOfStock
                          ? "text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-500/15 border border-rose-200 dark:border-rose-500/30"
                          : "text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-200 dark:border-emerald-500/30"
                      }`}
                    >
                      {isOutOfStock
                        ? "Out of Stock"
                        : "Instant Automated Delivery"}
                    </span>
                  </div>

                  {isSingleProduct && (
                    <div className="flex items-center gap-2 mt-2">
                      <span className="text-[11px] text-slate-500 dark:text-slate-400 font-medium">
                        Quantity:
                      </span>
                      <div className="inline-flex items-center rounded-lg bg-white dark:bg-[#0c1410] border border-slate-200 dark:border-white/10 p-0.5">
                        <button
                          type="button"
                          disabled={activeQuantity <= 1}
                          onClick={() =>
                            setCheckoutQuantity(Math.max(1, activeQuantity - 1))
                          }
                          className="w-6 h-6 rounded flex items-center justify-center text-xs text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/10 disabled:opacity-30 transition-colors cursor-pointer"
                        >
                          -
                        </button>
                        <span className="w-7 text-center text-xs font-bold text-slate-900 dark:text-white">
                          {activeQuantity}
                        </span>
                        <button
                          type="button"
                          disabled={
                            checkoutProduct.stockCount !== undefined &&
                            activeQuantity >= checkoutProduct.stockCount
                          }
                          onClick={() => {
                            const maxStock = checkoutProduct.stockCount ?? 99;
                            setCheckoutQuantity(
                              Math.min(maxStock, activeQuantity + 1),
                            );
                          }}
                          className="w-6 h-6 rounded flex items-center justify-center text-xs text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/10 disabled:opacity-30 transition-colors cursor-pointer"
                        >
                          +
                        </button>
                      </div>
                      {checkoutProduct.stockCount !== undefined && (
                        <span className="text-[10px] text-slate-500 dark:text-slate-400">
                          ({checkoutProduct.stockCount} in stock)
                        </span>
                      )}
                    </div>
                  )}
                </div>
              </div>

              {/* Email Input */}
              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                  Delivery Email (For Instant Keys &amp; Receipt)
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => {
                      setEmail(e.target.value);
                      if (emailError) setEmailError("");
                    }}
                    placeholder="your-email@gmail.com"
                    className="w-full pl-10 pr-4 py-3 rounded-xl bg-slate-50 dark:bg-[#08100c] border border-slate-200 dark:border-white/10 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-emerald-500 transition-colors"
                  />
                </div>
                {emailError && (
                  <p className="text-xs text-rose-600 dark:text-rose-400 font-medium">
                    {emailError}
                  </p>
                )}
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Your credentials and warranty receipt are sent securely to this email.
                </p>
              </div>

              {/* Coupon / Promo Code Section */}
              <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-[#08100c] border border-slate-200 dark:border-white/10 space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                    <Tag className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                    <span>Have a Promo / Coupon Code?</span>
                  </label>
                  {appliedCoupon && (
                    <span className="text-[10px] text-emerald-700 dark:text-emerald-300 font-bold bg-emerald-50 dark:bg-emerald-500/15 px-2 py-0.5 rounded-full border border-emerald-200 dark:border-emerald-500/30">
                      ✓ APPLIED
                    </span>
                  )}
                </div>

                {appliedCoupon ? (
                  <div className="flex items-center justify-between p-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-200 dark:border-emerald-500/30">
                    <div className="flex items-center gap-2">
                      <Ticket className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                      <div>
                        <div className="text-xs font-mono font-bold text-emerald-800 dark:text-emerald-200">
                          {appliedCoupon.code}
                        </div>
                        <div className="text-[10px] text-emerald-700 dark:text-emerald-300">
                          {appliedCoupon.discountType === "percentage"
                            ? `${appliedCoupon.discountValue}% OFF`
                            : `Flat ₹${appliedCoupon.discountValue} OFF`}{" "}
                          (Saved ₹{appliedCoupon.discountAmount})
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={handleRemoveCoupon}
                      className="text-xs text-rose-600 dark:text-rose-400 hover:text-rose-700 font-semibold px-2 py-1 rounded-lg hover:bg-rose-50 dark:hover:bg-rose-500/15 transition-colors cursor-pointer"
                    >
                      Remove
                    </button>
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={couponInput}
                        onChange={(e) => {
                          setCouponInput(e.target.value.toUpperCase());
                          if (couponError) setCouponError("");
                        }}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            e.preventDefault();
                            handleApplyCoupon();
                          }
                        }}
                        placeholder="ENTER CODE (e.g. WELCOME10)"
                        className="flex-1 px-3.5 py-2.5 rounded-xl bg-white dark:bg-[#0c1410] border border-slate-200 dark:border-white/10 text-xs font-mono text-slate-900 dark:text-white placeholder:text-slate-400 uppercase outline-none focus:border-emerald-500"
                      />
                      <button
                        type="button"
                        onClick={handleApplyCoupon}
                        disabled={couponLoading || !couponInput.trim()}
                        className="px-4 py-2.5 rounded-xl bg-slate-200 dark:bg-white/10 hover:bg-emerald-600 hover:text-white disabled:opacity-40 text-slate-800 dark:text-slate-100 text-xs font-bold transition-all cursor-pointer shrink-0"
                      >
                        {couponLoading ? "Applying…" : "Apply"}
                      </button>
                    </div>
                    {couponError && (
                      <p className="text-xs text-rose-600 dark:text-rose-400 font-medium flex items-center gap-1">
                        <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                        <span>{couponError}</span>
                      </p>
                    )}
                    {couponSuccessMsg && !couponError && (
                      <p className="text-xs text-emerald-700 dark:text-emerald-400 font-medium flex items-center gap-1">
                        <CheckCircle className="w-3.5 h-3.5 shrink-0" />
                        <span>{couponSuccessMsg}</span>
                      </p>
                    )}
                  </div>
                )}
              </div>

              {/* Payment Gateway Method Selector */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                    Select Payment Method
                  </label>
                  <span className="text-[11px] text-slate-500 dark:text-slate-400">
                    Currency: {currency}
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-2.5 p-1 rounded-2xl bg-slate-100 dark:bg-[#08100c] border border-slate-200 dark:border-white/10">
                  <button
                    type="button"
                    onClick={() => setPaymentMethod("upi")}
                    className={`py-3 px-3 rounded-xl flex flex-col items-center justify-center gap-1 transition-all cursor-pointer ${
                      paymentMethod === "upi"
                        ? "bg-emerald-600 text-white font-bold shadow-md shadow-emerald-600/20"
                        : "text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-white dark:hover:bg-white/10 font-medium"
                    }`}
                  >
                    <div className="flex items-center gap-1.5 text-xs font-bold">
                      <Zap
                        className={`w-3.5 h-3.5 ${paymentMethod === "upi" ? "text-amber-300" : "text-emerald-600 dark:text-emerald-400"}`}
                      />
                      <span>UPI Instant Pay</span>
                    </div>
                    <span className="text-[10px] opacity-90">
                      ₹{currentTotal} INR • Zero Fee
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setPaymentMethod("crypto")}
                    className={`py-3 px-3 rounded-xl flex flex-col items-center justify-center gap-1 transition-all cursor-pointer ${
                      paymentMethod === "crypto"
                        ? "bg-emerald-600 text-white font-bold shadow-md shadow-emerald-600/20"
                        : "text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-white dark:hover:bg-white/10 font-medium"
                    }`}
                  >
                    <div className="flex items-center gap-1.5 text-xs font-bold">
                      <Coins
                        className={`w-3.5 h-3.5 ${paymentMethod === "crypto" ? "text-amber-200" : "text-emerald-600 dark:text-emerald-400"}`}
                      />
                      <span>Crypto (ATLOS)</span>
                    </div>
                    <span className="text-[10px] opacity-90">
                      ${equivalentUsd} USD • Global
                    </span>
                  </button>
                </div>
              </div>

              {/* Payment Methods Pill */}
              {paymentMethod === "upi" ? (
                <div className="p-3 rounded-xl bg-emerald-50/70 dark:bg-blue-500/10 border border-emerald-200 dark:border-emerald-500/30 flex items-center justify-between text-xs text-slate-700 dark:text-slate-200">
                  <div className="flex items-center gap-1.5">
                    <QrCode className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                    <span>Verified UPI Settlement • ₹{currentTotal} INR</span>
                  </div>
                  <span className="font-semibold text-emerald-700 dark:text-emerald-400">0% Extra</span>
                </div>
              ) : (
                <div className="p-3 rounded-xl bg-emerald-50/70 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/30 flex items-center justify-between text-xs text-slate-700 dark:text-slate-200">
                  <div className="flex items-center gap-1.5">
                    <Coins className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                    <span>Atlos Global Crypto • ${equivalentUsd} USD</span>
                  </div>
                  <span className="font-semibold text-emerald-700 dark:text-emerald-400">0% Platform Fee</span>
                </div>
              )}

              {/* Cloudflare Turnstile Verification */}
              <TurnstileWidget
                onVerify={(token) => {
                  setTurnstileToken(token);
                  if (token && emailError.includes("Cloudflare")) setEmailError("");
                }}
                onReadyChange={setTurnstileReady}
                resetTrigger={turnstileReset}
              />

              {/* Submit CTA */}
              <button
                type="submit"
                disabled={loading || isOutOfStock || (turnstileReady && !turnstileToken)}
                className={`w-full flex items-center justify-center gap-2 py-3.5 rounded-xl font-bold text-sm shadow-lg transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                  paymentMethod === "crypto"
                    ? "bg-emerald-600 hover:bg-emerald-700 text-white shadow-emerald-600/20"
                    : "bg-emerald-600 hover:bg-emerald-700 text-white shadow-emerald-600/20"
                }`}
              >
                {loading ? (
                  <span>
                    {paymentMethod === "crypto"
                      ? "Initializing Crypto Session..."
                      : "Generating Secure UPI QR..."}
                  </span>
                ) : isOutOfStock ? (
                  <span>Product Out of Stock</span>
                ) : paymentMethod === "crypto" ? (
                  <>
                    <span>Proceed with Crypto (${equivalentUsd} USD)</span>
                    <ArrowRight className="w-4 h-4" />
                  </>
                ) : (
                  <>
                    <span>Pay Securely via UPI (₹{currentTotal} INR)</span>
                    <ArrowRight className="w-4 h-4" />
                  </>
                )}
              </button>
            </form>
          )}

          {/* Pending Payment State */}
          {paymentStatus === "pending" && order && (
            <div className="space-y-4 text-center">
              <div className="flex items-center justify-between px-3.5 py-2 rounded-xl bg-amber-50 dark:bg-amber-500/15 border border-amber-200 dark:border-amber-500/30 text-amber-800 dark:text-amber-300 text-xs font-semibold">
                <span>Awaiting Payment Confirmation</span>
                <span className="font-mono font-bold">
                  {Math.floor(timeLeft / 60)}:
                  {String(timeLeft % 60).padStart(2, "0")}
                </span>
              </div>

              {/* Order ID & Live Tracking Card */}
              <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-[#08100c] border border-slate-200 dark:border-white/10 flex items-center justify-between gap-3 text-left">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5 text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                    <Tag className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
                    <span>Order ID (Save to Track)</span>
                  </div>
                  <div className="flex items-center gap-2 mt-0.5">
                    <span className="font-mono font-bold text-xs sm:text-sm text-emerald-700 dark:text-emerald-400 truncate select-all">
                      {order.order_id}
                    </span>
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => copyToClipboard(order.order_id, "active-order-id")}
                    className="px-2.5 py-1.5 rounded-lg bg-white dark:bg-[#0c1410] hover:bg-slate-100 dark:hover:bg-white/10 text-xs font-semibold text-slate-700 dark:text-slate-200 flex items-center gap-1 border border-slate-200 dark:border-white/10 transition-all cursor-pointer"
                  >
                    {copiedField === "active-order-id" ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                        <span className="text-emerald-700 dark:text-emerald-300">Copied</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5 text-slate-400" />
                        <span>Copy</span>
                      </>
                    )}
                  </button>
                  <a
                    href={`/orders/lookup?orderId=${encodeURIComponent(order.order_id)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-2.5 py-1.5 rounded-lg bg-emerald-50 dark:bg-blue-500/15 hover:bg-emerald-100 dark:hover:bg-blue-500/25 text-emerald-700 dark:text-emerald-300 text-xs font-semibold flex items-center gap-1 border border-emerald-200 dark:border-emerald-500/30 transition-all"
                  >
                    <span>Track</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
              </div>

              {paymentMethod === "crypto" ? (
                <>
                  <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-200 dark:border-emerald-500/30 flex items-start gap-2.5 text-left">
                    <div className="p-1 rounded-lg bg-emerald-100 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 shrink-0 mt-0.5">
                      <Mail className="w-3.5 h-3.5" />
                    </div>
                    <div className="space-y-0.5">
                      <p className="text-[11px] font-bold text-emerald-800 dark:text-emerald-300">
                        Buyer Protection: Auto-email delivery guaranteed
                      </p>
                      <p className="text-[11px] text-slate-700 dark:text-slate-200 leading-snug">
                        Tracking ID <span className="font-mono font-bold text-emerald-700 dark:text-emerald-400">#{order.order_id}</span> sent to <strong className="text-emerald-700 dark:text-emerald-400">{email || "your email"}</strong>. Credentials deliver automatically upon confirmation.
                      </p>
                    </div>
                  </div>

                  <div>
                    <span className="text-xs text-slate-500 dark:text-slate-400">Total Payable in Crypto</span>
                    <div className="text-3xl font-black text-slate-900 dark:text-white font-mono mt-0.5">
                      ${order.payable_amount}{" "}
                      <span className="text-base text-slate-500 dark:text-slate-400 font-normal font-sans">USD</span>
                    </div>
                    <span className="text-[11px] text-slate-500 dark:text-slate-400">
                      (Equivalent to ₹{order.amount || currentTotal} INR for {order.quantity || activeQuantity} {(order.quantity || activeQuantity) === 1 ? "unit" : "units"})
                    </span>
                  </div>

                  {mempoolDetected && (
                    <div className="p-3 rounded-2xl bg-amber-50 dark:bg-amber-500/15 border border-amber-200 dark:border-amber-500/30 text-amber-800 dark:text-amber-300 text-xs font-bold flex items-center justify-center gap-2 animate-pulse">
                      <span>⚡ Transaction detected! Confirming on-chain...</span>
                    </div>
                  )}

                  <div className="p-5 rounded-2xl bg-slate-50 dark:bg-[#08100c] border border-slate-200 dark:border-white/10 flex flex-col items-center justify-center space-y-3.5">
                    <button
                      type="button"
                      onClick={() => handleOpenAtlosModal()}
                      className="w-full py-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center justify-center gap-2 transition-all shadow-md shadow-emerald-600/20 cursor-pointer"
                    >
                      <Coins className="w-4 h-4" />
                      <span>Open Atlos Crypto Checkout</span>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </button>

                    <div className="w-full flex items-center justify-center gap-1.5 flex-wrap text-[11px] text-slate-700 dark:text-slate-200 font-mono pt-1">
                      {["USDT", "USDC", "BTC", "ETH", "SOL", "LTC", "TRX"].map((coin) => (
                        <span key={coin} className="px-2 py-0.5 rounded-md bg-white dark:bg-[#0c1410] border border-slate-200 dark:border-white/10">
                          {coin}
                        </span>
                      ))}
                    </div>

                    <div className="flex items-center gap-1.5 text-[11px] text-emerald-700 dark:text-emerald-400 font-medium">
                      <span className="w-2 h-2 rounded-full bg-emerald-500 animate-ping" />
                      <span>Auto-checking blockchain confirmation every 2.5s</span>
                    </div>
                  </div>

                  <div className="p-4 rounded-2xl bg-slate-50 dark:bg-[#08100c] border border-slate-200 dark:border-white/10 space-y-3 text-left">
                    <div className="flex items-center justify-between">
                      <label htmlFor="crypto-hash-input" className="text-xs font-bold text-slate-800 dark:text-slate-200">
                        Sent Crypto? Enter Tx Hash (TxID):
                      </label>
                      <span className="text-[10px] text-emerald-700 dark:text-emerald-300 font-semibold bg-emerald-50 dark:bg-emerald-500/15 px-2 py-0.5 rounded-full border border-emerald-200 dark:border-emerald-500/30">
                        Auto-Verify
                      </span>
                    </div>

                    <div className="flex flex-col sm:flex-row gap-2">
                      <input
                        id="crypto-hash-input"
                        type="text"
                        value={cryptoHashInput}
                        onChange={(e) => {
                          setCryptoHashInput(e.target.value);
                          if (cryptoHashError) setCryptoHashError("");
                        }}
                        placeholder="0x... or Solana / BTC TxID"
                        className="flex-1 px-3.5 py-2.5 rounded-xl bg-white dark:bg-[#0c1410] border border-slate-200 dark:border-white/10 text-slate-900 dark:text-white placeholder:text-slate-400 text-xs font-mono outline-none focus:border-emerald-500"
                      />
                      <button
                        type="button"
                        onClick={() => handleConfirmWithCryptoHash()}
                        disabled={verifyingCryptoHash}
                        className="px-4 py-2.5 rounded-xl font-bold text-xs bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white flex items-center justify-center gap-1.5 transition-all cursor-pointer shrink-0"
                      >
                        {verifyingCryptoHash ? (
                          <span>Verifying Tx…</span>
                        ) : (
                          <span>Verify &amp; Claim</span>
                        )}
                      </button>
                    </div>

                    {cryptoHashNotice && (
                      <p className="text-xs text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-200 dark:border-emerald-500/30 rounded-xl px-3 py-2 font-semibold">
                        {cryptoHashNotice}
                      </p>
                    )}

                    {cryptoHashError && (
                      <p className="text-xs text-rose-600 dark:text-rose-400 font-semibold">{cryptoHashError}</p>
                    )}
                  </div>
                </>
              ) : (
                <>
                  <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-200 dark:border-emerald-500/30 flex items-start gap-2.5 text-left">
                    <div className="p-1 rounded-lg bg-emerald-100 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 shrink-0 mt-0.5">
                      <Mail className="w-3.5 h-3.5" />
                    </div>
                    <div className="space-y-0.5">
                      <p className="text-[11px] font-bold text-emerald-800 dark:text-emerald-300">
                        Buyer Protection: Auto-email delivery guaranteed
                      </p>
                      <p className="text-[11px] text-slate-700 dark:text-slate-200 leading-snug">
                        Tracking ID <span className="font-mono font-bold text-emerald-700 dark:text-emerald-400">#{order.order_id}</span> sent to <strong className="text-emerald-700 dark:text-emerald-400">{email || "your email"}</strong>. Credentials deliver automatically upon UPI settlement.
                      </p>
                    </div>
                  </div>

                  <div>
                    <span className="text-xs text-slate-500 dark:text-slate-400">Amount Payable via UPI</span>
                    <div className="text-3xl font-black text-slate-900 dark:text-white mt-0.5">
                      ₹{order.payable_amount || order.amount || currentTotal}{" "}
                      <span className="text-base text-slate-500 dark:text-slate-400 font-normal">INR</span>
                    </div>
                    <span className="text-[11px] text-slate-500 dark:text-slate-400">(~${equivalentUsd} USD)</span>
                  </div>

                  <div className="p-5 rounded-2xl bg-slate-50 dark:bg-[#08100c] border border-slate-200 dark:border-white/10 flex flex-col items-center justify-center space-y-3">
                    {order.qr_url ? (
                      <div className="relative w-48 h-48 rounded-2xl overflow-hidden shadow-sm bg-white border border-slate-200 p-2">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={order.qr_url}
                          alt="UPI QR Code"
                          className="w-full h-full object-contain"
                        />
                      </div>
                    ) : (
                      <div className="w-44 h-44 rounded-2xl bg-white dark:bg-[#0c1410] border-2 border-dashed border-blue-300 dark:border-emerald-500/40 flex flex-col items-center justify-center p-4">
                        <QrCode className="w-16 h-16 text-emerald-600 dark:text-emerald-400 mb-2 animate-pulse" />
                        <span className="text-xs font-bold text-slate-900 dark:text-white">Scan with any UPI App</span>
                        <span className="text-[11px] text-slate-500 dark:text-slate-400 font-mono">
                          {order.upi_id || "trinitymart@upi"}
                        </span>
                      </div>
                    )}

                    <a
                      href={order.upi_intent || "#"}
                      className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer"
                    >
                      <Smartphone className="w-4 h-4" />
                      <span>Open in UPI App (GPay / PhonePe / Paytm)</span>
                    </a>
                  </div>

                  <div className="p-4 rounded-2xl bg-slate-50 dark:bg-[#08100c] border border-slate-200 dark:border-white/10 space-y-3 text-left">
                    <div className="flex items-center justify-between">
                      <label htmlFor="utr-input" className="text-xs font-bold text-slate-800 dark:text-slate-200">
                        Paid via UPI? Enter 12-Digit UTR / Ref ID:
                      </label>
                      <span className="text-[10px] text-emerald-700 dark:text-emerald-300 font-semibold bg-emerald-50 dark:bg-emerald-500/15 px-2 py-0.5 rounded-full border border-emerald-200 dark:border-emerald-500/30">
                        Instant Delivery
                      </span>
                    </div>

                    <div className="flex flex-col sm:flex-row gap-2">
                      <input
                        id="utr-input"
                        type="text"
                        value={utrInput}
                        onChange={(e) => {
                          setUtrInput(e.target.value);
                          setVerificationError("");
                        }}
                        placeholder="12-digit UTR (e.g. 423456789012)"
                        className="flex-1 px-3.5 py-2.5 rounded-xl bg-white dark:bg-[#0c1410] border border-slate-200 dark:border-white/10 text-slate-900 dark:text-white placeholder:text-slate-400 text-xs font-mono outline-none focus:border-emerald-500"
                      />
                      <button
                        type="button"
                        onClick={() => handleConfirmWithUtr()}
                        disabled={verifyingPayment}
                        className="px-4 py-2.5 rounded-xl font-bold text-xs bg-emerald-600 hover:bg-emerald-700 text-white disabled:opacity-50 flex items-center justify-center gap-1.5 transition-all cursor-pointer shrink-0"
                      >
                        {verifyingPayment ? <span>Verifying…</span> : <span>Confirm &amp; Claim</span>}
                      </button>
                    </div>

                    {verificationError && (
                      <p className="text-xs text-rose-600 dark:text-rose-400 font-semibold">{verificationError}</p>
                    )}
                  </div>
                </>
              )}
            </div>
          )}

          {/* Success State */}
          {paymentStatus === "success" && (
            <div className="space-y-5 text-center">
              <div className="w-16 h-16 rounded-full bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-200 dark:border-emerald-500/30 text-emerald-600 dark:text-emerald-400 flex items-center justify-center mx-auto animate-bounce">
                <CheckCircle className="w-10 h-10" />
              </div>

              <div>
                <h4 className="text-xl font-black text-slate-900 dark:text-white">
                  Payment Verified &amp; Delivered!
                </h4>
                <p className="text-xs text-slate-600 dark:text-slate-300 mt-1">
                  Your credentials are ready below and have been emailed to{" "}
                  <span className="font-semibold text-slate-900 dark:text-white">{email}</span>
                </p>
              </div>

              {(order?.order_id || cryptoOrder?.order_id) && (
                <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-[#08100c] border border-slate-200 dark:border-white/10 flex items-center justify-between gap-3 text-left">
                  <div className="min-w-0 flex-1">
                    <span className="text-[10px] uppercase font-bold text-slate-500 dark:text-slate-400 tracking-wider block">
                      Order ID (Save for Tracking &amp; Warranty)
                    </span>
                    <span className="font-mono font-bold text-xs sm:text-sm text-emerald-700 dark:text-emerald-400 truncate block mt-0.5 select-all">
                      {order?.order_id || cryptoOrder?.order_id}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() =>
                        copyToClipboard(
                          order?.order_id || cryptoOrder?.order_id || "",
                          "success-order-id",
                        )
                      }
                      className="px-2.5 py-1.5 rounded-lg bg-white dark:bg-[#0c1410] hover:bg-slate-100 dark:hover:bg-white/10 text-xs font-semibold text-slate-700 dark:text-slate-200 flex items-center gap-1 border border-slate-200 dark:border-white/10 cursor-pointer"
                    >
                      {copiedField === "success-order-id" ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                          <span className="text-emerald-700 dark:text-emerald-300">Copied</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5 text-slate-400" />
                          <span>Copy</span>
                        </>
                      )}
                    </button>
                    <a
                      href={`/orders/lookup?orderId=${encodeURIComponent(order?.order_id || cryptoOrder?.order_id || "")}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-2.5 py-1.5 rounded-lg bg-emerald-50 dark:bg-emerald-500/15 hover:bg-emerald-100 dark:hover:bg-emerald-500/25 text-emerald-700 dark:text-emerald-300 text-xs font-semibold flex items-center gap-1 border border-emerald-200 dark:border-emerald-500/30"
                    >
                      <span>Track</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>
                </div>
              )}

              {((deliveredList && deliveredList.length > 0) || deliveredCreds) && (
                <div className="space-y-3 text-left">
                  {(deliveredList && deliveredList.length > 0 ? deliveredList : [deliveredCreds!]).map((cred, idx) => {
                    const itemTitle =
                      cred.productName ||
                      (deliveredList.length > 1 ? `Unit #${idx + 1}` : currentTitle);
                    const accountId =
                      cred.fields?.id ||
                      cred.fields?.username ||
                      cred.fields?.login ||
                      (cred.email && cred.email !== email && !cred.email.includes("@")
                        ? cred.email
                        : cred.fields?.email || (cred.email !== email ? cred.email : ""));
                    const password =
                      cred.fields?.password || cred.password || cred.emailPassword;
                    const token = cred.fields?.token || cred.token || cred.fields?.key;
                    const pin =
                      cred.fields?.pin || cred.twoFactorKey || cred.fields?.["2fa"];

                    return (
                      <div
                        key={cred.id || idx}
                        className="p-4 rounded-2xl bg-slate-50 dark:bg-[#08100c] border border-slate-200 dark:border-white/10 space-y-2.5"
                      >
                        <div className="flex items-center justify-between text-xs font-bold text-emerald-700 dark:text-emerald-400 pb-1.5 border-b border-slate-200 dark:border-white/10">
                          <span className="flex items-center gap-1.5">
                            <Zap className="w-3.5 h-3.5" />
                            {itemTitle}
                          </span>
                          <span className="text-[10px] bg-emerald-100 dark:bg-emerald-500/20 text-emerald-800 dark:text-emerald-300 px-2 py-0.5 rounded-full font-semibold">
                            Active Warranty
                          </span>
                        </div>

                        {accountId && (
                          <div className="flex items-center justify-between p-2.5 rounded-xl bg-white dark:bg-[#0c1410] border border-slate-200 dark:border-white/10">
                            <div className="text-xs">
                              <span className="text-slate-500 dark:text-slate-400 block text-[10px] font-bold">
                                ACCOUNT ID / USERNAME
                              </span>
                              <span className="font-mono font-bold text-slate-900 dark:text-white">{accountId}</span>
                            </div>
                            <button
                              onClick={() => copyToClipboard(accountId, `id-${idx}`)}
                              className="p-1.5 text-slate-400 hover:text-emerald-600 dark:hover:text-blue-400 cursor-pointer"
                            >
                              {copiedField === `id-${idx}` ? (
                                <Check className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                              ) : (
                                <Copy className="w-4 h-4" />
                              )}
                            </button>
                          </div>
                        )}

                        {password && (
                          <div className="flex items-center justify-between p-2.5 rounded-xl bg-white dark:bg-[#0c1410] border border-slate-200 dark:border-white/10">
                            <div className="text-xs">
                              <span className="text-slate-500 dark:text-slate-400 block text-[10px] font-bold">
                                PASSWORD / ACCESS
                              </span>
                              <span className="font-mono font-bold text-slate-900 dark:text-white">{password}</span>
                            </div>
                            <button
                              onClick={() => copyToClipboard(password, `pass-${idx}`)}
                              className="p-1.5 text-slate-400 hover:text-emerald-600 dark:hover:text-blue-400 cursor-pointer"
                            >
                              {copiedField === `pass-${idx}` ? (
                                <Check className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                              ) : (
                                <Copy className="w-4 h-4" />
                              )}
                            </button>
                          </div>
                        )}

                        {token && (
                          <div className="flex items-center justify-between p-2.5 rounded-xl bg-white dark:bg-[#0c1410] border border-slate-200 dark:border-white/10">
                            <div className="text-xs">
                              <span className="text-slate-500 dark:text-slate-400 block text-[10px] font-bold">
                                LICENSE KEY / CODE
                              </span>
                              <span className="font-mono font-bold text-slate-900 dark:text-white break-all">{token}</span>
                            </div>
                            <button
                              onClick={() => copyToClipboard(token, `token-${idx}`)}
                              className="p-1.5 text-slate-400 hover:text-emerald-600 dark:hover:text-blue-400 cursor-pointer"
                            >
                              {copiedField === `token-${idx}` ? (
                                <Check className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                              ) : (
                                <Copy className="w-4 h-4" />
                              )}
                            </button>
                          </div>
                        )}

                        {pin && (
                          <div className="flex items-center justify-between p-2.5 rounded-xl bg-white dark:bg-[#0c1410] border border-slate-200 dark:border-white/10">
                            <div className="text-xs">
                              <span className="text-slate-500 dark:text-slate-400 block text-[10px] font-bold">
                                2FA / PIN CODE
                              </span>
                              <span className="font-mono font-bold text-slate-900 dark:text-white">{pin}</span>
                            </div>
                            <button
                              onClick={() => copyToClipboard(pin, `pin-${idx}`)}
                              className="p-1.5 text-slate-400 hover:text-emerald-600 dark:hover:text-blue-400 cursor-pointer"
                            >
                              {copiedField === `pin-${idx}` ? (
                                <Check className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                              ) : (
                                <Copy className="w-4 h-4" />
                              )}
                            </button>
                          </div>
                        )}

                        {cred.fields &&
                          Object.entries(cred.fields).map(([k, v]) => {
                            if (
                              [
                                "id",
                                "email",
                                "username",
                                "login",
                                "password",
                                "emailPassword",
                                "discordPassword",
                                "token",
                                "key",
                                "license",
                                "code",
                                "pin",
                                "twoFactorKey",
                                "2fa",
                                "twoFactor",
                                "domain",
                                "keyweb",
                                "productName",
                              ].includes(k) ||
                              !v
                            ) {
                              return null;
                            }
                            const valStr = String(v);
                            const copyKey = `custom-${idx}-${k}`;
                            return (
                              <div
                                key={k}
                                className="flex items-center justify-between p-2.5 rounded-xl bg-white dark:bg-[#0c1410] border border-slate-200 dark:border-white/10"
                              >
                                <div className="text-xs min-w-0 pr-2">
                                  <span className="text-slate-500 dark:text-slate-400 block text-[10px] font-bold uppercase truncate">
                                    {k}
                                  </span>
                                  <span className="font-mono font-bold text-slate-900 dark:text-white break-all">
                                    {valStr}
                                  </span>
                                </div>
                                <button
                                  onClick={() => copyToClipboard(valStr, copyKey)}
                                  className="p-1.5 text-slate-400 hover:text-emerald-600 dark:hover:text-blue-400 cursor-pointer shrink-0"
                                >
                                  {copiedField === copyKey ? (
                                    <Check className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                                  ) : (
                                    <Copy className="w-4 h-4" />
                                  )}
                                </button>
                              </div>
                            );
                          })}
                      </div>
                    );
                  })}
                </div>
              )}

              <div className="space-y-2">
                {(order?.order_id || cryptoOrder?.order_id) && (
                  <a
                    href={`/orders/lookup?orderId=${encodeURIComponent(order?.order_id || cryptoOrder?.order_id || "")}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="w-full flex items-center justify-center gap-2 py-3 rounded-xl bg-slate-100 dark:bg-white/10 hover:bg-slate-200 dark:hover:bg-white/15 text-slate-800 dark:text-slate-100 text-xs font-bold transition-all"
                  >
                    <span>View Order Details &amp; Track Status</span>
                    <ExternalLink className="w-3.5 h-3.5 text-emerald-600" />
                  </a>
                )}

                <a
                  href="/support"
                  className="w-full flex items-center justify-center gap-2 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition-all"
                >
                  <Headset className="w-4 h-4" />
                  <span>Need Help? Contact 24/7 Support</span>
                </a>

                <button
                  onClick={handleClose}
                  className="w-full py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold transition-all cursor-pointer"
                >
                  Done &amp; Continue Shopping
                </button>
              </div>
            </div>
          )}

          {/* Underpaid / Less Amount Received State */}
          {paymentStatus === "underpaid" && underpaidInfo && (
            <div className="space-y-4 text-center">
              <div className="w-14 h-14 rounded-full bg-amber-50 dark:bg-amber-500/15 text-amber-600 dark:text-amber-400 border border-amber-200 dark:border-amber-500/30 flex items-center justify-center mx-auto">
                <AlertCircle className="w-7 h-7" />
              </div>
              <div>
                <h4 className="text-lg font-black text-slate-900 dark:text-white">
                  Less Amount Received
                </h4>
                <p className="text-xs text-slate-600 dark:text-slate-300 mt-1 max-w-sm mx-auto">
                  {underpaidInfo.message ||
                    "We received a partial payment. Your cart stock is still reserved — pay the remaining balance below to complete delivery."}
                </p>
              </div>

              <div className="grid grid-cols-3 gap-2 p-3.5 rounded-2xl bg-slate-50 dark:bg-[#08100c] border border-slate-200 dark:border-white/10 text-xs">
                <div>
                  <span className="text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase block">
                    Cart Value
                  </span>
                  <span className="font-bold text-slate-900 dark:text-white">
                    ₹{underpaidInfo.expectedAmount}
                  </span>
                  {underpaidInfo.expectedUsd !== undefined && (
                    <span className="block text-[10px] text-slate-500 dark:text-slate-400">
                      ${underpaidInfo.expectedUsd}
                    </span>
                  )}
                </div>
                <div>
                  <span className="text-[10px] font-bold text-emerald-600 dark:text-emerald-400 uppercase block">
                    Received
                  </span>
                  <span className="font-bold text-emerald-700 dark:text-emerald-300">
                    ₹{underpaidInfo.paidAmount}
                  </span>
                  {underpaidInfo.paidUsd !== undefined && (
                    <span className="block text-[10px] text-emerald-600 dark:text-emerald-400">
                      ${underpaidInfo.paidUsd}
                    </span>
                  )}
                </div>
                <div>
                  <span className="text-[10px] font-bold text-rose-600 dark:text-rose-400 uppercase block">
                    Pay More
                  </span>
                  <span className="font-black text-rose-700 dark:text-rose-300 text-sm">
                    ₹{underpaidInfo.remainingAmount}
                  </span>
                  {underpaidInfo.remainingUsd !== undefined && (
                    <span className="block text-[10px] text-rose-600 dark:text-rose-400 font-bold">
                      ${underpaidInfo.remainingUsd} USD
                    </span>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => setTopupMethod("upi")}
                  className={`py-2.5 rounded-xl border text-xs font-bold cursor-pointer transition-all ${
                    topupMethod === "upi"
                      ? "bg-emerald-600 border-blue-600 text-white"
                      : "bg-slate-50 dark:bg-[#08100c] border-slate-200 dark:border-white/10 text-slate-800 dark:text-slate-200"
                  }`}
                >
                  Pay Remaining via UPI (₹{underpaidInfo.remainingAmount})
                </button>
                <button
                  type="button"
                  onClick={() => setTopupMethod("crypto")}
                  className={`py-2.5 rounded-xl border text-xs font-bold cursor-pointer transition-all ${
                    topupMethod === "crypto"
                      ? "bg-emerald-600 border-emerald-600 text-white"
                      : "bg-slate-50 dark:bg-[#08100c] border-slate-200 dark:border-white/10 text-slate-800 dark:text-slate-200"
                  }`}
                >
                  Pay Remaining via Crypto (${underpaidInfo.remainingUsd ?? (underpaidInfo.remainingAmount * inrRate).toFixed(2)})
                </button>
              </div>

              <TurnstileWidget
                onVerify={(token) => {
                  setTopupTurnstileToken(token);
                  if (token && topupError.includes("Cloudflare")) setTopupError("");
                }}
                onReadyChange={setTopupTurnstileReady}
                resetTrigger={topupTurnstileReset}
              />

              {topupError && (
                <p className="text-xs text-rose-600 dark:text-rose-400 font-semibold">
                  {topupError}
                </p>
              )}

              <button
                type="button"
                onClick={handleInitiateRemainingPayment}
                disabled={topupLoading || (topupTurnstileReady && !topupTurnstileToken)}
                className="w-full py-3 rounded-xl bg-amber-500 hover:bg-amber-600 disabled:opacity-50 text-white text-xs font-bold transition-all cursor-pointer"
              >
                {topupLoading
                  ? "Creating Balance Payment..."
                  : `Pay Remaining ₹${underpaidInfo.remainingAmount} Now`}
              </button>

              <a
                href={`/orders/lookup?orderId=${encodeURIComponent(underpaidInfo.orderId)}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center justify-center gap-1.5 text-xs font-semibold text-emerald-600 dark:text-emerald-400 hover:underline"
              >
                <span>Open Order Status Portal</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </div>
          )}

          {/* Failed / Expired State */}
          {paymentStatus === "failed" && (
            <div className="space-y-4 text-center">
              <div className="w-14 h-14 rounded-full bg-rose-50 dark:bg-rose-500/15 text-rose-600 dark:text-rose-400 border border-rose-200 dark:border-rose-500/30 flex items-center justify-center mx-auto">
                <AlertCircle className="w-8 h-8" />
              </div>
              <h4 className="text-lg font-bold text-slate-900 dark:text-white">
                Payment Session Timed Out
              </h4>
              <p className="text-xs text-slate-600 dark:text-slate-300 max-w-sm mx-auto">
                {failReason ||
                  "The payment session expired or was interrupted."}
              </p>
              {expiredOrderId && (
                <a
                  href={`/orders/lookup?orderId=${encodeURIComponent(expiredOrderId)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full flex items-center justify-center gap-2 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition-all"
                >
                  <span>Already Paid? Check Live Order Status</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              )}
              <div className="flex gap-2 pt-1">
                <button
                  onClick={() => setPaymentStatus("idle")}
                  className="flex-1 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer"
                >
                  Try Again
                </button>
                <a
                  href="/support"
                  className="flex-1 py-3 rounded-xl bg-slate-100 dark:bg-white/10 border border-slate-200 dark:border-white/10 text-slate-800 dark:text-slate-100 hover:bg-slate-200 dark:hover:bg-white/15 text-xs font-bold flex items-center justify-center gap-1.5"
                >
                  <Headset className="w-3.5 h-3.5" />
                  <span>Get Support</span>
                </a>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
