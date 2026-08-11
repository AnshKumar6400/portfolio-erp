import { defineConfig } from 'tsup';

export default defineConfig({
  entry: [
    'src/index.ts',
    'src/gstin/index.ts',
    'src/state/index.ts',
    'src/pos/index.ts',
    'src/hsn-sac/index.ts',
    'src/tax-calc/index.ts',
    'src/invoice-numbering/index.ts',
    'src/e-invoice/index.ts',
    'src/e-way/index.ts',
    'src/tds/index.ts',
    'src/msme/index.ts',
    'src/amount-in-words/index.ts',
    'src/types/index.ts',
    'src/utils/index.ts',
  ],
  format: ['esm', 'cjs'],
  dts: true,
  clean: true,
  sourcemap: true,
  splitting: false,
  treeshake: true,
  target: 'es2022',
  outDir: 'dist',
  external: ['zod'],
});
