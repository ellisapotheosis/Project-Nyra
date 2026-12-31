import type { Metadata } from "next";
import { CinematicExperience } from "./cinematic/CinematicExperience";

export const metadata: Metadata = {
  title: "Project Nyra | Intelligence, Orchestrated",
  description: "Explore Project Nyra, an AI-assisted mortgage operations workspace in development. A scroll-driven, interactive concept with the broker in control.",
  alternates: { canonical: "https://projectnyra.com/" },
  robots: { index: true, follow: true },
};

export default function LandingPage() {
  return <CinematicExperience />;
}
