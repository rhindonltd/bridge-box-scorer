"use client";
import { useRouter } from "next/navigation";
import type { HeaderMenuItem } from "@/components/layout/HeaderMenu";

/**
 * The "Sign Out of This Game" entry for a director's header hamburger. Opens
 * the sign-out screen, which asks the director to confirm first.
 *
 * Shared by the play and manage hamburgers so the label and destination stay
 * identical. Must be called from a client component (uses the router). Gating
 * (only adding it for a director) is the caller's job.
 */
export function useSignOutDirectorItem(gameId: string): HeaderMenuItem {
  const router = useRouter();
  return {
    label: "Sign Out of This Game",
    onSelect: () => router.push(`/game/${gameId}/manage/sign-out`),
  };
}
