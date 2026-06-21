import { useQuery, type QueryKey } from "@tanstack/react-query";
import { api } from "../api/client";
import { useFilterStore } from "../store/filterStore";
import type { WindowConfig } from "@shared/types";

export function symbolSummaryQueryKey(
	dataset: string | null,
	pre: string | null,
	post: string | null,
): QueryKey {
	return ["symbolSummary", dataset ?? "", pre ?? "null", post ?? "null"];
}

export function useSymbolSummary(configOverride?: WindowConfig) {
	const pre = useFilterStore((s) => s.pre);
	const post = useFilterStore((s) => s.post);
	const dataset = useFilterStore((s) => s.selectedDataset);
	const initialized = useFilterStore((s) => s._initialized);
	const datasetReady = useFilterStore((s) => s._datasetReady);
	const cfg = configOverride ?? { pre, post };
	return useQuery({
		queryKey: symbolSummaryQueryKey(dataset, cfg.pre, cfg.post),
		queryFn: () => api.symbolSummary(cfg, dataset),
		enabled: initialized && datasetReady,
		staleTime: Infinity,
	});
}
