import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "How is everyone doing, Toto",
  description: "A plain-words look at how a family member is doing with Toto.",
  robots: { index: false, follow: false },
};

export default function FamilyLayout({ children }: { children: React.ReactNode }) {
  return children;
}
