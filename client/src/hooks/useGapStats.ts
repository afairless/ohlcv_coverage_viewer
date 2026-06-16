import { useQuery } from '@tanstack/react-query';
import { api } from '../api/client';
import { useFilterStore } from '../store/filterStore';
import type { WindowConfig } from '@shared/types';

export function useGapStats(configOverride?: WindowConfig) {
  const pre = useFilterStore((s) => s.pre);
  const post = useFilterStore((s) => s.post);
  const initialized = useFilterStore((s) => s._initialized);
  const cfg = configOverride ?? { pre, post };
  return useQuery({
    queryKey: ['gapStats', cfg.pre ?? 'null', cfg.post ?? 'null'],
    queryFn: () => api.gapStats(cfg),
    enabled: initialized,
    staleTime: Infinity,
  });
}
