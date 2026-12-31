import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import { AccountWorkspace } from './components/settings/AccountWorkspace';
import './index.css';

// Keep existing local persisted data. Never silently delete user storage at startup.

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <AccountWorkspace><App /></AccountWorkspace>
  </React.StrictMode>,
);
