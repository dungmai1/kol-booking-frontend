'use client';

import { AsterThemeProvider } from '@fangxinyan/aster-ui/core';
import { useLayoutEffect, type ReactNode } from 'react';

const tokens = {
  '--af-accent': 'var(--primary)',
  '--af-accent-ink': 'var(--brand-red-pressed)',
  '--af-accent-soft': 'color-mix(in srgb, var(--brand-red) 12%, transparent)',
  '--af-on-accent': 'var(--primary-foreground)',
  '--af-focus': 'var(--focus-outer)',
  '--af-font': 'var(--font-inter), system-ui, sans-serif',
  '--af-strong': 'var(--ink)',
  '--af-ink': 'var(--ink)',
  '--af-page-strong': 'var(--ink)',
  '--af-text': 'var(--body-text)',
  '--af-muted': 'var(--mute)',
  '--af-solid': 'var(--ink)',
  '--af-solid-hover': 'var(--charcoal)',
  '--af-surface': 'var(--canvas)',
  '--af-surface-sunken': 'var(--surface-card)',
  '--af-overlay': 'var(--canvas)',
  '--af-wash': 'var(--surface-card)',
  '--af-hover': 'var(--secondary-bg)',
  '--af-r-btn': '9999px',
  '--af-r-input': '9999px',
  '--af-h-lg': '44px',
  '--af-fs-md': '14px',
};

export function AsterUIProvider({ children }: { children: ReactNode }) {
  // Hydration marker: load-in effects (e.g. `.kol-img`) only hide content once
  // React can reveal it again, so server-rendered pages never stay blank.
  useLayoutEffect(() => {
    document.documentElement.dataset.hydrated = '';
  }, []);

  return (
    <AsterThemeProvider
      className="kol-aster"
      mode="light"
      storage={false}
      tokens={tokens}
    >
      {children}
    </AsterThemeProvider>
  );
}
