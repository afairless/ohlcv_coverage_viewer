import { useQuery } from '@tanstack/react-query';
import { api } from '../api/client';
import { useFilterStore } from '../store/filterStore';
import type { WindowConfig } from '@shared/types';

export function useSymbolSummary(configOverride?: WindowConfig) {
  const pre = useFilterStore((s) => s.pre);
  const post = useFilterStore((s) => s.post);
  const cfg = configOverride ?? { pre, post };
  return useQuery({
    queryKey: ['symbolSummary', cfg.pre ?? 'null', cfg.post ?? 'null'],
    queryFn: () => api.symbolSummary(cfg),
    staleTime: Infinity,
  });
}
