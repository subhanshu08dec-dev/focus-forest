import { createRoot } from 'react-dom/client';
import { App } from './ui/App';
import './ui/styles.css';
import { applyOutside } from './core/store';
import { ready } from './world/cache';
import { isApp } from './core/native';

applyOutside(); window.__timer = applyOutside; document.addEventListener('visibilitychange', () => { if (!document.hidden) applyOutside(); });
ready.then(() => createRoot(document.getElementById('root')!).render(<App />));
if (!isApp() && 'serviceWorker' in navigator && location.protocol === 'https:' && document.querySelector('link[rel=manifest]')) navigator.serviceWorker.register('./sw.js').catch(() => {});
