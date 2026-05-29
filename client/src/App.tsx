import { useEffect } from 'react';
import {
  QueryClient,
  QueryClientProvider,
  useQueryClient,
} from '@tanstack/react-query';
import { PRE_OFFSETS, POST_OFFSETS, PRE_WINDOW_CONFIGS, ALL_WINDOW_CONFIGS, type PreOffset, type PostOffset } from '@shared/types';
import { api } from './api/client';
import { useFilterStore } from './store/filterStore';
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
  const pre = useFilterStore((s) => s.pre);
  const post = useFilterStore((s) => s.post);
  const setPre = useFilterStore((s) => s.setPre);
  const setPost = useFilterStore((s) => s.setPost);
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
      <div style={{ display: 'flex', gap: '1rem', alignItems: 'center' }}>
        <label>
          Pre-Scan:{' '}
          <select
            data-testid="pre-select"
            value={pre ?? ''}
            onChange={(e) => setPre((e.target.value as PreOffset) || null)}
          >
            <option value="" disabled={post === null}>
              off
            </option>
            {PRE_OFFSETS.map((w) => (
              <option key={w} value={w}>
                {w}
              </option>
            ))}
          </select>
        </label>
        <label>
          Post-Scan:{' '}
          <select
            data-testid="post-select"
            value={post ?? ''}
            onChange={(e) => setPost((e.target.value as PostOffset) || null)}
          >
            <option value="" disabled={pre === null}>
              off
            </option>
            {POST_OFFSETS.map((w) => (
              <option key={w} value={w}>
                {w}
              </option>
            ))}
          </select>
        </label>
      </div>
    </header>
  );
}

function StartupPrefetch() {
  const qc = useQueryClient();
  useEffect(() => {
    for (const cfg of ALL_WINDOW_CONFIGS) {
      qc.prefetchQuery({
        queryKey: ['symbolSummary', cfg.pre ?? 'null', cfg.post ?? 'null'],
        queryFn: () => api.symbolSummary(cfg),
        staleTime: Infinity,
      });
    }
    for (const cfg of PRE_WINDOW_CONFIGS) {
      qc.prefetchQuery({
        queryKey: ['gapStats', cfg.pre ?? 'null', cfg.post ?? 'null'],
        queryFn: () => api.gapStats(cfg),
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
    label: 'Symbol Timelines',
    testId: 'tab-symbol',
    render: () => <SymbolTab />,
  },
  {
    id: 'scan',
    label: 'Broad Trends',
    testId: 'tab-scan',
    render: () => <ScanTab />,
  },
  {
    id: 'compare',
    label: 'Across windows',
    testId: 'tab-compare',
    render: () => <WindowTab />,
  },
];

function Shell() {
  return (
    <>
      <StartupPrefetch />
      <Header />
      <div style={{ display: 'flex', height: 'calc(100vh - 130px)' }}>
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
