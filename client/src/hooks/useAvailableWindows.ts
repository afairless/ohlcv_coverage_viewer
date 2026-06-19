import { useQuery } from "@tanstack/react-query";
import { useFilterStore } from "../store/filterStore";
import type { AvailableWindows } from "@shared/types";

export function useAvailableWindows(dataset?: string | null) {
	const storeDataset = useFilterStore((s) => s.selectedDataset);
	const ds = dataset ?? storeDataset;
	return useQuery({
		queryKey: ["availableWindows", ds ?? ""],
		queryFn: async () => {
			const qs = ds ? `?dataset=${encodeURIComponent(ds)}` : "";
			const res = await fetch(`/api/windows${qs}`);
			if (!res.ok) throw new Error("Failed to fetch available windows");
			return res.json() as Promise<AvailableWindows>;
		},
		staleTime: Infinity,
	});
}
