"use client";

import type { ReactNode } from "react";
import { Drawer } from "@/components/ui/drawer";

export interface EvidenceDrawerProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  badge?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
}

/**
 * Contextual slide-over inspector for supporting evidence, uncertainty context,
 * and neutral verification details without leaving the primary decision canvas.
 */
export function EvidenceDrawer({
  open,
  onOpenChange,
  title,
  description,
  badge,
  children,
  footer,
}: EvidenceDrawerProps) {
  return (
    <Drawer
      open={open}
      onOpenChange={onOpenChange}
      title={title}
      description={description}
      headerBadge={badge}
      side="right"
      size="lg"
      footer={footer}
    >
      {children}
    </Drawer>
  );
}
