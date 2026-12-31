import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import '@fontsource/vazirmatn/400.css';
import '@fontsource/vazirmatn/500.css';
import '@fontsource/vazirmatn/700.css';
import './index.css';
import App from './App';
import { registerSW } from 'virtual:pwa-register';

const updateSW = registerSW({
  onNeedRefresh() {
    window.dispatchEvent(new CustomEvent('f2:sw-update'));
  },
  onOfflineReady() {
    window.dispatchEvent(new CustomEvent('f2:sw-offline-ready'));
  }
});

declare global {
  interface Window {
    __f2UpdateSW?: (reload?: boolean) => Promise<void>;
  }
}
window.__f2UpdateSW = updateSW;

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <BrowserRouter basename="/f2">
      <App />
    </BrowserRouter>
  </React.StrictMode>
);
