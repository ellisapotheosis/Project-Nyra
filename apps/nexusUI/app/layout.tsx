import type { Metadata } from "next";
import localFont from "next/font/local";

import "./globals.css";

const electrolize = localFont({
  src: "./fonts/electrolize-latin-400-normal.woff2",
  weight: "400",
  variable: "--font-electrolize",
  display: "swap",
});

const michroma = localFont({
  src: "./fonts/michroma-latin-400-normal.woff2",
  weight: "400",
  variable: "--font-michroma",
  display: "swap",
});

const spaceMono = localFont({
  src: [
    {
      path: "./fonts/space-mono-latin-400-normal.woff2",
      weight: "400",
      style: "normal",
    },
    {
      path: "./fonts/space-mono-latin-700-normal.woff2",
      weight: "700",
      style: "normal",
    },
  ],
  variable: "--font-space-mono",
  display: "swap",
});

export const metadata: Metadata = {
  title: "LiteLLM Control Plane | Project Nyra",
  description:
    "Operator console for LiteLLM model routing, MCP aggregation, skill inventory, observability, and worker status.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="dark">
      <body
        className={`${electrolize.variable} ${michroma.variable} ${spaceMono.variable} min-h-screen bg-background text-foreground antialiased`}
      >
        {children}
      </body>
    </html>
  );
}
