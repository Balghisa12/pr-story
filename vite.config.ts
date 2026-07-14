import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Builds the demo into docs/ for GitHub Pages. base './' keeps asset paths relative
// so the same build works under a project subpath (owner.github.io/pr-walkthrough/).
export default defineConfig({
  root: 'ui-src',
  base: './',
  plugins: [react()],
  build: {
    outDir: '../docs',
    emptyOutDir: false,
  },
});
