"use client";

import { useCallback, useState } from "react";
import { ApiError } from "@/lib/api";

/** Runs an officer request, shows its failure, and signs out on an expired session. */
export function useOfficerCall(onExpired: () => void) {
  const [error, setError] = useState("");
  const call = useCallback(
    async <T,>(work: () => Promise<T>): Promise<T | undefined> => {
      try {
        const result = await work();
        setError("");
        return result;
      } catch (e) {
        if (e instanceof ApiError && e.status === 401) onExpired();
        else setError((e instanceof ApiError && e.detail) || "Could not reach the service.");
        return undefined;
      }
    },
    [onExpired],
  );
  return { error, call };
}
