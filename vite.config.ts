import { resolve } from 'node:path';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

/**
 * Three builds share this file:
 *  - default:   popup, settings and studio pages and the module service worker
 *  - "content" and "editor": scripts that run in web pages. Chrome loads them as
 *               classic scripts, so each has to be one self-contained IIFE.
 */
export default defineConfig(({ mode }) => {
  const root = import.meta.dirname;
  const test = { include: ['tests/{unit,integration}/**/*.test.ts'] };

  if (mode === 'content' || mode === 'editor') {
    return {
      publicDir: false as const,
      build: {
        outDir: 'dist',
        emptyOutDir: false,
        target: 'chrome120',
        lib: {
          entry: resolve(root, `src/${mode}/index.ts`),
          formats: ['iife' as const],
          name: 'Chroma',
          fileName: () => `${mode}.js`,
        },
      },
      test,
    };
  }

  return {
    plugins: [react()],
    base: './',
    build: {
      outDir: 'dist',
      target: 'chrome120',
      modulePreload: false as const,
      rollupOptions: {
        input: {
          popup: resolve(root, 'popup.html'),
          options: resolve(root, 'options.html'),
          studio: resolve(root, 'studio.html'),
          background: resolve(root, 'src/background/index.ts'),
        },
        output: {
          entryFileNames: (chunk: { name: string }) =>
            chunk.name === 'background' ? 'background.js' : 'assets/[name]-[hash].js',
        },
      },
    },
    test,
  };
});
