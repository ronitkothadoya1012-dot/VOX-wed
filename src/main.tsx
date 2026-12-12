import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import './index.css';

// Register PWA service worker for offline shell caching and Android Chrome installability
try {
  registerSW({ immediate: true });
} catch {
  // Non-fatal in environments without service worker support
}

createRoot(document.getElementById('root')!).render(<App />);
