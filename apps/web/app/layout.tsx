import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./globals.css";
import "./aether.css";

export const metadata: Metadata = {
  title: "CampaignOS — AI-Native Creator Campaign Workspace",
  description:
    "Decision workspace for AI-native creator campaign planning (Spend It Right · EnCode UDGAM 2027 · Live2.ai).",
};

export default function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-canvas font-sans text-foreground antialiased">
        {children}
      </body>
    </html>
  );
}
