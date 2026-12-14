"use client";

import { useSyncExternalStore } from "react";

export function useMidia(consulta: string, padrao = false) {
  return useSyncExternalStore(
    (cb) => {
      const m = window.matchMedia(consulta);
      m.addEventListener("change", cb);
      return () => m.removeEventListener("change", cb);
    },
    () => window.matchMedia(consulta).matches,
    () => padrao,
  );
}

export const useDesktop = () => useMidia("(min-width: 1024px)", true);
