/**
 * client/src/app/App.tsx
 * Root React 19 Application Component for QuanLyThietBiCNTT v3.0 SPA.
 */

import React from 'react';
import { AppProviders } from './providers';
import { AppRouter } from './router';

export function App(): React.ReactElement {
  return (
    <AppProviders>
      <AppRouter />
    </AppProviders>
  );
}

export default App;
