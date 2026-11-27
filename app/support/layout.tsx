import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Help & Customer Support",
  description:
    "Submit a support ticket, check existing inquiries, or get warranty replacement assistance from Trinitymart support.",
  alternates: { canonical: "/support" },
};

export default function SupportLayout({ children }: { children: React.ReactNode }) {
  return children;
}
