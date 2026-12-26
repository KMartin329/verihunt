import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "VeriHunt — Job & Listing Scam Checker",
  description:
    "AI agent that checks job postings, recruiter emails, and rental listings using live RDAP, DNS/MX, SSL, ATS boards, and address lookup.",
};

export const viewport: Viewport = {
  colorScheme: "light dark",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body>{children}</body>
    </html>
  );
}
