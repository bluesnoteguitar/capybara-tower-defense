import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';
// M2a 樣品頁：npx vite build -c vite.sample.config.ts → dist-sample/sample.html
export default defineConfig({
  base: './',
  plugins: [viteSingleFile()],
  build: { outDir: 'dist-sample', rollupOptions: { input: 'sample.html' }, chunkSizeWarningLimit: 5000 },
});
