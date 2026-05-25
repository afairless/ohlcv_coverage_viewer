import { useMemo } from 'react';
import { useFilterStore } from '../../store/filterStore';
import { useSymbolSummary } from '../../hooks/useSymbolSummary';
import { useCategories } from '../../hooks/useCategories';

export function Sidebar() {
  const {
    selectedSymbols,
    selectedCategories,
    coverageRange,
    minScanIntervals,
    symbolSearch,
    topN,
    topNMode,
    toggleSymbol,
    setSelectedCategories,
    setCoverageRange,
    setMinScanIntervals,
    setSymbolSearch,
    setTopN,
    setTopNMode,
    resetAll,
  } = useFilterStore();

  const { data: symbols } = useSymbolSummary();
  const { data: cats } = useCategories();

  const categoryOptions = useMemo(
    () => [...new Set((cats ?? []).map((c) => c.category))].sort(),
    [cats],
  );

  const catMap = useMemo(() => {
    const m = new Map<string, Set<string>>();
    (cats ?? []).forEach(({ symbol, category }) => {
      if (!m.has(symbol)) m.set(symbol, new Set());
      m.get(symbol)!.add(category);
    });
    return m;
  }, [cats]);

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
      if (r.scan_count < minScanIntervals) return false;
      if (lower && !r.symbol.startsWith(lower)) return false;
      return true;
    });
    if (topNMode === 'best') {
      rows = [...rows]
        .sort((a, b) => b.coverage_rate - a.coverage_rate)
        .slice(0, topN);
    } else if (topNMode === 'worst') {
      rows = [...rows]
        .sort((a, b) => a.coverage_rate - b.coverage_rate)
        .slice(0, topN);
    }
    return rows;
  }, [
    symbols,
    coverageRange,
    selectedCategories,
    minScanIntervals,
    symbolSearch,
    topNMode,
    topN,
    catMap,
  ]);

  return (
    <aside
      style={{
        width: '15rem',
        padding: '0.75rem',
        borderRight: '1px solid #ddd',
        display: 'flex',
        flexDirection: 'column',
        gap: '0.75rem',
        fontSize: '0.85rem',
        overflowY: 'auto',
        maxHeight: 'calc(100vh - 200px)',
      }}
    >
      <div>
        <input
          data-testid="symbol-search"
          type="search"
          placeholder="Search symbol prefix"
          value={symbolSearch}
          onChange={(e) => setSymbolSearch(e.target.value)}
          style={{ width: '100%' }}
        />
      </div>

      <div style={{ flex: '0 0 auto', maxHeight: '12rem', overflowY: 'auto' }}>
        <div style={{ fontWeight: 600 }}>
          Symbols ({visibleSymbols.length})
        </div>
        <ul style={{ listStyle: 'none', padding: 0, margin: 0 }}>
          {visibleSymbols.slice(0, 200).map((r) => {
            const checked = selectedSymbols.includes(r.symbol);
            return (
              <li key={r.symbol}>
                <label>
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => toggleSymbol(r.symbol)}
                  />{' '}
                  {r.symbol}{' '}
                  <span style={{ color: '#888' }}>
                    {(r.coverage_rate * 100).toFixed(0)}%
                  </span>
                </label>
              </li>
            );
          })}
        </ul>
      </div>

      <div>
        <div style={{ fontWeight: 600 }}>Category</div>
        <select
          multiple
          value={selectedCategories}
          onChange={(e) =>
            setSelectedCategories(
              Array.from(e.target.selectedOptions).map((o) => o.value),
            )
          }
          style={{ width: '100%', minHeight: '4rem' }}
          data-testid="category-select"
        >
          {categoryOptions.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
      </div>

      <div>
        <div style={{ fontWeight: 600 }}>Coverage range</div>
        <input
          type="number"
          min={0}
          max={1}
          step={0.05}
          value={coverageRange[0]}
          onChange={(e) =>
            setCoverageRange([Number(e.target.value), coverageRange[1]])
          }
          style={{ width: '4em' }}
        />{' '}
        –{' '}
        <input
          type="number"
          min={0}
          max={1}
          step={0.05}
          value={coverageRange[1]}
          onChange={(e) =>
            setCoverageRange([coverageRange[0], Number(e.target.value)])
          }
          style={{ width: '4em' }}
        />
      </div>

      <div>
        <div style={{ fontWeight: 600 }}>Min scan intervals</div>
        <input
          type="number"
          min={0}
          value={minScanIntervals}
          onChange={(e) => setMinScanIntervals(Number(e.target.value) || 0)}
          style={{ width: '5em' }}
        />
      </div>

      <div>
        <div style={{ fontWeight: 600 }}>Quick filter</div>
        <button onClick={() => setCoverageRange([0, 0])}>Zero</button>{' '}
        <button onClick={() => setCoverageRange([1, 1])}>Full</button>{' '}
        <button onClick={() => setCoverageRange([0.0001, 0.5])}>Partial</button>{' '}
        <button onClick={() => setCoverageRange([0.75, 1])}>High</button>
      </div>

      <div>
        <div style={{ fontWeight: 600 }}>Top-N</div>
        <select
          value={topNMode ?? ''}
          onChange={(e) =>
            setTopNMode(
              e.target.value === '' ? null : (e.target.value as 'best' | 'worst'),
            )
          }
        >
          <option value="">off</option>
          <option value="best">best</option>
          <option value="worst">worst</option>
        </select>{' '}
        <input
          type="number"
          min={5}
          max={50}
          value={topN}
          onChange={(e) => setTopN(Number(e.target.value) || 20)}
          style={{ width: '4em' }}
        />
      </div>

      <button onClick={resetAll}>Reset all</button>
    </aside>
  );
}
