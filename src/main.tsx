import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import { initSafeArea } from './utils/safeArea';
import { AppErrorBoundary } from './components/AppErrorBoundary';
import { ConfigErrorScreen } from './components/ConfigErrorScreen';
import { isSupabaseConfigured, missingSupabaseEnvVars } from './lib/supabaseClient';

// Initialize safe area headroom for Android app and mobile screens
initSafeArea();

// Register service worker only in top-level production builds (never inside dev or preview iframes)
if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
  let isInIframe = false;
  try {
    isInIframe = window.self !== window.top;
  } catch {
    isInIframe = true;
  }
  const isLocalhost =
    window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1';
  const shouldRegisterSw = import.meta.env.PROD && !isInIframe && !isLocalhost;

  window.addEventListener('load', () => {
    if (!shouldRegisterSw) {
      navigator.serviceWorker
        .getRegistrations()
        .then((registrations) => {
          registrations.forEach((registration) => {
            registration.unregister().catch(() => {});
          });
        })
        .catch(() => {});
      return;
    }

    navigator.serviceWorker
      .register('/sw.js')
      .then((reg) => {
        if (import.meta.env.DEV) {
          console.log('[PWA] Service Worker registered successfully:', reg.scope);
        }
      })
      .catch((err) => {
        console.warn('[PWA] Service Worker registration failed:', err);
      });
  });
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AppErrorBoundary>
      {isSupabaseConfigured ? (
        <App />
      ) : (
        <ConfigErrorScreen missingVars={missingSupabaseEnvVars} />
      )}
    </AppErrorBoundary>
  </StrictMode>
);
