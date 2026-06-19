import { useMemo, useState } from "react";
import Slider from "rc-slider";
import "rc-slider/assets/index.css";
import { useFilterStore } from "../../store/filterStore";
import { useSymbolSummary } from "../../hooks/useSymbolSummary";
import { useCategories } from "../../hooks/useCategories";

export function Sidebar() {
	const {
		selectedSymbols,
		selectedCategories,
		coverageRange,
		symbolEventCountRange,
		symbolSearch,
		topN,
		topNMode,
		toggleSymbol,
		setSelectedSymbols,
		setSelectedCategories,
		setCoverageRange,
		setSymbolEventCountRange,
		setSymbolSearch,
		setTopN,
		setTopNMode,
		resetAll,
	} = useFilterStore();

	const { data: symbols } = useSymbolSummary();
	const { data: cats } = useCategories();

	const catMap = useMemo(() => {
		const m = new Map<string, Set<string>>();
		(cats ?? []).forEach(({ symbol, sub_sector }) => {
			if (!m.has(symbol)) m.set(symbol, new Set());
			m.get(symbol)!.add(sub_sector);
		});
		return m;
	}, [cats]);

	const sectorTree = useMemo(() => {
		const map = new Map<
			string,
			{ subSectorNames: string[]; symbols: string[] }
		>();
		(cats ?? []).forEach(({ symbol, sector, sub_sector }) => {
			let entry = map.get(sector);
			if (!entry) {
				entry = { subSectorNames: [], symbols: [] };
				map.set(sector, entry);
			}
			if (!entry.subSectorNames.includes(sub_sector)) {
				entry.subSectorNames.push(sub_sector);
			}
			if (!entry.symbols.includes(symbol)) {
				entry.symbols.push(symbol);
			}
		});
		for (const entry of map.values()) {
			entry.subSectorNames.sort();
		}
		return new Map([...map.entries()].sort());
	}, [cats]);

	const [expandedSectors, setExpandedSectors] = useState<Set<string>>(
		new Set(),
	);

	function toggleSector(sector: string) {
		setExpandedSectors((prev) => {
			const next = new Set(prev);
			if (next.has(sector)) next.delete(sector);
			else next.add(sector);
			return next;
		});
	}

	function toggleSectorSelection(_sector: string, subSectorNames: string[]) {
		const allSelected = subSectorNames.every((sub) =>
			selectedCategories.includes(sub),
		);
		if (allSelected) {
			setSelectedCategories(
				selectedCategories.filter((c) => !subSectorNames.includes(c)),
			);
		} else {
			const current = new Set(selectedCategories);
			for (const sub of subSectorNames) current.add(sub);
			setSelectedCategories([...current]);
		}
	}

	function sectorCheckState(
		_sector: string,
		subSectorNames: string[],
	): "checked" | "unchecked" | "indeterminate" {
		const selectedCount = subSectorNames.filter((sub) =>
			selectedCategories.includes(sub),
		).length;
		if (selectedCount === 0) return "unchecked";
		if (selectedCount === subSectorNames.length) return "checked";
		return "indeterminate";
	}

	const symbolEventCountMax = useMemo(() => {
		if (!symbols?.length) return 0;
		return symbols.reduce(
			(m, r) => (r.symbol_event_count > m ? r.symbol_event_count : m),
			0,
		);
	}, [symbols]);

	// Effective Symbol Event count range, clamped against the data extent. The store's
	// default upper bound is +Infinity so that a freshly loaded session shows
	// every symbol; once we know the dataset max, fold Infinity down to it for
	// display purposes.
	const effectiveCountRange: [number, number] = [
		symbolEventCountRange[0],
		Number.isFinite(symbolEventCountRange[1])
			? Math.min(symbolEventCountRange[1], symbolEventCountMax)
			: symbolEventCountMax,
	];

	const visibleSymbols = useMemo(() => {
		if (!symbols) return [];
		const lower = symbolSearch.toLowerCase();
		let rows = symbols.filter((r) => {
			if (
				r.coverage_rate < coverageRange[0] ||
				r.coverage_rate > coverageRange[1]
			)
				return false;
			if (selectedCategories.length > 0) {
				const sc = catMap.get(r.symbol);
				if (!sc || !selectedCategories.some((c) => sc.has(c))) return false;
			}
			if (
				r.symbol_event_count < symbolEventCountRange[0] ||
				r.symbol_event_count > symbolEventCountRange[1]
			)
				return false;
			if (lower && !r.symbol.startsWith(lower)) return false;
			return true;
		});
		if (topNMode === "highest") {
			rows = [...rows]
				.sort((a, b) => b.coverage_rate - a.coverage_rate)
				.slice(0, topN);
		} else if (topNMode === "lowest") {
			rows = [...rows]
				.sort((a, b) => a.coverage_rate - b.coverage_rate)
				.slice(0, topN);
		}
		return rows;
	}, [
		symbols,
		coverageRange,
		selectedCategories,
		symbolEventCountRange,
		symbolSearch,
		topNMode,
		topN,
		catMap,
	]);

	const selectedSet = useMemo(
		() => new Set(selectedSymbols),
		[selectedSymbols],
	);

	const [randomN, setRandomN] = useState(12);
	const [lastValidN, setLastValidN] = useState(12);

	const handleNChange = (e: React.ChangeEvent<HTMLInputElement>) => {
		const raw = Number(e.target.value);
		if (
			Number.isFinite(raw) &&
			Number.isInteger(raw) &&
			raw >= 1 &&
			raw <= 50
		) {
			setRandomN(raw);
			setLastValidN(raw);
		} else if (e.target.value === "") {
			setRandomN(NaN);
		} else {
			setRandomN(lastValidN);
		}
	};

	const isSelectRandomDisabled =
		visibleSymbols.length === 0 ||
		!Number.isFinite(randomN) ||
		selectedSymbols.length >= randomN ||
		visibleSymbols.every((s) => selectedSet.has(s.symbol));

	const disabledTitle = !visibleSymbols.length
		? "No symbols visible to pick from"
		: !Number.isFinite(randomN)
			? "Enter a number of symbols to select"
			: selectedSymbols.length >= randomN
				? "Already at or above selected-symbol target"
				: "All visible symbols already selected";

	function handleSelectRandom() {
		if (!Number.isFinite(randomN)) return;

		const unselectedSet = new Set(selectedSymbols);
		const unselected = visibleSymbols
			.map((r) => r.symbol)
			.filter((s) => !unselectedSet.has(s));

		const clampedN = Math.min(50, Math.max(1, randomN));
		const target = Math.max(0, clampedN - selectedSymbols.length);
		const nToAdd = Math.min(target, unselected.length);

		if (nToAdd <= 0) return;

		// Fisher-Yates shuffle, take first nToAdd
		const shuffled = [...unselected];
		for (let i = shuffled.length - 1; i > 0; i--) {
			const j = Math.floor(Math.random() * (i + 1));
			[shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
		}

		const added = shuffled.slice(0, nToAdd);
		setSelectedSymbols([...selectedSymbols, ...added]);
	}

	const allSubSectors = useMemo(() => {
		const set = new Set<string>();
		for (const { subSectorNames } of sectorTree.values()) {
			for (const sub of subSectorNames) set.add(sub);
		}
		return set;
	}, [sectorTree]);

	const selectAllState: "checked" | "unchecked" | "indeterminate" =
		useMemo(() => {
			if (allSubSectors.size === 0) return "unchecked";
			const selectedCount = [...allSubSectors].filter((sub) =>
				selectedCategories.includes(sub),
			).length;
			if (selectedCount === 0) return "unchecked";
			if (selectedCount === allSubSectors.size) return "checked";
			return "indeterminate";
		}, [allSubSectors, selectedCategories]);

	function toggleSelectAll() {
		if (selectAllState === "checked") {
			setSelectedCategories([]);
		} else {
			setSelectedCategories([...allSubSectors]);
		}
	}

	function toggleCategory(cat: string) {
		if (selectedCategories.includes(cat)) {
			setSelectedCategories(selectedCategories.filter((c) => c !== cat));
		} else {
			setSelectedCategories([...selectedCategories, cat]);
		}
	}

	return (
		<aside
			style={{
				width: "17rem",
				padding: "0.75rem",
				borderRight: "1px solid #ddd",
				display: "flex",
				flexDirection: "column",
				gap: "0.75rem",
				fontSize: "0.85rem",
				overflowY: "auto",
				maxHeight: "calc(100vh - 200px)",
			}}
		>
			<div>
				<input
					data-testid="symbol-search"
					type="search"
					placeholder="Search symbol prefix"
					value={symbolSearch}
					onChange={(e) => setSymbolSearch(e.target.value)}
					style={{ width: "100%" }}
				/>
			</div>

			<div style={{ flex: "0 0 auto" }}>
				<div
					style={{
						display: "flex",
						justifyContent: "space-between",
						fontWeight: 600,
						padding: "0.25rem 0",
					}}
				>
					<span>Symbols ({visibleSymbols.length})</span>
					<span>Coverage (%)</span>
				</div>
				<ul
					data-testid="symbol-list"
					style={{
						listStyle: "none",
						padding: 0,
						margin: 0,
						maxHeight: "16rem",
						overflowY: "auto",
						border: "1px solid #eee",
						borderRadius: 3,
					}}
				>
					{visibleSymbols.map((r) => {
						const checked = selectedSet.has(r.symbol);
						return (
							<li
								key={r.symbol}
								style={{
									display: "flex",
									justifyContent: "space-between",
									padding: "0.1rem 0.4rem",
								}}
							>
								<label style={{ flex: 1 }}>
									<input
										type="checkbox"
										checked={checked}
										onChange={() => toggleSymbol(r.symbol)}
									/>{" "}
									{r.symbol}
								</label>
								<span
									style={{ color: "#666", fontVariantNumeric: "tabular-nums" }}
								>
									{(r.coverage_rate * 100).toFixed(1)}
								</span>
							</li>
						);
					})}
				</ul>
			</div>

			<div>
				<div
					style={{
						display: "flex",
						justifyContent: "space-between",
						alignItems: "center",
						fontWeight: 600,
					}}
				>
					<span>Sector</span>
					<button
						type="button"
						data-testid="clear-categories"
						onClick={() => setSelectedCategories([])}
						disabled={selectedCategories.length === 0}
						style={{
							fontSize: "0.75rem",
							padding: "0.1rem 0.4rem",
						}}
					>
						Clear
					</button>
				</div>
				<label
					style={{
						display: "flex",
						alignItems: "center",
						padding: "0.2rem 0.4rem",
						fontSize: "0.8rem",
						borderBottom: "1px solid #eee",
						cursor: "pointer",
						userSelect: "none",
					}}
				>
					<input
						type="checkbox"
						checked={selectAllState === "checked"}
						ref={(el) => {
							if (el) el.indeterminate = selectAllState === "indeterminate";
						}}
						onChange={toggleSelectAll}
					/>{" "}
					Select all
				</label>
				<div
					data-testid="category-list"
					style={{
						border: "1px solid #eee",
						borderRadius: 3,
						padding: "0.25rem 0",
						maxHeight: "12rem",
						overflowY: "auto",
					}}
				>
					{sectorTree.size === 0 && (
						<div style={{ color: "#888", padding: "0.25rem 0.4rem" }}>
							None loaded
						</div>
					)}
					{[...sectorTree.entries()].map(
						([sector, { subSectorNames, symbols }]) => {
							const expanded = expandedSectors.has(sector);
							const checkState = sectorCheckState(sector, subSectorNames);
							return (
								<div key={sector}>
									{/* Sector header row */}
									<div
										data-testid={`sector-header-${sector}`}
										onClick={() => toggleSector(sector)}
										style={{
											display: "flex",
											alignItems: "center",
											padding: "0.15rem 0.4rem",
											cursor: "pointer",
											userSelect: "none",
											fontWeight: 600,
											fontSize: "0.8rem",
										}}
									>
										<span style={{ marginRight: "0.3rem", width: "1em" }}>
											{expanded ? "\u25BC" : "\u25B6"}
										</span>
										<label
											onClick={(e) => {
												e.stopPropagation();
												toggleSectorSelection(sector, subSectorNames);
											}}
											style={{ flex: 1, cursor: "pointer" }}
										>
											<input
												type="checkbox"
												checked={checkState === "checked"}
												ref={(el) => {
													if (el)
														el.indeterminate = checkState === "indeterminate";
												}}
												onChange={() =>
													toggleSectorSelection(sector, subSectorNames)
												}
											/>{" "}
											{sector}
										</label>
										<span style={{ color: "#888", fontSize: "0.75rem" }}>
											{symbols.length}
										</span>
									</div>

									{/* Sub-sector list (collapsible) */}
									{expanded && (
										<div style={{ paddingLeft: "1.5rem" }}>
											{subSectorNames.map((sub) => (
												<label
													key={sub}
													style={{ display: "block", fontSize: "0.78rem" }}
												>
													<input
														type="checkbox"
														checked={selectedCategories.includes(sub)}
														onChange={() => toggleCategory(sub)}
													/>{" "}
													{sub}
												</label>
											))}
										</div>
									)}
								</div>
							);
						},
					)}
				</div>
			</div>

			<div>
				<div style={{ fontWeight: 600 }}>
					Coverage range:{" "}
					<span style={{ fontWeight: 400 }}>
						{(coverageRange[0] * 100).toFixed(0)}% –{" "}
						{(coverageRange[1] * 100).toFixed(0)}%
					</span>
				</div>
				<div style={{ padding: "0.25rem 0.5rem" }}>
					<Slider
						range
						min={0}
						max={1}
						step={0.01}
						value={coverageRange}
						onChange={(v) => {
							if (Array.isArray(v))
								setCoverageRange([v[0], v[1]] as [number, number]);
						}}
						allowCross={false}
					/>
				</div>
			</div>

			<div>
				<div style={{ fontWeight: 600 }}>
					Symbol Event count:{" "}
					<span style={{ fontWeight: 400 }}>
						{effectiveCountRange[0]} – {effectiveCountRange[1]}
					</span>
				</div>
				<div style={{ padding: "0.25rem 0.5rem" }}>
					<Slider
						range
						min={0}
						max={Math.max(1, symbolEventCountMax)}
						step={1}
						value={effectiveCountRange}
						onChange={(v) => {
							if (Array.isArray(v))
								setSymbolEventCountRange([v[0], v[1]] as [number, number]);
						}}
						allowCross={false}
						disabled={symbolEventCountMax === 0}
					/>
				</div>
			</div>

			<div>
				<div style={{ fontWeight: 600 }}>Quick filter</div>
				<button onClick={() => setCoverageRange([0, 0])}>Zero</button>{" "}
				<button onClick={() => setCoverageRange([0.0001, 1])}>Non-Zero</button>{" "}
				<button onClick={() => setCoverageRange([1, 1])}>Full</button>{" "}
				<button onClick={() => setCoverageRange([0, 0.9999])}>Non-Full</button>{" "}
				<button onClick={() => setCoverageRange([0.0001, 0.2499])}>
					Low, Partial
				</button>{" "}
				<button onClick={() => setCoverageRange([0.25, 0.7499])}>Middle</button>{" "}
				<button onClick={() => setCoverageRange([0.75, 0.9999])}>
					High, Partial
				</button>
			</div>

			<div>
				<div style={{ fontWeight: 600 }}>Top-N</div>
				<select
					value={topNMode ?? ""}
					onChange={(e) =>
						setTopNMode(
							e.target.value === ""
								? null
								: (e.target.value as "highest" | "lowest"),
						)
					}
				>
					<option value="">off</option>
					<option value="highest">highest</option>
					<option value="lowest">lowest</option>
				</select>{" "}
				<input
					type="number"
					min={5}
					max={50}
					value={topN}
					onChange={(e) => setTopN(Number(e.target.value) || 20)}
					style={{ width: "4em" }}
				/>
			</div>

			<hr
				style={{
					margin: "0.25rem 0",
					border: "none",
					borderTop: "1px solid #ddd",
				}}
			/>

			<div
				style={{
					display: "flex",
					alignItems: "center",
					justifyContent: "space-between",
				}}
			>
				<button
					onClick={handleSelectRandom}
					disabled={isSelectRandomDisabled}
					aria-label="Select random symbols from the visible list"
					title={isSelectRandomDisabled ? disabledTitle : undefined}
					data-testid="select-random-button"
				>
					Select Random
				</button>
				<input
					type="number"
					min={1}
					max={50}
					value={Number.isFinite(randomN) ? randomN : ""}
					onChange={handleNChange}
					onBlur={() => {
						if (!Number.isFinite(randomN)) setRandomN(lastValidN);
					}}
					style={{ width: "4em" }}
					title="Number of symbols to randomly select"
					aria-label="Number of symbols to select"
					data-testid="select-random-n"
				/>
			</div>

			<button onClick={resetAll}>Reset all</button>
		</aside>
	);
}
