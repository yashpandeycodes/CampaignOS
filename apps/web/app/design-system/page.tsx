import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { DesignSystemPreview } from "@/components/design-system/design-system-preview";

export const metadata: Metadata = {
  title: "Design System Preview (Dev-Only) — CampaignOS",
  robots: {
    index: false,
    follow: false,
  },
};

export default function DesignSystemPage() {
  if (process.env.NODE_ENV === "production") {
    notFound();
  }

  return <DesignSystemPreview />;
}
