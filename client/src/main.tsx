/**
 * client/src/main.tsx
 * React 19 SPA Entrypoint for QuanLyThietBiCNTT v3.0 (BVĐKKV Long Khánh).
 * Reference: docs/ARCHITECTURE.md Section 3.1, 3.2, 5 & docs/IMPLEMENTATION-PLAN.md T2.6 & T2.7.
 *
 * Guarantees:
 *  1. Bundles 100% offline Vietnamese WOFF2 fonts via `@fontsource/inter` (0 Google Fonts / 0 CDN).
 *  2. Loads BVĐKKV Long Khánh medical design tokens (`./design-system/tokens.css`).
 *  3. Listens for `vite:preloadError` to automatically reload overnight LAN browser tabs
 *     when a new build is deployed on the server, preventing white-screen chunk mismatches.
 */

import React from 'react';
import ReactDOM from 'react-dom/client';

import '@fontsource/inter/400.css';
import '@fontsource/inter/500.css';
import '@fontsource/inter/600.css';
import '@fontsource/inter/700.css';
import './design-system/tokens.css';

import { App } from './app/App';

declare global {
  interface Window {
    __bvlkPreloadReloadedAt?: number;
  }
}

// Guard overnight hospital LAN workstations against stale dynamic chunk hashes after deployment
if (typeof window !== 'undefined') {
  window.addEventListener('vite:preloadError', (event) => {
    event.preventDefault();
    const now = Date.now();
    const lastReload = window.__bvlkPreloadReloadedAt ?? 0;
    if (now - lastReload > 15_000) {
      window.__bvlkPreloadReloadedAt = now;
      window.location.reload();
    }
  });
}

const rootElement = document.getElementById('root');
if (!rootElement) {
  throw new Error('Không tìm thấy phần tử gốc #root trong client/index.html.');
}

ReactDOM.createRoot(rootElement).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
