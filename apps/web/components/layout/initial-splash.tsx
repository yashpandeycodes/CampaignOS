"use client";

import { useEffect, useState } from "react";
import { BrandLoader } from "@/components/layout/brand-loader";

const MIN_SPLASH_MS = 2000;
const FADE_OUT_MS = 380;

export function InitialSplash() {
  const [phase, setPhase] = useState<"visible" | "fading" | "hidden">("visible");

  useEffect(() => {
    const fadeTimer = window.setTimeout(() => {
      setPhase("fading");
    }, MIN_SPLASH_MS);

    const hideTimer = window.setTimeout(() => {
      setPhase("hidden");
    }, MIN_SPLASH_MS + FADE_OUT_MS);

    return () => {
      window.clearTimeout(fadeTimer);
      window.clearTimeout(hideTimer);
    };
  }, []);

  if (phase === "hidden") {
    return null;
  }

  return (
    <div
      className={
        phase === "fading"
          ? "fixed inset-0 z-[100] opacity-0 transition-opacity duration-300 ease-out pointer-events-none"
          : "fixed inset-0 z-[100] opacity-100"
      }
    >
      <BrandLoader />
    </div>
  );
}
