import { defineConfig } from 'tsup';

export default defineConfig({
  entry: ['src/index.ts'],
  format: ['cjs', 'esm'],
  dts: true,
  clean: true,
  external: ['react', 'react-dom'],
  // The component uses hooks and touches `document`, so it cannot render in a
  // React Server Component. esbuild prepends this verbatim, which puts it in
  // the directive prologue of both bundles (ahead of the CJS "use strict").
  banner: { js: '"use client";' },
});
