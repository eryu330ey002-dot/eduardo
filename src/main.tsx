import {createRoot} from 'react-dom/client';
import {registerSW} from 'virtual:pwa-register';
import App from './App.tsx';
import ErrorBoundary from './components/ErrorBoundary.tsx';
import './index.css';

declare global {
  interface Window {
    __APP_MOUNTED__?: boolean;
  }
}

window.__APP_MOUNTED__ = true;

try {
  window.sessionStorage.removeItem('pwa_boot_recovered_v1');
} catch {
  // Ignore sessionStorage errors
}

const SW_RELOAD_GUARD = 'pwa_sw_reloaded_v1';

const triggerSingleReload = () => {
  try {
    if (window.sessionStorage.getItem(SW_RELOAD_GUARD) === '1') {
      return;
    }
    window.sessionStorage.setItem(SW_RELOAD_GUARD, '1');
  } catch {
    // Ignore sessionStorage errors
  }
  window.location.reload();
};

if (typeof window !== 'undefined') {
  window.addEventListener('vite:preloadError', () => {
    triggerSingleReload();
  });

  if ('serviceWorker' in navigator) {
    let hadController = Boolean(navigator.serviceWorker.controller);
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (hadController) {
        triggerSingleReload();
      } else {
        hadController = true;
      }
    });
  }
}

registerSW({
  immediate: true,
  onRegisteredSW(_swUrl, registration) {
    if (!registration) return;
    const checkUpdate = () => {
      if (navigator.onLine) {
        void registration.update().catch(() => {});
      }
    };
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') {
        checkUpdate();
      }
    });
  },
});

createRoot(document.getElementById('root')!).render(
  <ErrorBoundary>
    <App />
  </ErrorBoundary>
);
