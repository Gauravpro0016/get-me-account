import type { MetadataRoute } from "next";

export default function sitemap(): MetadataRoute.Sitemap {
  const siteUrl = (
    process.env.APP_URL ||
    process.env.NEXT_PUBLIC_APP_URL ||
    "https://get-me-account.vercel.app"
  ).replace(/\/+$/, "");

  const now = new Date();
  return [
    { url: siteUrl, lastModified: now, changeFrequency: "daily", priority: 1.0 },
    { url: `${siteUrl}/products`, lastModified: now, changeFrequency: "daily", priority: 0.9 },
    { url: `${siteUrl}/orders/lookup`, lastModified: now, changeFrequency: "weekly", priority: 0.7 },
    { url: `${siteUrl}/support`, lastModified: now, changeFrequency: "weekly", priority: 0.7 },
  ];
}
