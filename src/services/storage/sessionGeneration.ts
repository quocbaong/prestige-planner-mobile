/**
 * Shared monotonic session generation counter.
 * Kept in its own leaf module so both apiClient and sessionStorage can read/check
 * generation validity without creating a circular require cycle.
 */

let activeSessionGeneration = 0;

export function getCurrentSessionGeneration(): number {
  return activeSessionGeneration;
}

export function bumpSessionGeneration(): number {
  activeSessionGeneration += 1;
  return activeSessionGeneration;
}

