// ShipCheck Custom UI — Vite config.
// base: './' is REQUIRED: Forge serves the deployed build from a CDN path
// several folders deep, and Vite's default absolute asset paths (/assets/…)
// return HTTP 422 after `forge deploy` (blank page), even though the same
// build works under `forge tunnel`. Relative paths fix it.
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  base: './',
  plugins: [react()],
  build: {
    outDir: 'build',
    emptyOutDir: true,
  },
});
