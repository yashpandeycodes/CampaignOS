import type { Metadata } from "next";
import type { ReactNode } from "react";
import { InitialSplash } from "@/components/layout/initial-splash";
import "./globals.css";

export const metadata: Metadata = {
  title: "CampaignOS — AI-Native Creator Campaign Workspace",
  description:
    "Decision workspace for AI-native creator campaign planning (Spend It Right · EnCode UDGAM 2027 · Live2.ai).",
  icons: {
    icon: "/icon.svg",
  },
};

export default function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script
          dangerouslySetInnerHTML={{
            __html: `(function(){try{var t=localStorage.getItem("campaignos-theme");document.documentElement.dataset.theme=(t==="light"||t==="dark")?t:"dark";}catch(e){document.documentElement.dataset.theme="dark";}})();`,
          }}
        />
      </head>
      <body className="min-h-screen bg-canvas font-sans text-foreground antialiased">
        <InitialSplash />
        {children}
      </body>
    </html>
  );
}
