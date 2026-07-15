import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Default build emits the plugin UI into ui/ (served by serve.mjs over live data).
// The demo build overrides outDir to docs/ for GitHub Pages (see build:demo).
// base './' keeps asset paths relative so the same build works when served from a
// subpath (either the plugin's / route or owner.github.io/pr-walkthrough/).
export default defineConfig({
  root: 'ui-src',
  base: './',
  plugins: [react()],
  build: {
    outDir: '../ui',
    emptyOutDir: false,
  },
});
