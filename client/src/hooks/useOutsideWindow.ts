import { useQuery } from '@tanstack/react-query';
import { api } from '../api/client';
import { useFilterStore } from '../store/filterStore';

export function useOutsideWindow(symbols?: string[]) {
  const window = useFilterStore((s) => s.window);
  const key = symbols ? [...symbols].sort() : 'all';
  return useQuery({
    queryKey: ['outsideWindow', window, key],
    queryFn: () => api.outsideWindow(window, symbols),
    staleTime: Infinity,
  });
}
