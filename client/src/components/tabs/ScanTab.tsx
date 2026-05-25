import { ScanCoverageScatter } from '../plots/ScanCoverageScatter';
import { RollingCoverage } from '../plots/RollingCoverage';
import { YearlyCoverageBar } from '../plots/YearlyCoverageBar';

export function ScanTab() {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
      <ScanCoverageScatter />
      <RollingCoverage />
      <YearlyCoverageBar />
    </div>
  );
}
