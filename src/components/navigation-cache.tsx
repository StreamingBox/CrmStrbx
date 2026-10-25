"use client";

import { createContext, useContext, useState } from "react";
import { NavigationSnapshots } from "@/lib/navigation-snapshots";

const CacheContext = createContext<NavigationSnapshots | null>(null);
const noCache = new NavigationSnapshots(0, 0);

/** El layout usa una key de usuario + organización: se vacía al cambiar sesión. */
export function NavigationCacheProvider({ children }: { children: React.ReactNode }) {
  const [snapshots] = useState(() => new NavigationSnapshots());
  return <CacheContext.Provider value={snapshots}>{children}</CacheContext.Provider>;
}

export function useNavigationCache(): NavigationSnapshots {
  return useContext(CacheContext) ?? noCache;
}
