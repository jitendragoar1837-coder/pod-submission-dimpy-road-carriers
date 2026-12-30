import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import { AuthProvider } from './context/AuthContext.tsx';
import { DriverPodUploadPage } from './components/driver/DriverPodUploadPage.tsx';
import { extractDriverTokenFromLocation } from './services/driverPodService.ts';
import './index.css';

const driverPodToken = extractDriverTokenFromLocation();

createRoot(document.getElementById('root')!).render(
  driverPodToken ? (
    <DriverPodUploadPage token={driverPodToken} />
  ) : (
    <AuthProvider>
      <App />
    </AuthProvider>
  )
);
