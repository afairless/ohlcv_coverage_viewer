import { useQuery } from '@tanstack/react-query';
import { api } from '../api/client';
import { useFilterStore } from '../store/filterStore';

export function usePresenceData() {
  const pre = useFilterStore((s) => s.pre);
  const post = useFilterStore((s) => s.post);
  const symbols = useFilterStore((s) => s.selectedSymbols);
  const initialized = useFilterStore((s) => s._initialized);
  return useQuery({
    queryKey: ['presence', pre ?? 'null', post ?? 'null', [...symbols].sort()],
    queryFn: () => api.presence({ pre, post }, symbols),
    staleTime: Infinity,
    enabled: initialized && symbols.length > 0,
  });
}
