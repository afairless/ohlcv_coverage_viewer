# Plan: Add "Select All" Checkbox and Rename "Category" to "Sectors"

**Date:** 2026-06-10
**Status:** Draft

## 1. Overview

Two small UX improvements to the Sidebar:

1. **Rename "Category" → "Sectors"** — The flat `category` field was replaced with a `sector`/`sub_sector` tree. The header label should match the new data model.

2. **Add a "Select all" checkbox** above the sector tree — one click selects every sub-sector in every sector (adds all sub-sector names to `selectedCategories`). A second click deselects all (identical to the existing "Clear" button). Visually, the checkbox reflects the current state: unchecked (nothing selected), checked (everything selected), or indeterminate (partial selection).

## 2. Files to Modify

| # | File | Change |
|---|------|--------|
| 1 | `client/src/components/layout/Sidebar.tsx` | (A) Rename "Category" → "Sectors"; (B) Add "Select all" checkbox row above the tree |

| 2 | `client/tests/components/Sidebar.test.tsx` | (A) Update "Category" → "Sectors" text check if tested; (B) Add tests for "Select all" checkbox (toggle on, toggle off, indeterminate, interaction with Clear) |

## 3. Detailed Changes

### 3.1 Sidebar.tsx — Rename header

Change line ~307:
```tsx
// Old
<span>Category</span>

// New
<span>Sectors</span>
```

### 3.2 Sidebar.tsx — Add "Select all" checkbox

Insert a new row between the `<div style={{display:"flex", justifyContent:"space-between"...}}>` header row and the `<div data-testid="category-list">` tree container.

The row contains a single checkbox with the label "Select all". Its checked state mirrors the aggregate of all sub-sector selections:

| Condition | Checkbox state |
|-----------|---------------|
| No sub-sectors selected | unchecked |
| All sub-sectors selected | checked |
| Some sub-sectors selected | indeterminate |

**Implementation:**

```typescript
// A Set of all sub-sector names across the tree, for the "select all" logic.
const allSubSectors = useMemo(() => {
  const set = new Set<string>();
  for (const { subSectorNames } of sectorTree.values()) {
    for (const sub of subSectorNames) set.add(sub);
  }
  return set;
}, [sectorTree]);

// Derive the "select all" state from the current selection.
const selectAllState: 'checked' | 'unchecked' | 'indeterminate' = useMemo(() => {
  if (allSubSectors.size === 0) return 'unchecked';
  const selectedCount = [...allSubSectors].filter((sub) =>
    selectedCategories.includes(sub),
  ).length;
  if (selectedCount === 0) return 'unchecked';
  if (selectedCount === allSubSectors.size) return 'checked';
  return 'indeterminate';
}, [allSubSectors, selectedCategories]);

function toggleSelectAll() {
  if (selectAllState === 'checked') {
    setSelectedCategories([]);
  } else {
    setSelectedCategories([...allSubSectors]);
  }
}
```

**JSX (inserted after the header row, before the tree container):**

```tsx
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
```

### 3.3 Edge cases

- **Zero sub-sectors loaded** — `sectorTree` is empty (`sectorTree.size === 0`), so `allSubSectors` is the empty set. The "Select all" checkbox renders unchecked and clicking it does nothing (adds zero items, which is a no-op for `setSelectedCategories`). The existing "None loaded" message still appears at the top of the tree.

- **Clear button interaction** — Clicking "Clear" deselects everything. The "Select all" checkbox responds reactively (becomes unchecked). No special wiring needed — both share `selectedCategories` via the Zustand store.

- **Select all after Clear** — Clicking "Clear" then "Select all" selects every sub-sector. This is a correct flow.

- **Select all then Clear** — Clicking "Select all" (all checked) then "Clear" deselects everything. The "Select all" checkbox transitions from checked → unchecked.

- **Individual toggle after Select all** — If the user "Select all"s, then unticks one sub-sector, the "Select all" checkbox becomes indeterminate. Correct behavior.

### 3.4 Test updates (Sidebar.test.tsx)

| Test | What it asserts |
|------|----------------|
| **"renders Sectors header"** | `screen.getByText("Sectors")` is in the document |
| **"Select all checkbox shown"** | The "Select all" label is rendered |
| **"Select all selects every sub-sector"** | Click "Select all" → all `allSubSectors` entries are in `selectedCategories` |
| **"Select all after all selected deselects everything"** | Click "Select all" twice → `selectedCategories` is empty |
| **"Select all shows indeterminate after partial selection"** | Select one sub-sector → "Select all" checkbox `.indeterminate` is `true` |

The existing "Clear button empties selectedCategories" test already exercises the deselection path and requires no changes.

The existing "sector-level checkbox toggles all its sub-sectors" test already exercises the sector-level select-all and requires no changes.

Update the "Category tree" describe block label to "Sector tree" or keep it as is — either works since the describe string is test-internal.

## 4. Implementation Order

**Single commit** — this is a trivial feature. All changes are in two files:

```
Sidebar.tsx      → rename + add select-all
Sidebar.test.tsx → update + add tests
```

Commit message:

```
feat(client): Add "Select all" checkbox and rename "Category" to "Sectors"
```

## 5. Risks and Considerations

- **No data-layer changes needed** — `selectedCategories` in the Zustand store remains a `string[]` of sub-sector names. This is purely a UI addition.
- **Performance** — `allSubSectors` iterates the sector tree (20 sectors, 82 sub-sectors = ~102 entries). This is negligible. Ditto for the `selectAllState` memo which iterates `allSubSectors` and checks each against `selectedCategories`.
- **No new store actions** — `toggleSelectAll` uses the existing `setSelectedCategories` setter.