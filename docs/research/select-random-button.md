# Plan: Add "Select Random" Button to Sidebar

**Date:** 2026-06-04
**Status:** Draft

---

## 1. Overview

Add a "Select Random" button and companion N-selector to the sidebar. The button picks random symbols from the currently displayed (filtered) symbol list and adds them to the user's selection.

### Behaviour specification

**Notation:** `X` = total number of currently selected symbols (visible or not). `V` = number of visible symbols. `U` = number of visible symbols **not already selected** (i.e., `|{s ∈ visibleSymbols | s ∉ selectedSymbols}|`).

| Condition | Button state | Behaviour when clicked |
|---|---|---|
| `visibleSymbols.length === 0` | Disabled | — (nothing to pick from) |
| `selectedSymbols.length >= N` | Disabled | — (already at or above target) |
| All visible symbols already selected (`U === 0`) | Disabled | — (nothing new to pick) |
| No symbols selected (`X = 0`) | Enabled | Select `min(N, V)` random symbols |
| `X` symbols selected, `0 < X < N` | Enabled | Select `min(N - X, U)` additional random symbols (excluding already-selected ones) |

> **Note on `U` (unselected visible count):** The code filters via `!selectedSymbols.includes(s)` rather than `V - X`. This matters when some selected symbols are not currently visible — `V - X` would underestimate the available pool, but the code correctly uses `U`.

**Additional invariants:**
- The three disabled conditions are **independent** (any one suffices). Together they cover all cases where clicking would select nothing, ensuring the button is always disabled when the result would be a no-op.
- **NaN guard:** When the N input is cleared (`randomN` is `NaN`), the button is also disabled. This prevents a silent no-op from the empty-input edge case (see `isSelectRandomDisabled` implementation for details).
- `U`-by-zero-remainder cases (e.g. `0 < X < N` but `U === 0`) are covered by the third disabled condition above, so there are no silent no-ops.

- **N** defaults to 12. The user can change it via a number input beside the button.
- Selections are **additive** — existing selections are preserved, and new random symbols are added on top.
- "Random" means a uniform random draw without replacement from the set of visible symbols.

### UI placement

Between the **Top-N** section and the **Reset all** button:

```
  Top-N
  [highest ▼] [ 20 ]

  Select Random  [ 12 ]    ← NEW
  [Reset all]              ← existing, now below
```

- **Left:** "Select Random" button
- **Right:** number input for N (default 12, min 1, max 50, step 1)
- The row uses `display: flex` with `justify-content: space-between` to align them.

---

## 2. Files to Modify

| File | Change |
|---|---|
| `client/src/components/layout/Sidebar.tsx` | Add the button + N-input row; implement the `handleSelectRandom` callback |
| `client/tests/components/Sidebar.test.tsx` | Add test cases for the new button behaviour |

The store already defines `setSelectedSymbols`; Sidebar.tsx needs to add it to its destructured `useFilterStore()` call. No changes to the store definition, server, shared types, or other hooks — this is a purely client-side UI feature.

---

## 3. Detailed Changes

### 3.1 Sidebar.tsx — Add local state and handler

**Local state**: `[randomN, setRandomN] = useState(12)` and `[lastValidN, setLastValidN] = useState(12)` — both component-local, neither needs to persist in the store. `lastValidN` tracks the most recent valid N so the field can recover from empty or invalid input on blur.

**React import — add `useState`**: The current file imports only `{ useMemo }` from `'react'`. Add `useState` to that import.

**Store destructuring — add to the existing destructuring:**

```typescript
const {
  selectedSymbols,
  // ... existing destructured values ...
  setSelectedSymbols,  // ← ADD (already defined in the store, not yet imported here)
  resetAll,
} = useFilterStore();
```

**Handler**:

```typescript
function handleSelectRandom() {
  // visibleSymbols is already computed as a useMemo in the component.
  // Guard: if randomN is NaN (empty input field), do nothing.
  if (!Number.isFinite(randomN)) return;

  const selectedSet = new Set(selectedSymbols);
  const unselected = visibleSymbols
    .map(r => r.symbol)
    .filter(s => !selectedSet.has(s));  // O(V) instead of O(V × X)

  // Clamp N to [1, 50] (defensive — HTML input has min/max but the
  // React state might have been set programmatically out of range)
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
```

**Derived `isSelectRandomDisabled` flag** (used in JSX for button state and visual feedback).
The button is disabled in any of these independent conditions:
- No symbols visible
- N input is empty or invalid (`randomN` is `NaN`) — prevents the NaN-silent-no-op edge case
- Already at or above the target N (`selectedSymbols.length >= randomN`)
- All visible symbols are already selected (`U === 0`)

For performance, compute a `selectedSet` once per render with `useMemo` (instead of O(V×X) `includes()` on every render):

```typescript
const selectedSet = useMemo(() => new Set(selectedSymbols), [selectedSymbols]);

const isSelectRandomDisabled =
  visibleSymbols.length === 0 ||
  !Number.isFinite(randomN) ||
  selectedSymbols.length >= randomN ||
  visibleSymbols.every(s => selectedSet.has(s.symbol));
```

> This covers every scenario that would result in a no-op, including the empty-N-input edge case, so silent no-ops are eliminated entirely.

**N-input handler with clamping and last-valid-value preservation:**

```typescript
const handleNChange = (e: React.ChangeEvent<HTMLInputElement>) => {
  const raw = Number(e.target.value);
  if (Number.isFinite(raw) && Number.isInteger(raw) && raw >= 1 && raw <= 50) {
    setRandomN(raw);
    setLastValidN(raw);
  } else if (e.target.value === '') {
    // field cleared — keep display empty; fall back on blur
    setRandomN(NaN);
  } else {
    // invalid characters typed → revert to last valid value
    setRandomN(lastValidN);
  }
};
```

