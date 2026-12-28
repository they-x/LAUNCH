/** Used when neither the player nor the pack asks for an amount. */
const DEFAULT_MB = 4096;
const MINIMUM_MB = 1024;
const MAXIMUM_MB = 65536;
const STEP_MB = 512;
/** Java uses well over its heap with a large pack, and the system needs its share. */
const OUTSIDE_HEAP_MB = 4608;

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
  return { recommendedMb, safeMb, automaticMb: Math.min(wanted, safeMb), insufficient: Boolean(recommendedMb) && wanted > safeMb };
}
