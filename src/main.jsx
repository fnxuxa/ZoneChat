import React from 'react'
import ReactDOM from 'react-dom/client'
import { Toaster } from 'sonner'
import App from './App.jsx'
import OutageBanner from './components/OutageBanner.jsx'
import './index.css'

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <App />
    <OutageBanner />
    <Toaster
      position="top-center"
      richColors={false}
      toastOptions={{
        style: {
          background: '#1a1a26',
          border: '1px solid #2a2a3d',
          color: '#e8e8f0',
          fontFamily: '"DM Sans", sans-serif',
          borderRadius: '14px',
          fontSize: '13px',
          padding: '12px 16px',
          boxShadow: '0 8px 32px rgba(0,0,0,0.5)',
        },
        descriptionStyle: {
          color: '#7a7a9a',
          fontSize: '12px',
        },
        actionButtonStyle: {
          background: '#ff6b6b',
          color: '#fff',
          fontFamily: '"DM Sans", sans-serif',
          fontSize: '12px',
          fontWeight: '500',
          borderRadius: '8px',
          padding: '4px 12px',
          border: 'none',
        },
        cancelButtonStyle: {
          background: 'transparent',
          color: '#7a7a9a',
          fontFamily: '"DM Sans", sans-serif',
          fontSize: '12px',
          border: '1px solid #2a2a3d',
          borderRadius: '8px',
          padding: '4px 12px',
        },
      }}
    />
  </React.StrictMode>,
)

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(error => {
      console.warn('ZoneChat service worker registration failed', error)
    })
  })
}
