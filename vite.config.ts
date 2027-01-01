import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [react()],
  // Browsers only allow the camera on https or on localhost, so stay on localhost.
  server: { host: 'localhost', port: 5173, open: true },
  preview: { host: 'localhost', port: 4173 },
  worker: { format: 'es' },
  test: { include: ['tests/**/*.test.ts'] },
});
