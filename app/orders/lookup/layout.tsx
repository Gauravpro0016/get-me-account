import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Track Order & Access Credentials",
  description:
    "Look up your Trinitymart order status, view verified delivery details, or resend delivered digital credentials.",
  alternates: { canonical: "/orders/lookup" },
};

export default function OrderLookupLayout({ children }: { children: React.ReactNode }) {
  return children;
}
