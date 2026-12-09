import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import { applyTheme, getInitialTheme, showTheme } from './theme/theme';
import { isAuthenticated } from './services/authService';
import './index.css';
import './theme/palette.css';
import './theme.css';
import './styles/layout.css';
import './styles/tables.css';
import { applySidebarCollapsed, getInitialSidebarCollapsed } from './theme/sidebar';

// Apply the theme before the first render so the page never flashes: the saved theme when signed
// in, light on the Sign In page (the saved choice is kept for the next sign-in).
if (isAuthenticated()) applyTheme(getInitialTheme());
else showTheme('light');
applySidebarCollapsed(getInitialSidebarCollapsed());

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
