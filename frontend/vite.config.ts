import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { fileURLToPath, URL } from 'node:url';
import { defineConfig } from 'vite';

const api = process.env.LAUNCH_API ?? 'http://127.0.0.1:3000';

export default defineConfig({
  root: fileURLToPath(new URL('.', import.meta.url)),
  plugins: [react(), tailwindcss()],
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  // The host is passed through: the panel compares it with the origin of each request.
  server: { port: 5190, proxy: { '/api': { target: api, changeOrigin: false }, '/play-api': { target: api, changeOrigin: false, rewrite: path => path.replace(/^\/play-api/, '/api/v2/play') } } },
  build: { outDir: 'dist', emptyOutDir: true, sourcemap: false, chunkSizeWarningLimit: 900 }
});
