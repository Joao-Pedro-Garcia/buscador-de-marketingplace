import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "PRICEHUNTER — Encontre. Compare. Economize.", template: "%s · PRICEHUNTER" },
  description: "Comparador pessoal de preços: Shopee, Mercado Livre e AliExpress em uma única busca.",
  applicationName: "PRICEHUNTER",
  appleWebApp: { capable: true, title: "PRICEHUNTER", statusBarStyle: "black-translucent" },
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  themeColor: "#10131B",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR">
      <body className="min-h-dvh font-sans antialiased">{children}</body>
    </html>
  );
}
