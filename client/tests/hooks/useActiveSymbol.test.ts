import { describe, it, expect, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useActiveSymbol } from '../../src/hooks/useActiveSymbol';
import { useFilterStore } from '../../src/store/filterStore';

beforeEach(() => useFilterStore.getState().resetAll());

describe('useActiveSymbol', () => {
  it('returns null when no symbols are selected', () => {
    const { result } = renderHook(() => useActiveSymbol());
    expect(result.current).toBeNull();
  });

  it('falls back to the first selected symbol when activeSymbol is null', () => {
    act(() => useFilterStore.getState().setSelectedSymbols(['spy', 'qqq']));
    const { result } = renderHook(() => useActiveSymbol());
    expect(result.current).toBe('spy');
  });

  it('returns activeSymbol when it is in the selection', () => {
    act(() => {
      useFilterStore.getState().setSelectedSymbols(['spy', 'qqq', 'nugt']);
      useFilterStore.getState().setActiveSymbol('qqq');
    });
    const { result } = renderHook(() => useActiveSymbol());
    expect(result.current).toBe('qqq');
  });

  it('falls back when activeSymbol is set but no longer in the selection', () => {
    act(() => {
      useFilterStore.getState().setSelectedSymbols(['spy', 'qqq']);
      useFilterStore.getState().setActiveSymbol('nugt');
    });
    const { result } = renderHook(() => useActiveSymbol());
    expect(result.current).toBe('spy');
  });
});
