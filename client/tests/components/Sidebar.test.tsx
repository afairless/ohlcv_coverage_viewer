import type React from 'react';
import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Sidebar } from '../../src/components/layout/Sidebar';
import { useFilterStore } from '../../src/store/filterStore';

function Providers({ children }: { children: React.ReactNode }) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

beforeEach(() => useFilterStore.getState().resetAll());

describe('Sidebar', () => {
  it('renders the mocked symbol list', async () => {
    render(<Sidebar />, { wrapper: Providers });
    await waitFor(() => expect(screen.getByText(/spy/)).toBeInTheDocument());
    expect(screen.getByText(/qqq/)).toBeInTheDocument();
    expect(screen.getByText(/nugt/)).toBeInTheDocument();
  });

  it('symbolSearch prefix-filters the visible list', async () => {
    const user = userEvent.setup();
    render(<Sidebar />, { wrapper: Providers });
    await waitFor(() => expect(screen.getByText(/spy/)).toBeInTheDocument());
    await user.type(screen.getByTestId('symbol-search'), 'sp');
    expect(screen.queryByText(/qqq/)).not.toBeInTheDocument();
    expect(screen.queryByText(/nugt/)).not.toBeInTheDocument();
    expect(screen.getByText(/spy/)).toBeInTheDocument();
  });

  it('Reset all restores defaults', async () => {
    const user = userEvent.setup();
    render(<Sidebar />, { wrapper: Providers });
    await waitFor(() => expect(screen.getByText(/spy/)).toBeInTheDocument());
    await user.type(screen.getByTestId('symbol-search'), 'sp');
    await user.click(screen.getByText('Reset all'));
    expect(useFilterStore.getState().symbolSearch).toBe('');
  });

  it('Clear button empties selectedCategories', async () => {
    const user = userEvent.setup();
    useFilterStore.getState().setSelectedCategories(['Broad Market ETF']);
    render(<Sidebar />, { wrapper: Providers });
    await waitFor(() => screen.getByTestId('clear-categories'));
    await user.click(screen.getByTestId('clear-categories'));
    expect(useFilterStore.getState().selectedCategories).toEqual([]);
  });

  it('Zero quick-filter sets coverageRange to [0, 0]', async () => {
    const user = userEvent.setup();
    render(<Sidebar />, { wrapper: Providers });
    await waitFor(() => screen.getByText('Zero'));
    await user.click(screen.getByText('Zero'));
    expect(useFilterStore.getState().coverageRange).toEqual([0, 0]);
  });

  describe('Select Random N-input', () => {
    it('renders the Select Random input with default value 12', async () => {
      render(<Sidebar />, { wrapper: Providers });
      await waitFor(() => expect(screen.getByTestId('select-random-n')).toBeInTheDocument());
      expect(screen.getByTestId('select-random-n')).toHaveValue(12);
    });

    it('accepts a valid number', async () => {
      const user = userEvent.setup();
      render(<Sidebar />, { wrapper: Providers });
      await waitFor(() => screen.getByTestId('select-random-n'));
      const input = screen.getByTestId('select-random-n');
      await user.clear(input);
      await user.type(input, '5');
      expect(input).toHaveValue(5);
    });

    it('has min=1 and max=50 HTML attributes for browser-native clamping', async () => {
      render(<Sidebar />, { wrapper: Providers });
      await waitFor(() => screen.getByTestId('select-random-n'));
      const input = screen.getByTestId('select-random-n');
      expect(input).toHaveAttribute('min', '1');
      expect(input).toHaveAttribute('max', '50');
    });

    it('recovers from empty value on blur, restoring last valid N', async () => {
      const user = userEvent.setup();
      render(<Sidebar />, { wrapper: Providers });
      await waitFor(() => screen.getByTestId('select-random-n'));
      const input = screen.getByTestId('select-random-n');
      await user.clear(input);
      expect(input).toHaveValue(null); // empty
      await user.tab(); // blur
      expect(input).toHaveValue(12); // restored to default
    });
  });
});
