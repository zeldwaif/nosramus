import type { Metadata } from "next";
// Fonts are bundled with the app (self-hosted) instead of fetched from Google Fonts at
// build time, so builds work offline and in locked-down CI, and no font request leaves
// the user's browser for a third party.
import "@fontsource-variable/inter";
import "@fontsource-variable/space-grotesk";
import "@fontsource-variable/jetbrains-mono";
import "./globals.css";

export const metadata: Metadata = {
  title: "Nosramus",
  description: "Ask questions of your research papers, with citations.",
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="min-h-full font-sans">{children}</body>
    </html>
  );
}
