"use client";

import React, { useState, useEffect, useCallback } from "react";
import { usePathname } from "next/navigation";
import { Navbar } from "@/components/Navbar";
import { CartDrawer } from "@/components/CartDrawer";
import { FloatingCartButton } from "@/components/FloatingCartButton";
import { CheckoutModal } from "@/components/CheckoutModal";
import { Footer } from "@/components/Footer";
import { HolidayVillageFooterScene } from "@/components/HolidayVillageFooterScene";
import { StoreMaintenanceScreen } from "@/components/StoreMaintenanceScreen";
import { FestiveCanvasOverlay } from "@/components/FestiveCanvasOverlay";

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
      // Leave existing state on transient network error
    } finally {
      setIsChecking(false);
    }
  }, [isAdmin]);

  useEffect(() => {
    if (isAdmin) return;
    checkStatus();
    const interval = setInterval(() => {
      if (typeof document === "undefined" || document.visibilityState === "visible") {
        checkStatus();
      }
    }, 60000);
    return () => clearInterval(interval);
  }, [isAdmin, checkStatus]);

  if (isAdmin) {
    return (
      <>
        <FestiveCanvasOverlay />
        <main className="relative z-10 flex-1 w-full min-h-screen">{children}</main>
      </>
    );
  }

  if (isMaintenance) {
    return (
      <>
        <FestiveCanvasOverlay />
        <StoreMaintenanceScreen
          reason={maintenanceReason}
          onRefresh={checkStatus}
          isChecking={isChecking}
        />
      </>
    );
  }

  return (
    <>
      <FestiveCanvasOverlay />
      <Navbar />
      <main className="relative z-10 flex-1 pt-14">{children}</main>
      <CartDrawer />
      <FloatingCartButton />
      <CheckoutModal />
      <HolidayVillageFooterScene />
      <Footer />
    </>
  );
}
