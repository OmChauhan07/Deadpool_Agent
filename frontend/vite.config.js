/**
 * Responsibility: Vite config; proxies /api and /health to the loopback backend during development.
 */
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    host: '127.0.0.1',
    port: 5173,
    proxy: {
      '/api': 'http://127.0.0.1:4317',
      '/health': 'http://127.0.0.1:4317',
    },
  },
});
