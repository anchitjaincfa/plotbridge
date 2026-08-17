import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "PlotBridge · Diligence Studio",
  description: "High-trust county qualification and transfer-case diligence.",
  robots: { index: false, follow: false },
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body>{children}</body></html>;
}
