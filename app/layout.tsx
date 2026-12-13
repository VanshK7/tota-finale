import type { Metadata, Viewport } from "next";
import "./globals.css";
import "./polish/shell.css";
import "./polish/journey.css";
import "./polish/games-a.css";
import "./polish/games-b.css";

export const metadata: Metadata = {
  title: "Toto",
  description: "A warm voice companion, in Hindi, Hinglish or English.",
  icons: { icon: "/tota_proud.png" },
};
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#F5F5F7",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800;900&family=Hind:wght@400;500;600;700&display=swap"
          rel="stylesheet"
        />
      </head>
      <body>{children}</body>
    </html>
  );
}
