import React from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './ui/App';
import './ui/styles.css';
import { isApp } from './core/native';

createRoot(document.getElementById('root')!).render(<App />);
if (!isApp() && 'serviceWorker' in navigator && location.protocol === 'https:' && document.querySelector('link[rel=manifest]')) navigator.serviceWorker.register('./sw.js').catch(() => {});
