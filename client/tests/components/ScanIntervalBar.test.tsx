import type React from 'react';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { http, HttpResponse } from 'msw';
import { ScanIntervalBar } from '../../src/components/plots/ScanIntervalBar';
import { useFilterStore } from '../../src/store/filterStore';
import { server } from '../mswServer';
import type { ScanIntervalRow } from '@shared/types';

// Override global react-plotly.js mock (from setup.ts) to capture data/layout/onClick props.
let capturedData: unknown = null;
let capturedLayout: unknown = null;
let capturedOnClick: ((e: {
  points?: Array<{ x?: string }>;
}) => void) | null = null;

vi.mock('react-plotly.js', () => ({
  default: (props: {
    data: unknown;
    layout: unknown;
    onClick: unknown;
  }) => {
    capturedData = props.data;
    capturedLayout = props.layout;
    capturedOnClick = props.onClick as (
      e: { points?: Array<{ x?: string }> },
    ) => void;
    return <div data-testid="plotly-mock" />;
  },
}));

const scanIntervalFixture: ScanIntervalRow[] = [
  {
    symbol: 'spy',
    end_date: '2025-01-01',
    total_dates: 100,
    dates_present: 98,
    all_ohlcv_dates_present: false,
  },
  {
    symbol: 'spy',
    end_date: '2025-01-02',
    total_dates: 100,
    dates_present: 0,
    all_ohlcv_dates_present: false,
  },
  {
    symbol: 'spy',
    end_date: '2025-01-03',
    total_dates: 100,
    dates_present: 50,
    all_ohlcv_dates_present: false,
  },
];

function Wrapper({ children }: { children: React.ReactNode }) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

beforeEach(() => {
  useFilterStore.getState().resetAll();
  capturedData = null;
  capturedLayout = null;
  capturedOnClick = null;
});

describe('ScanIntervalBar', () => {
  it('renders empty state when no active symbol', () => {
    render(<ScanIntervalBar xRange={null} />, { wrapper: Wrapper });
    expect(screen.getByTestId('plot-f').textContent).toMatch(
      /Select a symbol/i,
    );
  });

  it('renders loading state when data is undefined', () => {
    useFilterStore.getState().setSelectedSymbols(['spy']);
    render(<ScanIntervalBar xRange={null} />, { wrapper: Wrapper });
    expect(screen.getByTestId('plot-f').textContent).toMatch(/Loading/i);
  });

  it('renders rug trace alongside bar trace', async () => {
    server.use(
      http.post('/api/scan-intervals', () =>
        HttpResponse.json(scanIntervalFixture),
      ),
    );
    useFilterStore.getState().setSelectedSymbols(['spy']);
    render(<ScanIntervalBar xRange={null} />, { wrapper: Wrapper });
    await waitFor(() => expect(capturedData).not.toBeNull());
    expect(capturedData).toHaveLength(2);
  });

  it('rug trace has correct configuration', async () => {
    server.use(
      http.post('/api/scan-intervals', () =>
        HttpResponse.json(scanIntervalFixture),
      ),
    );
    useFilterStore.getState().setSelectedSymbols(['spy']);
    render(<ScanIntervalBar xRange={null} />, { wrapper: Wrapper });
    await waitFor(() => expect(capturedData).not.toBeNull());
    const traces = capturedData as unknown[];
    const rugTrace = traces[0] as Record<string, unknown>;
    expect(rugTrace.type).toBe('scatter');
    expect(rugTrace.mode).toBe('markers');
    expect(rugTrace.showlegend).toBe(false);
    const barTrace = traces[1] as Record<string, unknown>;
    expect(barTrace.type).toBe('bar');
    expect(barTrace.showlegend).toBe(false);
    const marker = rugTrace.marker as Record<string, unknown>;
    expect(marker.symbol).toBe('line-ns');
    expect(marker.size).toBe(8);
    expect(marker.color).toBe('#333');
    const markerLine = marker.line as Record<string, unknown>;
        expect(markerLine.color).toBe('#333');
        expect(markerLine.width).toBe(1.5);
    const yValues = rugTrace.y as number[];
    expect(yValues[0]).toBe(-0.03);
    expect(yValues[1]).toBe(-0.03);
    expect(yValues[2]).toBe(-0.03);
    const xValues = rugTrace.x as string[];
    expect(xValues).toEqual(['2025-01-01', '2025-01-02', '2025-01-03']);
  });

  it('yaxis range is extended to include rug', async () => {
    server.use(
      http.post('/api/scan-intervals', () =>
        HttpResponse.json(scanIntervalFixture),
      ),
    );
    useFilterStore.getState().setSelectedSymbols(['spy']);
    render(<ScanIntervalBar xRange={null} />, { wrapper: Wrapper });
    await waitFor(() => expect(capturedLayout).not.toBeNull());
    const layout = capturedLayout as Record<string, unknown>;
    const yaxis = layout.yaxis as { range: number[]; autorange: boolean };
    expect(yaxis.range).toEqual([-0.05, 1.05]);
    expect(yaxis.autorange).toBe(false);
  });

  it('click on rug tick sets dateRange', async () => {
    server.use(
      http.post('/api/scan-intervals', () =>
        HttpResponse.json(scanIntervalFixture),
      ),
    );
    useFilterStore.getState().setSelectedSymbols(['spy']);
    render(<ScanIntervalBar xRange={null} />, { wrapper: Wrapper });
    await waitFor(() => expect(capturedOnClick).not.toBeNull());
    capturedOnClick!({ points: [{ x: '2025-01-02' }] });
    expect(useFilterStore.getState().dateRange).toEqual([
      '2025-01-02',
      '2025-01-02',
    ]);
  });
});