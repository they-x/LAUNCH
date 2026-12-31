/** Used when neither the player nor the pack asks for an amount. */
const DEFAULT_MB = 4096;
const MINIMUM_MB = 1024;
const MAXIMUM_MB = 65536;
/** Fine enough for an 8 GB computer, which reports a little less than its nominal size and would lose 400 MB to rounding. */
const STEP_MB = 128;
/** Java uses well over its heap with a large pack, and the system needs its share. */
const OUTSIDE_HEAP_MB = 4608;
/**
 * A large pack asks for the least it runs well with. Java then cleans its memory all the time, and each cleaning is a visible freeze.
 * A computer with memory to spare gives half as much again, up to 2 GB more and never over this share of its total. Light packs keep what they ask for.
 */
const LARGE_MB = 4096;
const EASE_MB = 2048;
const EASE_SHARE = 0.38;

export interface MemoryPlan {
  /** Amount asked for by the pack, if it gives one. */
  recommendedMb?: number;
  /** Most the game can take without starving the rest of the computer. */
  safeMb: number;
  /** Amount used when the player leaves the choice to the launcher. */
  automaticMb: number;
  /** True if the computer cannot give the pack what it asks for. */
  insufficient: boolean;
}

export function planMemory(recommendedMb: number | undefined, totalMb: number): MemoryPlan {
  const room = Math.floor(Math.min(totalMb * 0.55, totalMb - OUTSIDE_HEAP_MB) / STEP_MB) * STEP_MB;
  const safeMb = Math.min(MAXIMUM_MB, Math.max(MINIMUM_MB, room));
  const wanted = Math.min(MAXIMUM_MB, Math.max(MINIMUM_MB, Math.round(recommendedMb || DEFAULT_MB)));
  const eased = Math.floor(Math.min(wanted * 1.5, wanted + EASE_MB, totalMb * EASE_SHARE) / STEP_MB) * STEP_MB;
  return { recommendedMb, safeMb, automaticMb: Math.min(wanted >= LARGE_MB && recommendedMb ? Math.max(wanted, eased) : wanted, safeMb), insufficient: Boolean(recommendedMb) && wanted > safeMb };
}
