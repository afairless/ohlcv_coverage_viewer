import type React from "react";
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { render, screen, waitFor, act } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Sidebar } from "../../src/components/layout/Sidebar";
import { useFilterStore } from "../../src/store/filterStore";

function Providers({ children }: { children: React.ReactNode }) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

beforeEach(() => {
  useFilterStore.setState(useFilterStore.getInitialState());
  useFilterStore.getState().initializeWindows("24w", "1d");
});

describe("Sidebar", () => {
  it("renders the mocked symbol list", async () => {
    render(<Sidebar />, { wrapper: Providers });
    await waitFor(() => expect(screen.getByText(/spy/)).toBeInTheDocument());
    expect(screen.getByText(/qqq/)).toBeInTheDocument();
    expect(screen.getByText(/nugt/)).toBeInTheDocument();
  });

  it("symbolSearch prefix-filters the visible list", async () => {
    const user = userEvent.setup();
    render(<Sidebar />, { wrapper: Providers });
    await waitFor(() => expect(screen.getByText(/spy/)).toBeInTheDocument());
    await user.type(screen.getByTestId("symbol-search"), "sp");
    expect(screen.queryByText(/qqq/)).not.toBeInTheDocument();
    expect(screen.queryByText(/nugt/)).not.toBeInTheDocument();
    expect(screen.getByText(/spy/)).toBeInTheDocument();
  });

  it("Reset all restores defaults", async () => {
    const user = userEvent.setup();
    render(<Sidebar />, { wrapper: Providers });
    await waitFor(() => expect(screen.getByText(/spy/)).toBeInTheDocument());
    await user.type(screen.getByTestId("symbol-search"), "sp");
    await user.click(screen.getByText("Reset all"));
    expect(useFilterStore.getState().symbolSearch).toBe("");
  });

  it("Clear button empties selectedCategories", async () => {
    const user = userEvent.setup();
    useFilterStore
      .getState()
      .setSelectedCategories(["Funds, Trusts, and Other Financial Vehicles"]);
    render(<Sidebar />, { wrapper: Providers });
    await waitFor(() => screen.getByTestId("clear-categories"));
    await user.click(screen.getByTestId("clear-categories"));
    expect(useFilterStore.getState().selectedCategories).toEqual([]);
  });

  it("Zero quick-filter sets coverageRange to [0, 0]", async () => {
    const user = userEvent.setup();
    render(<Sidebar />, { wrapper: Providers });
    await waitFor(() => screen.getByText("Zero"));
    await user.click(screen.getByText("Zero"));
    expect(useFilterStore.getState().coverageRange).toEqual([0, 0]);
  });

  describe("Sector tree", () => {
    it("renders Sectors header", async () => {
      render(<Sidebar />, { wrapper: Providers });
      await waitFor(() =>
        expect(screen.getByText("Sector")).toBeInTheDocument(),
      );
    });

    it("renders sectors as collapsible headers", async () => {
      render(<Sidebar />, { wrapper: Providers });
      await waitFor(() =>
        expect(
          screen.getByTestId("sector-header-Finance and Insurance"),
        ).toBeInTheDocument(),
      );
      expect(
        screen.getByTestId("sector-header-Manufacturing"),
      ).toBeInTheDocument();
    });

    it("clicking sector header expands sub-sector list", async () => {
      const user = userEvent.setup();
      render(<Sidebar />, { wrapper: Providers });
      await waitFor(() =>
        screen.getByTestId("sector-header-Finance and Insurance"),
      );
      // Sub-sector should not be visible before expansion
      expect(
        screen.queryByText("Funds, Trusts, and Other Financial Vehicles"),
      ).not.toBeInTheDocument();
      // Click the sector header div to expand
      await user.click(
        screen.getByTestId("sector-header-Finance and Insurance"),
      );
      expect(
        screen.getByText("Funds, Trusts, and Other Financial Vehicles"),
      ).toBeInTheDocument();
    });

    it("sector-level checkbox toggles all its sub-sectors", async () => {
      const user = userEvent.setup();
      render(<Sidebar />, { wrapper: Providers });
      await waitFor(() => screen.getByTestId("sector-header-Manufacturing"));
      // Click the Manufacturing sector checkbox to select Chemical Manufacturing
      const mfgCheckbox = screen
        .getByTestId("sector-header-Manufacturing")
        .querySelector('input[type="checkbox"]') as HTMLInputElement;
      expect(mfgCheckbox).not.toBeNull();
      await user.click(mfgCheckbox);
      expect(useFilterStore.getState().selectedCategories).toContain(
        "Chemical Manufacturing",
      );
      // Click again to deselect all
      await user.click(mfgCheckbox);
      expect(useFilterStore.getState().selectedCategories).toEqual([]);
    });

    it("partial sub-sector selection shows indeterminate sector checkbox", async () => {
      const user = userEvent.setup();
      render(<Sidebar />, { wrapper: Providers });
      await waitFor(() =>
        screen.getByTestId("sector-header-Finance and Insurance"),
      );
      // Click to expand the Finance and Insurance sector
      await user.click(
        screen.getByTestId("sector-header-Finance and Insurance"),
      );
      // Select exactly one of the two sub-sectors
      await user.click(
        screen.getByText("Funds, Trusts, and Other Financial Vehicles"),
      );
      // The sector checkbox should be indeterminate
      const fiCheckbox = screen
        .getByTestId("sector-header-Finance and Insurance")
        .querySelector('input[type="checkbox"]') as HTMLInputElement;
      expect(fiCheckbox).not.toBeNull();
      expect(fiCheckbox.indeterminate).toBe(true);
    });

    describe("Select all", () => {
      it("renders Select all checkbox", async () => {
        render(<Sidebar />, { wrapper: Providers });
        await waitFor(() =>
          expect(screen.getByText("Select all")).toBeInTheDocument(),
        );
      });

      it("Select all selects every sub-sector", async () => {
        const user = userEvent.setup();
        render(<Sidebar />, { wrapper: Providers });
        await waitFor(() => screen.getByText("Select all"));
        const checkbox = screen
          .getByText("Select all")
          .closest("label")
          ?.querySelector('input[type="checkbox"]') as HTMLInputElement;
        expect(checkbox).not.toBeNull();
        await user.click(checkbox);
        const state = useFilterStore.getState().selectedCategories;
        expect(state).toContain("Chemical Manufacturing");
        expect(state).toContain("Funds, Trusts, and Other Financial Vehicles");
        expect(state).toContain("Securities and Commodity Exchanges");
      });

      it("Select all after all selected deselects everything", async () => {
        const user = userEvent.setup();
        render(<Sidebar />, { wrapper: Providers });
        await waitFor(() => screen.getByText("Select all"));
        const checkbox = screen
          .getByText("Select all")
          .closest("label")
          ?.querySelector('input[type="checkbox"]') as HTMLInputElement;
        expect(checkbox).not.toBeNull();
        // Click to select all
        await user.click(checkbox);
        expect(useFilterStore.getState().selectedCategories.length).toBe(3);
        // Click again to deselect all
        await user.click(checkbox);
        expect(useFilterStore.getState().selectedCategories).toEqual([]);
      });

      it("Select all shows indeterminate after partial selection", async () => {
        render(<Sidebar />, { wrapper: Providers });
        await waitFor(() => screen.getByText("Select all"));
        // Select one sub-sector via the store
        act(() => {
          useFilterStore
            .getState()
            .setSelectedCategories(["Chemical Manufacturing"]);
        });
        const checkbox = screen
          .getByText("Select all")
          .closest("label")
          ?.querySelector('input[type="checkbox"]') as HTMLInputElement;
        expect(checkbox.indeterminate).toBe(true);
      });
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe("Select Random button", () => {
    it("renders enabled in default state", async () => {
      render(<Sidebar />, { wrapper: Providers });
      await waitFor(() => expect(screen.getByText(/spy/)).toBeInTheDocument());
      expect(screen.getByTestId("select-random-button")).not.toBeDisabled();
    });

    it("selects up to min(N, V) when none are selected", async () => {
      vi.spyOn(Math, "random").mockReturnValue(0.01);
      const user = userEvent.setup();
      render(<Sidebar />, { wrapper: Providers });
      await waitFor(() => screen.getByText(/spy/));
      await user.click(screen.getByTestId("select-random-button"));
      // N=12, V=3 → selects all 3 visible symbols
      expect(useFilterStore.getState().selectedSymbols.length).toBe(3);
    });

    it("adds N - X symbols when X already selected", async () => {
      vi.spyOn(Math, "random").mockReturnValue(0.01);
      useFilterStore.getState().setSelectedSymbols(["spy"]);
      // Override N to 3 via the input
      const user = userEvent.setup();
      render(<Sidebar />, { wrapper: Providers });
      await waitFor(() => screen.getByTestId("select-random-n"));
      const nInput = screen.getByTestId("select-random-n");
      await user.clear(nInput);
      await user.type(nInput, "3");
      await user.click(screen.getByTestId("select-random-button"));
      // X=1, N=3 → adds 2 more, total = 3
      expect(useFilterStore.getState().selectedSymbols.length).toBe(3);
    });

    it("picks from visible symbols only", async () => {
      vi.spyOn(Math, "random").mockReturnValue(0.01);
      const user = userEvent.setup();
      render(<Sidebar />, { wrapper: Providers });
      await waitFor(() => screen.getByText(/spy/));
      // Filter to 'sp' so only spy is visible
      await user.type(screen.getByTestId("symbol-search"), "sp");
      await user.click(screen.getByTestId("select-random-button"));
      expect(useFilterStore.getState().selectedSymbols).toEqual(["spy"]);
    });

    it("N input changes how many are selected", async () => {
      vi.spyOn(Math, "random").mockReturnValue(0.01);
      const user = userEvent.setup();
      render(<Sidebar />, { wrapper: Providers });
      await waitFor(() => screen.getByTestId("select-random-n"));
      const nInput = screen.getByTestId("select-random-n");
      await user.clear(nInput);
      await user.type(nInput, "2");
      await user.click(screen.getByTestId("select-random-button"));
      expect(useFilterStore.getState().selectedSymbols.length).toBe(2);
    });

    it("is disabled when no symbols visible", async () => {
      render(<Sidebar />, { wrapper: Providers });
      await waitFor(() => screen.getByText(/spy/));
      // Set coverage to [0.5, 0.5] — excludes spy (0.98), qqq (0.98), nugt (0)
      act(() => {
        useFilterStore.getState().setCoverageRange([0.5, 0.5]);
      });
      await waitFor(() => {
        expect(screen.getByTestId("select-random-button")).toBeDisabled();
      });
    });

    it("is disabled when X >= N", async () => {
      useFilterStore.getState().setSelectedSymbols(["spy", "qqq", "nugt"]);
      render(<Sidebar />, { wrapper: Providers });
      await waitFor(() => {
        expect(screen.getByTestId("select-random-button")).toBeDisabled();
      });
    });

    it("is disabled when all visible symbols are already selected", async () => {
      useFilterStore.getState().setSelectedSymbols(["spy", "qqq"]);
      useFilterStore.getState().setCoverageRange([0.5, 1]);
      render(<Sidebar />, { wrapper: Providers });
      // V=2 (spy, qqq), both selected, N=12 → U=0 but X < N
      await waitFor(() => {
        expect(screen.getByTestId("select-random-button")).toBeDisabled();
      });
    });

    it("is disabled when N input is empty", async () => {
      const user = userEvent.setup();
      render(<Sidebar />, { wrapper: Providers });
      await waitFor(() => screen.getByTestId("select-random-n"));
      const nInput = screen.getByTestId("select-random-n");
      await user.clear(nInput);
      // Button should be disabled because randomN is NaN
      await waitFor(() => {
        expect(screen.getByTestId("select-random-button")).toBeDisabled();
      });
    });

    it("clicking disabled button does nothing", async () => {
      const user = userEvent.setup();
      useFilterStore.getState().setSelectedSymbols(["spy", "qqq", "nugt"]);
      render(<Sidebar />, { wrapper: Providers });
      await waitFor(() => {
        expect(screen.getByTestId("select-random-button")).toBeDisabled();
      });
      await user.click(screen.getByTestId("select-random-button"));
      expect(useFilterStore.getState().selectedSymbols).toEqual([
        "spy",
        "qqq",
        "nugt",
      ]);
    });
  });

  describe("Select Random N-input", () => {
    it("renders the Select Random input with default value 12", async () => {
      render(<Sidebar />, { wrapper: Providers });
      await waitFor(() =>
        expect(screen.getByTestId("select-random-n")).toBeInTheDocument(),
      );
      expect(screen.getByTestId("select-random-n")).toHaveValue(12);
    });

    it("accepts a valid number", async () => {
      const user = userEvent.setup();
      render(<Sidebar />, { wrapper: Providers });
      await waitFor(() => screen.getByTestId("select-random-n"));
      const input = screen.getByTestId("select-random-n");
      await user.clear(input);
      await user.type(input, "5");
      expect(input).toHaveValue(5);
    });

    it("has min=1 and max=50 HTML attributes for browser-native clamping", async () => {
      render(<Sidebar />, { wrapper: Providers });
      await waitFor(() => screen.getByTestId("select-random-n"));
      const input = screen.getByTestId("select-random-n");
      expect(input).toHaveAttribute("min", "1");
      expect(input).toHaveAttribute("max", "50");
    });

    it("recovers from empty value on blur, restoring last valid N", async () => {
      const user = userEvent.setup();
      render(<Sidebar />, { wrapper: Providers });
      await waitFor(() => screen.getByTestId("select-random-n"));
      const input = screen.getByTestId("select-random-n");
      await user.clear(input);
      expect(input).toHaveValue(null); // empty
      await user.tab(); // blur
      expect(input).toHaveValue(12); // restored to default
    });
  });
});
