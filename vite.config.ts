import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { offline } from './scripts/offline-plugin.ts';

// The threaded engine needs SharedArrayBuffer, which needs these two headers.
const isolation = {
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Embedder-Policy': 'require-corp',
};

/** The preview answers with what public/_headers asks a real host for. */
const hosted = Object.fromEntries(
  readFileSync(new URL('./public/_headers', import.meta.url), 'utf8').split('\n\n')[0].split('\n').slice(1).map((l) => [l.slice(0, l.indexOf(':')).trim(), l.slice(l.indexOf(':') + 1).trim()]),
);

export default defineConfig({
  base: './',
  plugins: [react(), tailwindcss(), offline()],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
      // The build that takes its large file from public/engine. The usual one would put a second copy into the bundle.
      'onnxruntime-web/wasm': fileURLToPath(new URL('./node_modules/onnxruntime-web/dist/ort.wasm.min.mjs', import.meta.url)),
    },
  },
  worker: { format: 'es' },
  // Only workers use them, so the dev server would find them late and reload the page.
  optimizeDeps: { include: ['gifenc', 'phonemizer', 'onnxruntime-web/wasm'] },
  // Nothing is inlined as a data: address, which the content policy in public/_headers would refuse.
  build: { target: 'es2022', chunkSizeWarningLimit: 900, assetsInlineLimit: 0 },
  server: { headers: isolation },
  preview: { headers: hosted },
});
