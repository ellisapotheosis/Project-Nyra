import type { Metadata } from "next";
import localFont from "next/font/local";

import "./globals.css";

import { SiteHeader } from "@/components/site-header";
import { ThemeProvider } from "@/components/theme-provider";

export const metadata: Metadata = {
  title: "Nyra RateHunter Portal",
  description:
    "Broker-facing workspace for campaigns, quotes, CRM views, and mortgage operations.",
};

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

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body
        className={`${electrolize.variable} ${michroma.variable} ${spaceMono.variable} min-h-screen bg-background text-foreground antialiased`}
      >
        <ThemeProvider
          attribute="class"
          defaultTheme="void"
          disableTransitionOnChange={false}
          enableSystem={false}
          themes={[
            "void",
            "mint-midnight",
            "mint-midnight-glow",
            "azure",
            "indigo",
            "shadowpriest",
            "holographic",
          ]}
        >
          <SiteHeader />
          <main id="main-content" tabIndex={-1} className="mx-auto max-w-7xl px-4 py-6 sm:px-5 sm:py-8 lg:px-8">
            {children}
          </main>
        </ThemeProvider>
      </body>
    </html>
  );
}
