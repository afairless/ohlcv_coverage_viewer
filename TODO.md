# TODO — "Select Random" Button in Sidebar

Implements the feature specified in `docs/research/select-random-button.md`.

## Commit strategy

Each commit is self-contained, compiles cleanly, and preserves all existing passing tests. The feature is built in 3 incremental commits:

| Commit | What | Visible change? | Tests added? |
|--------|------|-----------------|-------------|
| 1 | Import + store plumbing + `selectedSet` memo | None | No |
| 2 | N-input + separator + input tests | Input field appears | Input tests |
| 3 | Button + full test suite | Button appears and works | All button tests |

---

## Commit 1 — Plumb the store and add `selectedSet` memo

**Files changed:** `client/src/components/layout/Sidebar.tsx`

**Changes:**

1. **React import** — add `useState` to the existing `{ useMemo }` import from `'react'`.

2. **Store destructuring** — add `setSelectedSymbols` to the existing `useFilterStore()` destructuring block. Place it alongside `resetAll` for logical grouping.

3. **`selectedSet` useMemo** — insert after the existing `visibleSymbols` useMemo (line ~114 in the current file):
   ```typescript
   const selectedSet = useMemo(() => new Set(selectedSymbols), [selectedSymbols]);
   ```
   This will be used by both `isSelectRandomDisabled` and the optional `disabledTitle` in Commit 3.

**Verification:**
- `npm run test` — all existing tests pass
- `npm run dev` — Sidebar loads without console errors; no visual change

**Why this commit first:** Zero visual change, zero risk. Sets up all the imports and derived data needed by subsequent commits. The `selectedSet` memo uses `selectedSymbols` which already exists in the store destructuring.

---

## Commit 2 — Add the N-input with separator

**Files changed:**
- `client/src/components/layout/Sidebar.tsx`
- `client/tests/components/Sidebar.test.tsx`

### Sidebar.tsx changes

After the existing `selectedSet` useMemo (added in Commit 1), add:

1. **Local state** — two `useState` calls:
   ```typescript
   const [randomN, setRandomN] = useState(12);
   const [lastValidN, setLastValidN] = useState(12);
   ```
   - `randomN`: current N value (may be `NaN` when input field is cleared)
   - `lastValidN`: most recent valid N, used to recover on blur from empty/invalid input

2. **`handleNChange` handler** — between the existing `toggleCategory` function and the `return` statement (or after `visibleSymbols`, before the return):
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

3. **JSX** — Between the Top-N `<div>` and the `<button onClick={resetAll}>Reset all</button>`, insert:

   a. A thin horizontal separator `<hr />` (or styled `<div>`) with `margin: '0.25rem 0'`
   b. A `<div>` row with `display: 'flex', alignItems: 'center', justifyContent: 'space-between'` containing:
      - The N `<input>` element (right side):
        ```tsx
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
          data-testid="select-random-n"
        />
        ```

   **Do not add the button yet** — just the input with a label or placeholder in the flex row. The plan shows the row as `Select Random [ 12 ]`, so the left side of the row can be a static `<span>` for now:
   ```tsx
   <span style={{ fontWeight: 600 }}>Select Random</span>
   ```

   This gives visual context for the input before the button exists.

### Sidebar.test.tsx changes

Add test cases that verify the N-input independently:

| Test | What it checks |
|------|---------------|
| `renders the Select Random input` | `screen.getByTestId('select-random-n')` exists, has `value` `12` |
| `N input accepts a valid number` | Type `5` → input value becomes `5` |
| `N input clamps to valid range` | `min=1`, `max=50` on the HTML attribute (browser-native clamping) |
| `N input recovers from empty on blur` | Clear field → blur → value restores to last valid N (default `12`) |

**Verification:**
- `npm run test` — all existing tests pass + 4 new input tests pass
- `npm run dev` — the "Select Random" row appears below Top-N with an input field

**Why this commit second:** The N-input is a self-contained UI widget. Adding it without the button is safe and testable. The separator visually sections it off. Users see the infrastructure before the feature is complete, which is fine for a development branch.

---

## Commit 3 — Add the button and full test suite

**Files changed:**
- `client/src/components/layout/Sidebar.tsx`
- `client/tests/components/Sidebar.test.tsx`

### Sidebar.tsx changes

1. **Replace the placeholder `<span>`** (left side of the flex row added in Commit 2) with the actual button:

   ```tsx
   <button
     onClick={handleSelectRandom}
     disabled={isSelectRandomDisabled}
     aria-label="Select random symbols from the visible list"
     title={isSelectRandomDisabled ? disabledTitle : undefined}
     data-testid="select-random-button"
   >
     Select Random
   </button>
   ```

