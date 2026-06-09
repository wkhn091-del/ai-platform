import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "AI Platform",
  description: "AI SaaS Platform — Text, Image, Video",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="he" dir="rtl">
      <body className="overflow-hidden">{children}</body>
    </html>
  );
}
