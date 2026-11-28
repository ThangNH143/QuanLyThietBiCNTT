/**
 * client/vite.config.ts
 * Vite 6 + React 19 + Tailwind CSS v4 configuration for QuanLyThietBiCNTT v3.0 SPA.
 * Reference: docs/ARCHITECTURE.md Section 3.1, 3.3 & docs/IMPLEMENTATION-PLAN.md T2.6.
 *
 * Dual-Path Tolerant IIS Sub-path configuration:
 *  - `base`: process.env.VITE_BASE_PATH || '/QuanLyThietBiCNTT/'
 *  - `server.proxy`: forwards both '/QuanLyThietBiCNTT/api' and '/api' to 'http://localhost:3000'
 */

import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

const rawBasePath = process.env.VITE_BASE_PATH || '/QuanLyThietBiCNTT/';
const normalizedBasePath = rawBasePath.endsWith('/') ? rawBasePath : `${rawBasePath}/`;

export default defineConfig({
  base: normalizedBasePath,
  plugins: [react(), tailwindcss()],
  server: {
    port: 5173,
    strictPort: true,
    proxy: {
      '/QuanLyThietBiCNTT/api': {
        target: 'http://localhost:3000',
        changeOrigin: true,
        rewrite: (reqPath) => reqPath.replace(/^\/QuanLyThietBiCNTT/, '')
      },
      '/api': {
        target: 'http://localhost:3000',
        changeOrigin: true
      }
    }
  },
  build: {
    outDir: 'dist',
    assetsDir: 'assets',
    emptyOutDir: true,
    sourcemap: false,
    target: 'es2022'
  },
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts', 'src/**/*.test.tsx']
  }
});
