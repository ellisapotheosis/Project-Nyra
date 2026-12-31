import type { Metadata } from "next";
import { CinematicExperience } from "./CinematicExperience";

// Existing deep links continue to work; only the home route is indexed.
export const metadata: Metadata = {
  title: "Project Nyra | Cinematic",
  description: "Project Nyra's interactive mortgage operations concept.",
  alternates: { canonical: "https://projectnyra.com/" },
  robots: { index: false, follow: true },
};

export default function CinematicLegacyPage() {
  return <CinematicExperience />;
}
