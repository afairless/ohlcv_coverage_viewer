import { useEffect } from "react";
import {
	QueryClient,
	QueryClientProvider,
	useQueryClient,
} from "@tanstack/react-query";
import { buildAllWindowConfigs } from "@shared/types";
import { api } from "./api/client";
import { useFilterStore } from "./store/filterStore";
import { useAvailableWindows } from "./hooks/useAvailableWindows";
import { useInitializeWindows } from "./hooks/useInitializeWindows";
import { useDatasets } from "./hooks/useDatasets";
import { Sidebar } from "./components/layout/Sidebar";
import { TabLayout, type Tab } from "./components/layout/TabLayout";
import { OverviewTab } from "./components/tabs/OverviewTab";
import { SymbolTab } from "./components/tabs/SymbolTab";
import { TrendsTab } from "./components/tabs/TrendsTab";
import { WindowTab } from "./components/tabs/WindowTab";

const queryClient = new QueryClient({
	defaultOptions: {
		queries: { staleTime: Infinity, retry: 1 },
	},
});

function DatasetUrlSync() {
	const selectedDataset = useFilterStore((s) => s.selectedDataset);
	const setSelectedDataset = useFilterStore((s) => s.setSelectedDataset);
	const resetAll = useFilterStore((s) => s.resetAll);
	const { data: datasetsResponse } = useDatasets();

	useEffect(() => {
		if (!datasetsResponse) return;
		const params = new URLSearchParams(window.location.search);
		const urlDs = params.get("dataset");
		if (urlDs && datasetsResponse.datasets.includes(urlDs)) {
			setSelectedDataset(urlDs);
			resetAll();
		} else if (datasetsResponse.default) {
			setSelectedDataset(datasetsResponse.default);
		}
		// Intentionally omit selectedDataset from deps to avoid a write↔read cycle:
		// the sibling effect updates the URL when selectedDataset changes, and if
		// this effect also reacts to selectedDataset it reads the still-stale URL
		// and reverts the store, causing an infinite flip-flop.
		// This effect should only fire on initial mount (when datasetsResponse loads).
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [datasetsResponse, setSelectedDataset, resetAll]);

	useEffect(() => {
		if (!selectedDataset) return;
		const url = new URL(window.location.href);
		url.searchParams.set("dataset", selectedDataset);
		window.history.replaceState({}, "", url.toString());
	}, [selectedDataset]);

	return null;
}

function Header() {
	const pre = useFilterStore((s) => s.pre);
	const post = useFilterStore((s) => s.post);
	const setPre = useFilterStore((s) => s.setPre);
	const setPost = useFilterStore((s) => s.setPost);
	const selectedDataset = useFilterStore((s) => s.selectedDataset);
	const setSelectedDataset = useFilterStore((s) => s.setSelectedDataset);
	const resetAll = useFilterStore((s) => s.resetAll);
	const { data: windows } = useAvailableWindows();
	const { data: datasetsResponse } = useDatasets();
	const datasets = datasetsResponse?.datasets ?? [];

	const preOffsets = windows?.preOffsets ?? [];
	const postOffsets = windows?.postOffsets ?? [];

	return (
		<header
			style={{
				display: "flex",
				justifyContent: "space-between",
				alignItems: "center",
				padding: "0.5rem 1rem",
				borderBottom: "1px solid #ddd",
			}}
		>
			<h1 style={{ margin: 0, fontSize: "1.2rem" }}>Coverage Explorer</h1>
			{windows &&
			windows.preOffsets.length === 0 &&
			windows.postOffsets.length === 0 ? (
				<p style={{ color: "#c33", margin: 0, fontSize: "0.9rem" }}>
					No Symbol Event window data found. Ensure the pipeline has been run
					and ohlcvGapOutputDir points to a directory containing offset_*
					subdirectories.
				</p>
			) : (
				<div style={{ display: "flex", gap: "1rem", alignItems: "center" }}>
					{datasets.length > 1 && (
						<label>
							Dataset:{" "}
							<select
								data-testid="dataset-select"
								value={selectedDataset ?? datasets[0] ?? ""}
								onChange={(e) => {
									setSelectedDataset(e.target.value || null);
									resetAll();
								}}
							>
								{datasets.map((d) => (
									<option key={d} value={d}>
										{d}
									</option>
								))}
							</select>
						</label>
					)}
					<label>
						Pre-SymbolEvent:{" "}
						<select
							data-testid="pre-select"
							value={pre ?? ""}
							onChange={(e) => setPre(e.target.value || null)}
						>
							<option value="" disabled={post === null}>
								off
							</option>
							{preOffsets.map((w) => (
								<option key={w} value={w}>
									{w}
								</option>
							))}
						</select>
					</label>
					<label>
						Post-SymbolEvent:{" "}
						<select
							data-testid="post-select"
							value={post ?? ""}
							onChange={(e) => setPost(e.target.value || null)}
						>
							<option value="" disabled={pre === null}>
								off
							</option>
							{postOffsets.map((w) => (
								<option key={w} value={w}>
									{w}
								</option>
							))}
						</select>
					</label>
				</div>
			)}
		</header>
	);
}

function StartupPrefetch() {
	const qc = useQueryClient();
	const { data: windows } = useAvailableWindows();
	const dataset = useFilterStore((s) => s.selectedDataset);

	useEffect(() => {
		if (!windows) return;
		const allConfigs = buildAllWindowConfigs(windows);
		for (const cfg of allConfigs) {
			qc.prefetchQuery({
				queryKey: [
					"symbolSummary",
					dataset ?? "",
					cfg.pre ?? "null",
					cfg.post ?? "null",
				],
				queryFn: () => api.symbolSummary(cfg, dataset),
				staleTime: Infinity,
			});
		}
		for (const pre of windows.preOffsets) {
			qc.prefetchQuery({
				queryKey: ["gapStats", dataset ?? "", pre, "null"],
				queryFn: () => api.gapStats({ pre, post: null }, dataset),
				staleTime: Infinity,
			});
		}
	}, [qc, windows, dataset]);

	return null;
}

function Tabs() {
	const tabs: Tab[] = [
		{
			id: "overview",
			label: "Overview",
			testId: "tab-overview",
			render: () => <OverviewTab />,
		},
		{
			id: "symbol",
			label: "Symbol Timelines",
			testId: "tab-symbol",
			render: () => <SymbolTab />,
		},
		{
			id: "trends",
			label: "Broad Trends",
			testId: "tab-trends",
			render: () => <TrendsTab />,
		},
		{
			id: "compare",
			label: "Across windows",
			testId: "tab-compare",
			render: () => <WindowTab />,
		},
	];
	return <TabLayout tabs={tabs} />;
}

function Shell() {
	useInitializeWindows();
	return (
		<>
			<DatasetUrlSync />
			<StartupPrefetch />
			<Header />
			<div style={{ display: "flex", height: "calc(100vh - 130px)" }}>
				<Sidebar />
				<Tabs />
			</div>
		</>
	);
}

export function App() {
	return (
		<QueryClientProvider client={queryClient}>
			<Shell />
		</QueryClientProvider>
	);
}
