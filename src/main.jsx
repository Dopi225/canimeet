import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { BrowserRouter } from 'react-router-dom'
import { Toaster } from 'react-hot-toast'
import { initCsrf } from './lib/csrf.js'
import { setupOfflineSync } from './lib/offlineQueue.js'
import 'leaflet/dist/leaflet.css'
import './styles/leaflet-overrides.scss'
import './index.css'
import App from './App.jsx'

// Initialiser le CSRF au démarrage
initCsrf()

// Initialiser la synchronisation offline
setupOfflineSync()

// Enregistrer le Service Worker pour la PWA
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js')
      .then((registration) => {
        console.log('[SW] Service Worker enregistré:', registration.scope)
      })
      .catch((error) => {
        console.log('[SW] Erreur lors de l\'enregistrement:', error)
      })
  })
}

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      refetchOnWindowFocus: false,
      refetchOnMount: 'always', // Toujours refetch si les données sont invalidées (pour temps réel)
      refetchOnReconnect: true,
      retry: 1,
      staleTime: 0, // Les données sont immédiatement considérées comme périmées (pour temps réel)
      gcTime: 5 * 60 * 1000, // Cache conservé 5 minutes (réduit pour temps réel)
      // Préchargement intelligent : préfetch les données probables
      refetchInterval: false, // Pas de polling automatique (on utilise SSE)
    },
    mutations: {
      retry: 0,
      // Optimisation : invalider seulement les queries nécessaires
      onSettled: () => {
        // Les invalidations spécifiques sont gérées dans chaque mutation
      },
    },
  },
})

// Vérifier que l'élément root existe
const rootElement = document.getElementById('root')
if (!rootElement) {
  throw new Error('Root element not found')
}

try {
  const root = createRoot(rootElement)
  root.render(
    <StrictMode>
      <QueryClientProvider client={queryClient}>
        <BrowserRouter>
          <App />
          <Toaster position="top-right" />
        </BrowserRouter>
      </QueryClientProvider>
    </StrictMode>,
  )
} catch (error) {
  console.error('Erreur lors du rendu de l\'application:', error)
  rootElement.innerHTML = `
    <div style="padding: 20px; font-family: sans-serif;">
      <h1>Erreur de chargement</h1>
      <p>Une erreur s'est produite lors du chargement de l'application.</p>
      <pre>${error.message}</pre>
      <pre>${error.stack}</pre>
    </div>
  `
}
