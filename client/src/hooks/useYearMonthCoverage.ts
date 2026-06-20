import { useQuery } from "@tanstack/react-query";
import { api } from "../api/client";
import { useFilterStore } from "../store/filterStore";

export function useYearMonthCoverage(symbols?: string[]) {
	const pre = useFilterStore((s) => s.pre);
	const post = useFilterStore((s) => s.post);
	const dataset = useFilterStore((s) => s.selectedDataset);
	const initialized = useFilterStore((s) => s._initialized);
	const datasetReady = useFilterStore((s) => s._datasetReady);
	const key = symbols ? [...symbols].sort() : "all";
	return useQuery({
		queryKey: [
			"yearMonthCoverage",
			dataset ?? "",
			pre ?? "null",
			post ?? "null",
			key,
		],
		queryFn: () => api.yearMonthCoverage({ pre, post }, symbols, dataset),
		enabled: initialized && datasetReady,
		staleTime: Infinity,
	});
}
