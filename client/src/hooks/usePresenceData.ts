import { useQuery } from '@tanstack/react-query';
import { api } from '../api/client';
import { useFilterStore } from '../store/filterStore';

export function usePresenceData() {
  const window = useFilterStore((s) => s.window);
  const symbols = useFilterStore((s) => s.selectedSymbols);
  return useQuery({
    queryKey: ['presence', window, [...symbols].sort()],
    queryFn: () => api.presence(window, symbols),
    staleTime: Infinity,
    enabled: symbols.length > 0,
  });
}
