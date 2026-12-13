import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Toto care",
  description: "Recordings, progress and the exercise plan for a Toto patient.",
  robots: { index: false, follow: false },
};

export default function TherapistLayout({ children }: { children: React.ReactNode }) {
  return children;
}
