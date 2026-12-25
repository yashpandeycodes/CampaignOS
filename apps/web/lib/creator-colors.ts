import type { CSSProperties } from "react";

/**
 * 8 perceptually distinct categorical colors calibrated for white surfaces.
 * Sized (>= 8) so all 7 simulated creators (cr_001..cr_007) hash to distinct hues without collisions.
 */
export const CREATOR_PALETTE_CLASSES = [
  "bg-[#635BDB]",
  "bg-[#16866A]",
  "bg-[#2563EB]",
  "bg-[#D97706]",
  "bg-[#DB2777]",
  "bg-[#0891B2]",
  "bg-[#7C3AED]",
  "bg-[#EA580C]",
] as const;

const CREATOR_PATTERN_OVERLAYS: readonly (string | undefined)[] = [
  undefined,
  "repeating-linear-gradient(-45deg, rgb(255 255 255 / 0.24) 0px, rgb(255 255 255 / 0.24) 3px, transparent 3px, transparent 7px)",
  "repeating-linear-gradient(90deg, rgb(255 255 255 / 0.24) 0px, rgb(255 255 255 / 0.24) 2px, transparent 2px, transparent 6px)",
  "repeating-linear-gradient(45deg, rgb(255 255 255 / 0.24) 0px, rgb(255 255 255 / 0.24) 3px, transparent 3px, transparent 7px)",
  "radial-gradient(rgb(255 255 255 / 0.35) 1.25px, transparent 1.25px)",
  "repeating-linear-gradient(0deg, rgb(255 255 255 / 0.22) 0px, rgb(255 255 255 / 0.22) 2px, transparent 2px, transparent 5px)",
  "repeating-linear-gradient(135deg, rgb(255 255 255 / 0.22) 0px, rgb(255 255 255 / 0.22) 2px, transparent 2px, transparent 6px)",
  "repeating-linear-gradient(45deg, rgb(255 255 255 / 0.2) 0px, rgb(255 255 255 / 0.2) 2px, transparent 2px, transparent 5px)",
];

function hashCreatorId(creatorId: string): number {
  let hash = 0;
  for (let i = 0; i < creatorId.length; i += 1) {
    hash = (hash * 31 + creatorId.charCodeAt(i)) >>> 0;
  }
  return hash;
}

/**
 * Maps an anonymized `creator_id` deterministically to a palette class so creator colors remain
 * consistent across `v1`, `v2`, and side-by-side comparison bars regardless of array ordering.
 */
export function getCreatorColorClass(creatorId: string): string {
  const index = hashCreatorId(creatorId) % CREATOR_PALETTE_CLASSES.length;
  return CREATOR_PALETTE_CLASSES[index]!;
}

/**
 * Returns deterministic pattern overlay styling paired with `getCreatorColorClass` so charts do not
 * rely on color alone to differentiate creators.
 */
export function getCreatorPatternStyle(creatorId: string): CSSProperties | undefined {
  const index = hashCreatorId(creatorId) % CREATOR_PATTERN_OVERLAYS.length;
  const backgroundImage = CREATOR_PATTERN_OVERLAYS[index];
  if (!backgroundImage) {
    return undefined;
  }
  return index === 4
    ? { backgroundImage, backgroundSize: "6px 6px" }
    : { backgroundImage };
}
