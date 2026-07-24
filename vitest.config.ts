import { defineConfig } from 'vitest/config';

// Separate from vite.config.ts on purpose: that config builds the example demo
// into dist-demo and pulls in @vitejs/plugin-react, neither of which the unit
// tests need. Vitest prefers this file when both are present.
export default defineConfig({
  test: {
    include: ['test/**/*.test.ts'],
    environment: 'node',
  },
});
