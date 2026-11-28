import type { Metadata, Viewport } from "next";
import { Inter } from "next/font/google";
import "./globals.css";
import { cookies } from "next/headers";
import { HindiTranslator } from "@/components/hindi";

const inter = Inter({ variable: "--font-inter", subsets: ["latin"] });

export const metadata: Metadata = {
  title: { default: "Myra Clinic MS", template: "%s | Myra Clinic MS" },
  description: "Clinic management system for Myra Bone Joint and Spine Clinic, Kanpur",
  robots: { index: false, follow: false },
};

export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#0f766e" };

export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const hi = (await cookies()).get("lang")?.value === "hi";
  return (
    <html lang={hi ? "hi" : "en"} className={inter.variable}>
      <body className="min-h-screen antialiased">
        {children}
        {hi && <HindiTranslator />}
      </body>
    </html>
  );
}
