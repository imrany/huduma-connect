import {createRoot} from 'react-dom/client';
import {registerSW} from 'virtual:pwa-register';
import App from './App.tsx';
import './index.css';

registerSW({
  immediate: true,
  onNeedReload() {
    if (!import.meta.env.DEV) {
      window.location.reload();
    }
  },
  onRegisterError() {
    if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
      void navigator.serviceWorker.register('/sw.js', {scope: '/'}).catch(() => {});
    }
  },
});

createRoot(document.getElementById('root')!).render(<App />);
