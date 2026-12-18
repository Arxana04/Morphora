import { setAssetBaseUrl } from '@character-studio/shared-types';
import React from 'react';
import ReactDOM from 'react-dom/client';
import { App } from './App';
import './index.css';

setAssetBaseUrl(import.meta.env.BASE_URL);

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
