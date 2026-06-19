import { RollingCoverage } from '../plots/RollingCoverage';
import { YearlyCoverageBar } from '../plots/YearlyCoverageBar';

export function TrendsTab() {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
      <RollingCoverage />
      <YearlyCoverageBar />
    </div>
  );
}
