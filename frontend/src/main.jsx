import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.jsx'
import ErrorBoundary from './ErrorBoundary.jsx'
import axios from 'axios'

// --- Disable Right Click / Long Press Menu ---
document.addEventListener('contextmenu', event => event.preventDefault());

// Configure axios to handle network errors gracefully
axios.defaults.timeout = 10000; // 10 second timeout

// Add response interceptor to handle network errors silently
axios.interceptors.response.use(
  (response) => response,
  (error) => {
    // Silently handle network errors - don't let them crash the app
    if (error.code === 'ECONNABORTED' || error.code === 'ERR_NETWORK' || error.message === 'Network Error') {
      // Network error - return rejected promise but don't throw
      return Promise.reject(error);
    }
    return Promise.reject(error);
  }
);

// Global error handler - only log, don't interfere
window.addEventListener('error', (event) => {
  console.error('Global error:', event.error);
  // Don't prevent default - let React handle errors normally
});

window.addEventListener('unhandledrejection', (event) => {
  console.error('Unhandled promise rejection:', event.reason);
  // Don't prevent - let it be handled normally
});

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <ErrorBoundary>
    <App />
    </ErrorBoundary>
  </StrictMode>,
)
