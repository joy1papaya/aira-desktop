import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import FloatingBubble from './components/FloatingBubble';
import './styles.css';
import './dashboard.css';

const container = document.getElementById('root');
const isFloating = new URLSearchParams(window.location.search).has('floating');
if (isFloating) document.documentElement.classList.add('floating-mode');

if (container) {
  createRoot(container).render(
    <React.StrictMode>{isFloating ? <FloatingBubble /> : <App />}</React.StrictMode>,
  );
}
