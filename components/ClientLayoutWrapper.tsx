"use client";

import React, { useState, useEffect, useCallback } from "react";
import { usePathname } from "next/navigation";
import { Navbar } from "@/components/Navbar";
import { CartDrawer } from "@/components/CartDrawer";
import { FloatingCartButton } from "@/components/FloatingCartButton";
import { CheckoutModal } from "@/components/CheckoutModal";
import { Footer } from "@/components/Footer";
import { StoreMaintenanceScreen } from "@/components/StoreMaintenanceScreen";

export function ClientLayoutWrapper({
  children,
}: {
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const isAdmin = pathname?.startsWith("/admin");

  const [isMaintenance, setIsMaintenance] = useState(false);
  const [maintenanceReason, setMaintenanceReason] = useState("");
  const [isChecking, setIsChecking] = useState(false);

  const checkStatus = useCallback(async () => {
    if (isAdmin) return;
    setIsChecking(true);
    try {
      const res = await fetch("/api/site-status", { cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        setIsMaintenance(Boolean(data.maintenance));
        if (data.reason) {
          setMaintenanceReason(data.reason);
        }
      }
    } catch {
      // If network fails, leave existing state
    } finally {
      setIsChecking(false);
    }
  }, [isAdmin]);

  useEffect(() => {
    if (isAdmin) return;
    checkStatus();

    // Poll site status every 8 seconds so reopening is seamless and immediate
    const interval = setInterval(checkStatus, 8000);
    return () => clearInterval(interval);
  }, [isAdmin, checkStatus]);

  // On /admin route (including password page and dashboard), hide store Navbar, Cart & Footer
  if (isAdmin) {
    return <main className="flex-1 w-full min-h-screen">{children}</main>;
  }

  // If Storefront is in Maintenance Mode / Turned OFF, show secure offline screen
  if (isMaintenance) {
    return (
      <StoreMaintenanceScreen
        reason={maintenanceReason}
        onRefresh={checkStatus}
        isChecking={isChecking}
      />
    );
  }

  // On public store routes, render Navbar, cart widgets, and Footer
  return (
    <>
      <Navbar />
      <main className="flex-1 pt-20">{children}</main>
      <CartDrawer />
      <FloatingCartButton />
      <CheckoutModal />
      <Footer />
    </>
  );
}
