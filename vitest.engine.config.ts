import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

// Slower tests that run the real Stockfish build in Node.
export default defineConfig({
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  test: { include: ['tests/**/*.engine.ts'], environment: 'node', testTimeout: 120_000, hookTimeout: 60_000 },
});
