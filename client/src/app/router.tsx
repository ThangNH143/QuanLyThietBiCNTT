/**
 * client/src/app/router.tsx
 * React Router v7 configuration compatible with IIS Sub-path (`basename={import.meta.env.BASE_URL}`).
 * Reference: docs/ARCHITECTURE.md Section 3.1, 3.3 & docs/PROJECT-RULES.md Section 5.3.
 */

import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { ShowcasePage } from './ShowcasePage';

export function AppRouter(): React.ReactElement {
  const rawBase = import.meta.env.BASE_URL || '/QuanLyThietBiCNTT/';
  const basename = rawBase === '/' ? '/' : rawBase.replace(/\/+$/, '');

  return (
    <BrowserRouter basename={basename}>
      <Routes>
        <Route path="/" element={<ShowcasePage />} />
        <Route path="/devices" element={<ShowcasePage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  );
}

export default AppRouter;
