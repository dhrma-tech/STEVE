"use client";

import { useSyncExternalStore } from "react";

const subscribe = () => () => undefined;

/**
 * Renders `fallback` on the server and during hydration, then `children`. Pages under /c fetch all their data in the
 * browser; a boundary that hydrates late would otherwise find the query cache already filled by the shell and render
 * different markup from the server's.
 */
export function ClientOnly({ children, fallback = null }: { children: React.ReactNode; fallback?: React.ReactNode }) {
  const mounted = useSyncExternalStore(subscribe, () => true, () => false);
  return mounted ? children : fallback;
}
