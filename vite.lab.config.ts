import { defineConfig } from 'vite';

// Builds the character lineup page on its own, into dist-lab/.
export default defineConfig({
  base: './',
  build: {
    target: 'es2022',
    outDir: 'dist-lab',
    chunkSizeWarningLimit: 2000,
    rollupOptions: {
      input: 'lab.html',
      output: { entryFileNames: 'assets/lab.js', chunkFileNames: 'assets/[name].js', assetFileNames: 'assets/[name][extname]' },
    },
  },
});