2. **Add `handleSelectRandom` handler** — between `handleNChange` and the `return` statement:

   ```typescript
   function handleSelectRandom() {
     if (!Number.isFinite(randomN)) return;

     const selectedSet = new Set(selectedSymbols);
     const unselected = visibleSymbols
       .map(r => r.symbol)
       .filter(s => !selectedSet.has(s));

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

3. **Add `isSelectRandomDisabled`** — after the `selectedSet` useMemo:

   ```typescript
   const isSelectRandomDisabled =
     visibleSymbols.length === 0 ||
     !Number.isFinite(randomN) ||
     selectedSymbols.length >= randomN ||
     visibleSymbols.every(s => selectedSet.has(s.symbol));
   ```

4. **Add `disabledTitle`** — after `isSelectRandomDisabled`:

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

### Sidebar.test.tsx changes

Add the full test suite from the research plan. Key details:

1. **Mock `Math.random`** deterministically per-test where needed:
   ```typescript
   vi.spyOn(Math, 'random').mockReturnValue(0.01); // always picks first element
   ```
   Add `afterEach(() => { vi.restoreAllMocks(); })` to prevent cross-test pollution.

2. **Test cases** (in order of increasing complexity):

   | # | Test | Precondition | Assertion |
   |---|------|-------------|-----------|
   | 1 | Button renders enabled in default state | None | Button exists, `not(be.disabled)` |
   | 2 | Click selects min(N, V) when none selected | Default N=12, V=3 | `selectedSymbols.length === 3` (all visible symbols) |
   | 3 | Click adds N−X symbols when X already selected | Pre-select 1 symbol, N=3 | `selectedSymbols.length === 3` |
   | 4 | Picks from visible symbols only | Filter to 'sp' (spy only) | `selectedSymbols` equals `['spy']` |
   | 5 | N input changes how many are selected | Set N to 2 via input | `selectedSymbols.length === 2` |
   | 6 | Button is disabled when no symbols visible | Coverage `[0.5, 0.5]` filters all | Button is `be.disabled` |
   | 7 | Button is disabled when X >= N | Pre-select 3 symbols, N=3 | Button is `be.disabled` |
   | 8 | Button is disabled when all visible are selected | Pre-select spy+qqq, coverage `[0.5,1]` hides nugt, N=5 | Button is `be.disabled` (U=0) |
   | 9 | Button is disabled when N input is empty | Clear N input | Button is `be.disabled` (NaN guard) |
   | 10 | Clicking disabled button does nothing | Pre-select 3 (X ≥ N), attempt click | `selectedSymbols` unchanged |

3. **Import additions** — add to the existing vitest imports:
   ```typescript
   import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
   ```
   (Note: `afterEach` and `vi` are new; match the existing explicit-import style.)

4. **Testing pattern for pre-selecting symbols** — call `useFilterStore.getState()` directly:
   ```typescript
   useFilterStore.getState().setSelectedSymbols(['spy']); // pre-select in test
   ```

5. **Testing pattern for clicking the button** — use `userEvent`:
   ```typescript
   const user = userEvent.setup();
   await user.click(screen.getByTestId('select-random-button'));
   ```

**Verification:**
- `npm run test` — all 10+ existing tests pass + 10 new button tests pass
- `npm run dev` — button appears, click selects random symbols from visible list, disabled states work correctly

**Why this commit third:** The button is the feature. By this point the input and separator (Commit 2) and the plumbing (Commit 1) are already in place, so this commit is focused on the button's logic and its extensive test coverage.

---

## Rollback safety

Each commit can be reverted independently:
- `git revert HEAD` removes just the tests/button
- `git revert HEAD~1` removes the N-input and separator
- `git revert HEAD~2` removes the plumbing, leaving the app in its pre-feature state

No commit introduces dead code — each leaves the app in a working state with passing tests.

---

## Summary diagram

```
Start tree
    │
    ▼
[Commit 1]  useState import + setSelectedSymbols destructuring + selectedSet memo
    │                                                                    no visual change
    ▼
[Commit 2]  randomN/lastValidN state + handleNChange + separator + N-input JSX + input tests
    │                                                                    input visible
    ▼
[Commit 3]  handleSelectRandom + isSelectRandomDisabled + disabledTitle + button JSX + all button tests
    │                                                                    full feature
    ▼
  Done
```