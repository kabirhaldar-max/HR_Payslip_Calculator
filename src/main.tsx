import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import './styles/master.css';
import './styles/components.css';
import './styles/responsive.css';

// Prevent mouse wheel scrolling from accidentally changing <input type="number"> values
document.addEventListener(
  'wheel',
  () => {
    const active = document.activeElement;
    if (active instanceof HTMLInputElement && active.type === 'number') {
      active.blur();
    }
  },
  { passive: true }
);

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);

