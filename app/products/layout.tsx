import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "All Verified Digital Products",
  description:
    "Browse verified digital licenses, streaming keys, Discord Nitro, and PC gaming accounts with instant automated delivery.",
  alternates: { canonical: "/products" },
};

export default function ProductsLayout({ children }: { children: React.ReactNode }) {
  return children;
}
