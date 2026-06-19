import { useQuery } from "@tanstack/react-query";
import { api } from "../api/client";

export function useDatasets() {
	return useQuery({
		queryKey: ["datasets"],
		queryFn: () => api.datasets(),
		staleTime: Infinity,
	});
}