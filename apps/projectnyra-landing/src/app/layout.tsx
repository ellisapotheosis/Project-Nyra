import type { Metadata } from "next";
import "./globals.css";
import { NyraEffects } from "../components/NyraEffects";

export const metadata: Metadata = {
  title: "Project Nyra — AI-Powered Mortgage Operations",
  description:
    "Explore Project Nyra, an AI-assisted mortgage operations workspace in development.",
  openGraph: {
    title: "Project Nyra",
    description: "AI-native mortgage operations platform.",
    url: "https://projectnyra.com",
    siteName: "Project Nyra",
    type: "website",
  },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body>
        <NyraEffects />
        {children}
      </body>
    </html>
  );
}
