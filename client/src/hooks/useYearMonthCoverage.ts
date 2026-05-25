import { useQuery } from '@tanstack/react-query';
import { api } from '../api/client';
import { useFilterStore } from '../store/filterStore';

export function useYearMonthCoverage(symbols?: string[]) {
  const window = useFilterStore((s) => s.window);
  const key = symbols ? [...symbols].sort() : 'all';
  return useQuery({
    queryKey: ['yearMonthCoverage', window, key],
    queryFn: () => api.yearMonthCoverage(window, symbols),
    staleTime: Infinity,
  });
}
