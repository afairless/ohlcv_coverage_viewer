import { useEffect } from "react";
import { useAvailableWindows } from "./useAvailableWindows";
import { useFilterStore } from "../store/filterStore";

/**
 * One-shot effect that bootstraps the store's pre/post window values from
 * the server's GET /api/windows response.  Until this hook fires, all
 * window-dependent queries are disabled (enabled: _initialized === false).
 *
 * Skipped when both offset lists are empty (no data at all – Header shows
 * the error banner instead).
 */
export function useInitializeWindows() {
	const dataset = useFilterStore((s) => s.selectedDataset);
	const { data: windows } = useAvailableWindows(dataset);
	const initializeWindows = useFilterStore((s) => s.initializeWindows);

	useEffect(() => {
		if (!windows) return;
		// No windows at all — Header shows error banner, queries stay disabled
		if (windows.preOffsets.length === 0 && windows.postOffsets.length === 0)
			return;
		initializeWindows(windows.defaultPre, windows.defaultPost);
	}, [windows, initializeWindows]);
}
