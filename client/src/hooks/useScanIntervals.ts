import { useQuery } from "@tanstack/react-query";
import { api } from "../api/client";
import { useFilterStore } from "../store/filterStore";

export function useScanIntervals(symbols?: string[]) {
  const pre = useFilterStore((s) => s.pre);
  const post = useFilterStore((s) => s.post);
  const initialized = useFilterStore((s) => s._initialized);
  const key = symbols ? [...symbols].sort() : "all";
  return useQuery({
    queryKey: ["scanIntervals", pre ?? "null", post ?? "null", key],
    queryFn: () => api.scanIntervals({ pre, post }, symbols),
    enabled: initialized,
    staleTime: Infinity,
  });
}
