import "server-only";

import { getDb } from "@/db/system";
import { shareCodes } from "@/db/system/schema";
import { and, eq } from "drizzle-orm";
import { checkCodeValidity } from "./code-validation";

export type ValidateResult =
  { valid: true; gameId: string } | { valid: false; error: string };

/**
 * Validates a share code and marks it as used if valid.
 * Returns the gameId if successful, or an error message.
 */
export async function validateAndClaimShareCode(
  code: string,
): Promise<ValidateResult> {
  const db = await getDb();

  const record = await db
    .select()
    .from(shareCodes)
    .where(eq(shareCodes.code, code.toUpperCase()))
    .get();

  const rejection = checkCodeValidity(record);
  if (rejection) {
    return rejection;
  }

  // Use the code up, in one statement that only succeeds while it is unused:
  // of two devices claiming the same code at once, exactly one gets it.
  const { changes } = await db
    .update(shareCodes)
    .set({ used: 1 })
    .where(
      and(eq(shareCodes.code, code.toUpperCase()), eq(shareCodes.used, 0)),
    );
  if (changes !== 1) {
    return { valid: false, error: "Code has already been used" };
  }

  // record is defined here: checkCodeValidity rejects the not-found case above.
  return { valid: true, gameId: record!.gameId };
}
