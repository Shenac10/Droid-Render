import pkg from './package.json';
import { resolve } from 'node:path';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  // Rutas relativas: así la web también funciona en GitHub Pages.
  base: './',
  define: { __APP_VERSION__: JSON.stringify(pkg.version) },
  test: {
    // Reutiliza workers: reduce mucho el coste de arranque en suites con muchos archivos.
    fileParallelism: false,
    isolate: false,
  },
  build: {
    rollupOptions: {
      input: {
        main: resolve(__dirname, 'index.html'),
        offline: resolve(__dirname, 'offline.html'),
      },
    },
  },
});
