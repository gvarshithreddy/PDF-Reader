import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import './index.css';
import 'pdfjs-dist/web/pdf_viewer.css';

import * as pdfjsLib from 'pdfjs-dist';
// Use Vite's ?url suffix to correctly extract the local worker file
import workerSrc from 'pdfjs-dist/build/pdf.worker.mjs?url';

pdfjsLib.GlobalWorkerOptions.workerSrc = workerSrc;

ReactDOM.createRoot(document.getElementById('root') as HTMLElement).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);