import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { createBrowserRouter, RouterProvider } from 'react-router-dom';
import App from './App';
import { AuthProvider } from './contexts/AuthContext';
import { ConnectivityProvider } from './contexts/ConnectivityContext';
import './index.css';

// Data router so pages can block navigation while they have unsaved changes.
const router = createBrowserRouter([
  {
    path: '*',
    element: (
      <ConnectivityProvider>
        <AuthProvider>
          <App />
        </AuthProvider>
      </ConnectivityProvider>
    ),
  }
]);

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <RouterProvider router={router} />
  </StrictMode>
);
