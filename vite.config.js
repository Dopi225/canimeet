/* eslint-env node */
/* global process */
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react-swc'
import path from 'path'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@': path.resolve(process.cwd(), './src'),
    },
  },
  build: {
    outDir: 'build',
    assetsDir: 'assets',
    emptyOutDir: true,
    copyPublicDir: true,
    chunkSizeWarningLimit: 500, // Réduire la limite pour forcer l'optimisation
    minify: 'terser', // Utiliser terser pour une meilleure minification
    terserOptions: {
      compress: {
        drop_console: true, // Supprimer console.log en production
        drop_debugger: true,
        pure_funcs: ['console.log', 'console.info', 'console.debug'], // Supprimer ces fonctions
      },
    },
    rollupOptions: {
      output: {
        // Optimisation des noms de chunks pour le cache
        chunkFileNames: 'assets/[name]-[hash].js',
        entryFileNames: 'assets/[name]-[hash].js',
        assetFileNames: 'assets/[name]-[hash].[ext]',
        manualChunks(id) {
          // Séparer les dépendances principales pour un meilleur cache
          if (id.includes('node_modules')) {
            if (id.includes('react') || id.includes('react-dom')) {
              return 'react-core'
            }
            if (id.includes('react-router')) {
              return 'react-router'
            }
            if (id.includes('@tanstack/react-query')) {
              return 'react-query'
            }
            if (id.includes('react-hot-toast') || id.includes('zustand')) {
              return 'ui-vendor'
            }
            if (id.includes('leaflet') || id.includes('react-leaflet')) {
              return 'map-vendor'
            }
            if (id.includes('date-fns')) {
              return 'date-vendor'
            }
            // Autres dépendances node_modules
            return 'vendor'
          }
          
          // Grouper les pages par domaine fonctionnel pour un chargement optimisé
          // Priorité : pages les plus utilisées chargées en premier
          if (id.includes('/pages/Matching/')) {
            return 'matching-pages' // Page la plus utilisée
          }
          if (id.includes('/pages/Chat/')) {
            return 'chat-pages' // Très utilisée
          }
          if (id.includes('/pages/Pets/')) {
            return 'pet-pages' // Utilisée souvent
          }
          if (id.includes('/pages/Activities/')) {
            return 'activity-pages'
          }
          if (id.includes('/pages/Auth/') || id.includes('/pages/Landing/')) {
            return 'auth-pages' // Moins prioritaire (chargée une fois)
          }
          if (id.includes('/pages/Legal/')) {
            return 'legal-pages' // Rarement utilisée
          }
        }
      }
    },
    // Tree-shaking agressif
    cssCodeSplit: true,
    sourcemap: false, // Désactiver les sourcemaps en production pour réduire la taille
  },
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://localhost:8000',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/api/, '/backend/public'),
      },
    },
  },
  css: {
    preprocessorOptions: {
      scss: {
        additionalData: '@use "@/styles/variables.scss" as *;\n'
      }
    }
  }
})
