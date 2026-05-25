import { useEffect } from 'react';
import {
  QueryClient,
  QueryClientProvider,
  useQueryClient,
} from '@tanstack/react-query';
import { WINDOWS, type WindowSize } from '@shared/types';
import { api } from './api/client';
import { useFilterStore } from './store/filterStore';
import { GlobalStats } from './components/layout/GlobalStats';
import { Sidebar } from './components/layout/Sidebar';
import { TabLayout, type Tab } from './components/layout/TabLayout';
import { OverviewTab } from './components/tabs/OverviewTab';
import { SymbolTab } from './components/tabs/SymbolTab';
import { ScanTab } from './components/tabs/ScanTab';
import { WindowTab } from './components/tabs/WindowTab';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: { staleTime: Infinity, retry: 1 },
  },
});

function Header() {
  const window = useFilterStore((s) => s.window);
  const setWindow = useFilterStore((s) => s.setWindow);
  return (
    <header
      style={{
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        padding: '0.5rem 1rem',
        borderBottom: '1px solid #ddd',
      }}
    >
      <h1 style={{ margin: 0, fontSize: '1.2rem' }}>Coverage Explorer</h1>
      <label>
        Window:{' '}
        <select
          data-testid="window-select"
          value={window}
          onChange={(e) => setWindow(e.target.value as WindowSize)}
        >
          {WINDOWS.map((w) => (
            <option key={w} value={w}>
              {w}
            </option>
          ))}
        </select>
      </label>
    </header>
  );
}

function StartupPrefetch() {
  const qc = useQueryClient();
  useEffect(() => {
    for (const w of WINDOWS) {
      qc.prefetchQuery({
        queryKey: ['symbolSummary', w],
        queryFn: () => api.symbolSummary(w),
        staleTime: Infinity,
      });
      qc.prefetchQuery({
        queryKey: ['gapStats', w],
        queryFn: () => api.gapStats(w),
        staleTime: Infinity,
      });
    }
  }, [qc]);
  return null;
}

const TABS: Tab[] = [
  {
    id: 'overview',
    label: 'Overview',
    testId: 'tab-overview',
    render: () => <OverviewTab />,
  },
  {
    id: 'symbol',
    label: 'Symbol Explorer',
    testId: 'tab-symbol',
    render: () => <SymbolTab />,
  },
  {
    id: 'scan',
    label: 'Scan',
    testId: 'tab-scan',
    render: () => <ScanTab />,
  },
  {
    id: 'compare',
    label: 'Compare',
    testId: 'tab-compare',
    render: () => <WindowTab />,
  },
];

function Shell() {
  return (
    <>
      <StartupPrefetch />
      <Header />
      <div style={{ padding: '0.75rem 1rem' }}>
        <GlobalStats />
      </div>
      <div style={{ display: 'flex', height: 'calc(100vh - 220px)' }}>
        <Sidebar />
        <TabLayout tabs={TABS} />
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
