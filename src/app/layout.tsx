import type { Metadata } from "next";
import { Instrument_Sans, JetBrains_Mono } from "next/font/google";
import "./globals.css";

const instrumentSans = Instrument_Sans({
  subsets: ["latin"],
  variable: "--font-instrument",
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-jetbrains",
});

export const metadata: Metadata = {
  title: "TarsierSSO — Zero-Trust OAuth 2.1 & OIDC SSO for Laravel",
  description:
    "Dibangun di atas Laravel 13 untuk menggantikan Bearer Token konvensional. Setiap sesi terikat kunci perangkat (DPoP), tahan race condition, dan dapat dicabut seketika.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="id" className={`dark ${instrumentSans.variable} ${jetbrainsMono.variable}`}>
      <body className="bg-background text-foreground antialiased">{children}</body>
    </html>
  );
}