**Note:** The `onBlur` handler uses a closure that captures `randomN` from the last render. When the field is empty, `randomN` is `NaN` (set by `handleNChange`), and blur restores the last valid value. This works correctly under React's current batching semantics.

**JSX** — Insert between the Top-N `<div>` and the `Reset all` `<button>`. Compute the title from the same conditions as `isSelectRandomDisabled` to avoid logic duplication:

```typescript
const disabledTitle =
  !visibleSymbols.length
    ? 'No symbols visible to pick from'
    : !Number.isFinite(randomN)
      ? 'Enter a number of symbols to select'
      : selectedSymbols.length >= randomN
        ? 'Already at or above selected-symbol target'
        : 'All visible symbols already selected';
```

```tsx
<div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
  <button
    onClick={handleSelectRandom}
    disabled={isSelectRandomDisabled}
    aria-label="Select random symbols from the visible list"
    title={isSelectRandomDisabled ? disabledTitle : undefined}
  >
    Select Random
  </button>
  <input
    type="number"
    min={1}
    max={50}
    value={Number.isFinite(randomN) ? randomN : ''}
    onChange={handleNChange}
    onBlur={() => { if (!Number.isFinite(randomN)) setRandomN(lastValidN); }}
    style={{ width: '4em' }}
    title="Number of symbols to randomly select"
    aria-label="Number of symbols to select"
  />
</div>

Add a thin horizontal separator (`<hr />` or a styled `<div>`) above the Select Random row to visually distinguish it from the Top-N controls. The existing `Reset all` button sits below without an extra separator (the flex gap provides spacing).

### 3.2 Sidebar.test.tsx — Add tests

**Context:** The mock fixture (`symbolSummaryFixture`) has exactly 3 symbols (`spy`, `qqq`, `nugt`). Coverage rates: spy=0.98, qqq=0.98, nugt=0. The default coverage range `[0, 1]` shows all 3. `V=3` in default state.

| Test case | What it verifies |
|---|---|
| "Select Random selects up to min(N, V) when none are selected" | Default N=12, V=3 → click selects **exactly 3** symbols (the fixture cap) |
| "Select Random adds N - X symbols when X already selected" | Pre-select 1 symbol, N=3, click → `selectedSymbols.length === 3` |
| "Select Random picks from visible symbols only" | Filter to 'sp' (only spy visible), click → `selectedSymbols` equals `['spy']` (not just length=1) |
| "N input changes the default" | Change input to 2, click → exactly 2 symbols selected (min(2, 3) = 2) |
| "Button is disabled when visibleSymbols is empty" | Set coverage to `[0.5, 0.5]` (excludes spy/qqq at 0.98 AND nugt at 0) → button is `disabled` |
| "Button is disabled when X >= N" | Pre-select 3 symbols, N=3 → button is `disabled` |
| "Button is disabled when all visible symbols are selected" | Pre-select spy and qqq (V=2 with coverage `[0.5, 1]` filtering out nugt), N=5, X=2 < 5, but U=0 → button is `disabled` |
| "Button is disabled when N input is empty" | Clear the N input field → button is `disabled` (NaN guard) |
| "Clicking disabled button does nothing" | Pre-select 3 symbols (X >= N), click disabled button → `selectedSymbols` unchanged |

Note on test fixture state: The existing `beforeEach(() => useFilterStore.getState().resetAll())` in `Sidebar.test.tsx` already resets the store between tests. Tests that pre-select symbols should call `useFilterStore.getState().setSelectedSymbols([...])` before rendering or interacting.

**Mocking Math.random** — Use `vi.spyOn(Math, 'random')` with deterministic return values. Restore in `afterEach` to avoid cross-test pollution:

```typescript
import { afterEach, vi } from 'vitest';

// afterEach is already available as a global (vitest globals: true),
// but importing explicitly is consistent with the existing test pattern.
afterEach(() => {
  vi.restoreAllMocks();
});

// Per-test usage:
vi.spyOn(Math, 'random').mockReturnValue(0.01);  // deterministic "first element"
```

---

## 4. Implementation Order

1. Open `Sidebar.tsx`, add `useState` for `randomN` and `lastValidN`; add `useState` to the React import
2. Add the `handleNChange` handler for the N input
3. Add the `handleSelectRandom` handler
4. Add the new JSX row (with separator) between Top-N and Reset all, plus the `selectedSet` useMemo and `disabledTitle` variable
5. Verify visually with `npm run dev`
6. Open `Sidebar.test.tsx`, add new test cases
7. Run `npm run test` to confirm all tests pass

---

## 5. Risks and Considerations

- **`selectedSymbols` is independent of `visibleSymbols`** — a symbol can be selected even if it's filtered out of the sidebar. The algorithm above only picks from the current visible list, so filtered-out symbols are never selected by this button. That matches the intent ("symbols currently displayed in the sidebar").
- **Performance** — `handleSelectRandom` runs synchronously on click; at most ~7,167 symbols. Using `Set` for the unselected filter keeps it O(V) (~10 μs).
- **`activeSymbol`** — not affected by this feature. The user can still click a specific symbol to set it as active.
- **No server changes needed** — all data is already client-side.
- **Disabled state feedback** — The button is disabled whenever clicking it would produce a no-op: no symbols visible, N input empty/invalid, already at or above the N target, or all visible symbols already selected. The `disabledTitle` variable provides the specific reason on hover (computed from the same conditions as `isSelectRandomDisabled` to avoid desync). This eliminates silent no-ops entirely, including the empty-N-input edge case.
- **Partial selection (fewer than N added)** — If fewer visible/unselected symbols remain than N requests, the button silently selects what's available. No toast or notification is shown; this is consistent with the rest of the UI's "no alerts" pattern.