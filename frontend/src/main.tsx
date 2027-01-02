import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { TextScaleProvider } from './context/TextScaleContext';
import { registerServiceWorker } from './utils/notifications';
import './index.css';

// Daftarkan Service Worker jika browser mendukung (tidak memicu popup izin)
registerServiceWorker().catch((error) => {
  console.error('Service Worker gagal didaftarkan:', error.message);
});

createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <TextScaleProvider>
      <App />
    </TextScaleProvider>
  </React.StrictMode>
);
