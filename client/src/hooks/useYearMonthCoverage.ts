import { useQuery } from '@tanstack/react-query';
import { api } from '../api/client';
import { useFilterStore } from '../store/filterStore';

export function useYearMonthCoverage() {
  const window = useFilterStore((s) => s.window);
  return useQuery({
    queryKey: ['yearMonthCoverage', window],
    queryFn: () => api.yearMonthCoverage(window),
    staleTime: Infinity,
  });
}
