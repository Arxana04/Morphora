import { setAssetBaseUrl } from '@character-studio/shared-types';
import React from 'react';
import ReactDOM from 'react-dom/client';
import { App } from './App';
import { startAgentClient } from './agent/agentClient';
import { inMacApp } from './desktop/app';
import { propManager } from './runtime/props';
import { useCreatorStore } from './store/useCreatorStore';
import './index.css';

setAssetBaseUrl(import.meta.env.BASE_URL);

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);

propManager.subscribe((props) => useCreatorStore.getState().setProps(props));
void startAgentClient();
if (inMacApp()) void import('./desktop/desktop').then((desktop) => desktop.startDesktop());
