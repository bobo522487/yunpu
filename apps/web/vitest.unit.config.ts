import path from 'node:path';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@': path.resolve(import.meta.dirname, './src'),
    },
  },
  test: {
    environment: 'node',
    include: [
      'src/components/ui/*.test.ts',
      'src/components/common/**/*.test.ts',
      'src/components/layout/*.test.ts',
      'src/features/**/*.test.ts',
      'src/store/*.test.ts',
      'src/lib/*.test.ts',
    ],
  },
});
