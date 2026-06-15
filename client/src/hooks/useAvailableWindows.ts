import { useQuery } from "@tanstack/react-query";
import type { AvailableWindows } from "@shared/types";

export function useAvailableWindows() {
	return useQuery({
		queryKey: ["availableWindows"],
		queryFn: async () => {
			const res = await fetch("/api/windows");
			if (!res.ok) throw new Error("Failed to fetch available windows");
			return res.json() as Promise<AvailableWindows>;
		},
		staleTime: Infinity,
	});
}
