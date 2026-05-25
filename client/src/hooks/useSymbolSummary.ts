import { useQuery } from '@tanstack/react-query';
import { api } from '../api/client';
import { useFilterStore } from '../store/filterStore';
import type { WindowSize } from '@shared/types';

export function useSymbolSummary(windowOverride?: WindowSize) {
  const storeWindow = useFilterStore((s) => s.window);
  const window = windowOverride ?? storeWindow;
  return useQuery({
    queryKey: ['symbolSummary', window],
    queryFn: () => api.symbolSummary(window),
    staleTime: Infinity,
  });
}
