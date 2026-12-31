import type { Metadata, Viewport } from "next";
import { Inter, Montserrat } from "next/font/google";
import { t } from "@printdrop/shared";
import { OfflineBanner } from "@/components/ui/offline-banner";
import "./globals.css";

const montserrat = Montserrat({
  subsets: ["latin"],
  weight: ["600", "700"],
  variable: "--font-montserrat",
  display: "swap",
});

const inter = Inter({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  variable: "--font-inter",
  display: "swap",
});

export const metadata: Metadata = {
  title: `${t("brand.name")} — ${t("brand.tagline")}`,
  description: t("customer.headerSubtitle"),
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#1B3848",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={`${montserrat.variable} ${inter.variable}`}>
      <body className="min-h-screen bg-ivory text-espresso font-sans antialiased">
        <OfflineBanner />
        {children}
      </body>
    </html>
  );
}
