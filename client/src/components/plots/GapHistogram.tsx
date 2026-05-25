import Plot from '../Plot';
import { useFilterStore } from '../../store/filterStore';

interface Props {
  testid?: string;
  title?: string;
  values: number[];
  symbolsByValue?: Map<number, string[]>;
  showReferenceLines?: boolean;
  color?: string;
}

export function GapHistogram({
  testid = 'plot-o',
  title = 'Plot O — Gap length distribution',
  values,
  symbolsByValue,
  showReferenceLines = true,
  color = '#ef4444',
}: Props) {
  const setSelectedSymbols = useFilterStore((s) => s.setSelectedSymbols);
  const lines = showReferenceLines ? [5, 21, 63] : [];
  return (
    <div data-testid={testid}>
      <Plot
        data={[
          {
            type: 'histogram',
            x: values,
            xbins: { start: 0, end: 200, size: 1 },
            marker: { color },
          },
        ]}
        layout={{
          title: { text: title },
          height: 320,
          margin: { l: 50, r: 20, t: 40, b: 40 },
          shapes: lines.map((v) => ({
            type: 'line',
            x0: v,
            x1: v,
            y0: 0,
            y1: 1,
            yref: 'paper',
            line: { color: '#666', dash: 'dash', width: 1 },
          })),
        }}
        style={{ width: '100%' }}
        onClick={(e) => {
          const x = (e.points?.[0] as { x?: number } | undefined)?.x;
          if (typeof x !== 'number' || !symbolsByValue) return;
          const syms = symbolsByValue.get(x) ?? [];
          if (syms.length) setSelectedSymbols(syms);
        }}
      />
    </div>
  );
}
