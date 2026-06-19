import { useQuery } from "@tanstack/react-query";
import { api } from "../api/client";
import { useFilterStore } from "../store/filterStore";

export function usePresenceData() {
	const pre = useFilterStore((s) => s.pre);
	const post = useFilterStore((s) => s.post);
	const dataset = useFilterStore((s) => s.selectedDataset);
	const symbols = useFilterStore((s) => s.selectedSymbols);
	const initialized = useFilterStore((s) => s._initialized);
	return useQuery({
		queryKey: ["presence", dataset ?? "", pre ?? "null", post ?? "null", [...symbols].sort()],
		queryFn: () => api.presence({ pre, post }, symbols, dataset),
		staleTime: Infinity,
		enabled: initialized && symbols.length > 0,
	});
}
