import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { Geist, Geist_Mono } from "next/font/google";
import { Toaster } from "@/components/unfold/toaster";
import "./globals.css";

const geistSans = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });

export const metadata: Metadata = {
  title: { default: "Unfold · Walk through a building before it's built", template: "%s · Unfold" },
  description: "Turn architectural floor plans into interactive 3D walkthroughs your clients can explore on any device.",
  authors: [{ name: "Mawuenam Anyawoe" }],
  openGraph: {
    title: "Unfold · Walk through a building before it's built",
    description: "From 2D floor plan to immersive 3D walkthrough, without the modelling marathon.",
    type: "website",
  },
};

export const viewport: Viewport = { themeColor: "#faf8f5" };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}>
      <body className="min-h-full bg-background text-foreground">
        {children}
        <Toaster />
      </body>
    </html>
  );
}
