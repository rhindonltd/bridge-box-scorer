import { useState } from "react";

/**
 * One choice per round of a Swiss event (how the odd pair or team is handled
 * that round). The round count is the plan's own length, so changing it
 * resizes the plan: new rounds take `fill` and removed rounds are dropped.
 */
export function useRoundPlan<T>(initial: T[], fill: T) {
  const [plan, setPlan] = useState<T[]>(initial);

  const setRounds = (rounds: number) =>
    setPlan((current) =>
      Array.from({ length: rounds }, (_, i) =>
        i < current.length ? current[i] : fill,
      ),
    );
  const setRound = (index: number, value: T) =>
    setPlan((current) => current.map((v, i) => (i === index ? value : v)));

  return { plan, rounds: plan.length, setRounds, setRound };
}
