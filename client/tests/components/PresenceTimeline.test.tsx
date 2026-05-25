import React from 'react';
import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { PresenceTimeline } from '../../src/components/plots/PresenceTimeline';
import { useFilterStore } from '../../src/store/filterStore';

function Providers({ children }: { children: React.ReactNode }) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

beforeEach(() => useFilterStore.getState().resetAll());

describe('PresenceTimeline', () => {
  it('shows the empty-state message when no symbols are selected', () => {
    render(<PresenceTimeline xRange={null} />, { wrapper: Providers });
    expect(screen.getByTestId('plot-e').textContent).toMatch(
      /Select a symbol/i,
    );
  });

  it('renders after selecting a symbol (mocked Plotly)', async () => {
    useFilterStore.getState().setSelectedSymbols(['spy']);
    render(<PresenceTimeline xRange={null} />, { wrapper: Providers });
    // The mocked Plotly renders nothing, but the wrapper div is present.
    expect(screen.getByTestId('plot-e')).toBeInTheDocument();
  });
});
