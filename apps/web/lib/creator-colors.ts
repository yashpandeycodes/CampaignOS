export const CREATOR_PALETTE_CLASSES = [
  "bg-[#635BDB]",
  "bg-[#16866A]",
  "bg-[#2563EB]",
  "bg-[#B7791F]",
  "bg-[#4E46C6]",
  "bg-[#0F6E56]",
] as const;

/**
 * Maps an anonymized `creator_id` deterministically to a palette class so creator colors remain
 * consistent across `v1`, `v2`, and side-by-side comparison bars regardless of array ordering.
 */
export function getCreatorColorClass(creatorId: string): string {
  let hash = 0;
  for (let i = 0; i < creatorId.length; i += 1) {
    hash = (hash * 31 + creatorId.charCodeAt(i)) >>> 0;
  }
  return CREATOR_PALETTE_CLASSES[hash % CREATOR_PALETTE_CLASSES.length]!;
}
