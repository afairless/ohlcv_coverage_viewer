import '@testing-library/jest-dom/vitest';
import { beforeAll, afterAll, afterEach, vi } from 'vitest';
import { server } from './mswServer';

// react-plotly.js needs a real canvas/WebGL context, which jsdom doesn't have.
// Replace it with a stub so component tests can still mount.
vi.mock('react-plotly.js', () => ({
  default: () => null,
}));

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());
