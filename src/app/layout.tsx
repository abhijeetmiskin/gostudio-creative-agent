import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "GoStudio.ai — AI Creative Agent (fal Agent SDK)",
  description:
    "Chat-based AI creative agent built on Next.js, TypeScript, and the fal Agent SDK (alpha) for creating and iterating on images and videos.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="bg-zinc-950 text-zinc-100 antialiased">{children}</body>
    </html>
  );
}
