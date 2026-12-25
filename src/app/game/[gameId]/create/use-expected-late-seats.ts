"use client";

import { useMemo } from "react";
import useSWR, { useSWRConfig } from "swr";
import { directorFetcher, unwrapFetcher } from "@/lib/client/fetcher";
import { errorMessage } from "@/lib/client/error-message";
import { setSeatExpectedLate } from "@/lib/client/standings";
import { swrKeys } from "@/swr/swr-keys";
import type { Seat } from "@/model/participants";

// Unwrap the `{ seats }` envelope into the plain seat-string array. We keep it
// as an array (not a Set) in the SWR cache on purpose: SWR's default `compare`
// hashes its data to decide whether a change warrants a re-render, and that
// hash does NOT serialise Set contents — two different Sets compare as equal,
// so an optimistic flip would update the cache without re-rendering bound
// hooks (the open table dialog then showed stale expected-late state until it
// was closed and reopened). An array hashes by its contents, so the flip
// re-renders. Director-only endpoint, so the request carries the director token.
function expectedLateFetcher(gameId: string) {
  return unwrapFetcher<string[]>("seats", directorFetcher(gameId));
}

/**
 * The empty seats marked "expected late" (§2.4.7), and how to mark or unmark
 * one. The list is read over HTTP (nothing pushes it), so a toggle updates the
 * SWR cache itself: optimistically, then for good once the server agrees, and
 * back to the server's list if it refuses.
 */
export function useExpectedLateSeats(gameId: string) {
  const { mutate } = useSWRConfig();
  const key = swrKeys.expectedLateSeats(gameId);
  const { data } = useSWR<string[], Error>(key, expectedLateFetcher(gameId));

  // A Set for cheap membership checks. Its identity only changes when the
  // list's contents change, so memos that depend on it recompute on a flip.
  const expectedLateSeats = useMemo(() => new Set(data ?? []), [data]);

  async function toggleExpectedLate(seat: Seat, next: boolean) {
    // Compute the post-toggle seat list once and use it for BOTH the optimistic
    // flip and (on success) the committed cache value.
    const applyToggle = (current?: string[]) => {
      const set = new Set(current ?? []);
      if (next) {
        set.add(seat);
      } else {
        set.delete(seat);
      }
      return Array.from(set);
    };

    void mutate(key, applyToggle, { revalidate: false });

    try {
      await setSeatExpectedLate(gameId, seat, next);
      // Success: keep our just-applied value as the committed truth WITHOUT a
      // blind re-read. An immediate `mutate(key)` revalidation here races the
      // write — the GET is served by the Next route bundle while the mark was
      // written through the socket-server bundle, so the re-read can land
      // before the new row is visible and return the OLD set, snapping the
      // toggle straight back (the SETUP-3 "doesn't toggle" bug). Writing the
      // known-good set with revalidate:false leaves the flip in place; the set
      // naturally reconciles on the next organic revalidation.
      void mutate(key, applyToggle, { revalidate: false });
      // Whether the game can start depends on which empty seats are expected
      // late (one sit-out is allowed, any number of expected-late seats), and
      // nothing else tells the Start Game screen this changed — so refresh its
      // readiness check, or it keeps saying "blocked" until a page reload.
      void mutate(swrKeys.startCheck(gameId));
    } catch (err) {
      // Roll back the optimistic flip to the server's truth.
      void mutate(key);
      alert(errorMessage(err, "Failed to update expected late"));
    }
  }

  return { expectedLateSeats, toggleExpectedLate };
}
