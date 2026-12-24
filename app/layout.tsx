import type { Metadata, Viewport } from "next";
import "@fontsource-variable/schibsted-grotesk";
import "./globals.css";

export const metadata: Metadata = {
  title: "News-Globus",
  description: "Schlagzeilen der letzten 24 Stunden aus aller Welt, auf Deutsch und Englisch.",
};
export const viewport: Viewport = { themeColor: "#0b1730" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="de">
      <body className="font-sans antialiased">{children}</body>
    </html>
  );
}
