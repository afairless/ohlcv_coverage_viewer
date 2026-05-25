import { useQuery } from '@tanstack/react-query';
import { api } from '../api/client';
import { useFilterStore } from '../store/filterStore';

export function useScanIntervals(symbols?: string[]) {
  const window = useFilterStore((s) => s.window);
  const key = symbols ? [...symbols].sort() : 'all';
  return useQuery({
    queryKey: ['scanIntervals', window, key],
    queryFn: () => api.scanIntervals(window, symbols),
    staleTime: Infinity,
  });
}
