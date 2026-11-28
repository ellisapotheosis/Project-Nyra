import { defineConfig } from 'tsup';

export default defineConfig({
  entry: {
    index: 'src/index.ts',
    react: 'src/react/index.tsx',
  },
  format: ['cjs', 'esm'],
  // rollup-plugin-dts currently crashes against the repository's TypeScript 7
  // toolchain. Declarations are emitted by the package build script with tsc.
  dts: false,
  splitting: false,
  sourcemap: true,
  clean: true,
  external: ['react'],
});
