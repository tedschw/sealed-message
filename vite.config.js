import { defineConfig } from 'vite';
export default defineConfig({
  worker: { format: 'es' },
  optimizeDeps: { exclude: ['snarkjs'] },
  build: { target: 'es2022', chunkSizeWarningLimit: 1600 },
});
