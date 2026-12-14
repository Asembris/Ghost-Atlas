import { useSyncExternalStore } from "react";

const preference = () =>
  typeof window === "undefined"
    ? undefined
    : window.matchMedia?.("(prefers-reduced-motion: reduce)");
export const reducedMotion = () => preference()?.matches ?? true;
function subscribe(onChange: () => void) {
  const query = preference();
  query?.addEventListener("change", onChange);
  return () => query?.removeEventListener("change", onChange);
}
export function useReducedMotion() {
  return useSyncExternalStore(subscribe, reducedMotion, () => true);
}
