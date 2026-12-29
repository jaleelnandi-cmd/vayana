import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import "@fontsource-variable/anek-malayalam/wght.css";
import "@fontsource-variable/baloo-chettan-2/wght.css";
import "./globals.css";

export const metadata: Metadata = {
  title: "PDF Vayana: scan, listen, read along",
  description:
    "Scan a textbook page or open a PDF, then hear it read aloud in English or Malayalam with every word highlighted.",
  manifest: "/manifest.json",
  applicationName: "PDF Vayana",
  appleWebApp: { capable: true, title: "PDF Vayana", statusBarStyle: "default" },
  icons: { icon: "/icons/icon.svg", apple: "/icons/apple-touch-icon.png" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#eff4f3" },
    { media: "(prefers-color-scheme: dark)", color: "#0e181d" },
  ],
};

// Runs before first paint so dark mode never flashes white.
const themeScript = `try{var t=JSON.parse(localStorage.getItem("readmate-settings")||"{}").theme}catch(e){}
if(t==="dark"||(!t&&matchMedia("(prefers-color-scheme: dark)").matches))document.documentElement.classList.add("dark")`;

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body className="font-sans antialiased">{children}</body>
    </html>
  );
}
