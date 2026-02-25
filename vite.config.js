/* eslint-env node */
/* global process */
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react-swc'
import path from 'path'

// Plugin : en prod, injecte un preload pour la feuille CSS principale (meilleur LCP)
function preloadCssPlugin() {
  return {
    name: 'preload-css',
    transformIndexHtml: {
      order: 'post',
      handler(html) {
        const match = html.match(/<link\s+rel="stylesheet"\s+href="([^"]+\.css)"[^>]*>/)
        if (match) {
          const href = match[1]
          const preload = `    <link rel="preload" href="${href}" as="style">\n    `
          return html.replace(match[0], preload + match[0])
        }
        return html
      },
    },
  }
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), preloadCssPlugin()],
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
    chunkSizeWarningLimit: 300, // AUDIT 2025 : Réduire à 300KB pour forcer l'optimisation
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
          // AUDIT 2025 : Optimisation code splitting
          // Séparer les dépendances principales pour un meilleur cache
          if (id.includes('node_modules')) {
            if (id.includes('react') || id.includes('react-dom')) {
              return 'react-vendor' // ~150KB - Précharger
            }
            if (id.includes('react-router')) {
              return 'router-vendor' // ~50KB
            }
            if (id.includes('@tanstack/react-query')) {
              return 'query-vendor' // ~80KB
            }
            if (id.includes('react-hot-toast') || id.includes('zustand')) {
              return 'ui-vendor' // ~30KB
            }
            if (id.includes('leaflet') || id.includes('react-leaflet')) {
              return 'map-vendor' // ~200KB - Charger en lazy
            }
            if (id.includes('date-fns')) {
              return 'date-vendor' // ~50KB
            }
            // Autres dépendances node_modules
            return 'vendor'
          }
          
          // Grouper les pages par priorité d'usage - AUDIT 2025
          // Pages critiques : précharger
          if (id.includes('/pages/Matching/')) {
            return 'matching-critical' // Page la plus utilisée - Précharger
          }
          if (id.includes('/pages/Chat/')) {
            return 'chat-critical' // Très utilisée - Précharger
          }
          // Pages haute priorité
          if (id.includes('/pages/Matches/')) {
            return 'matches-high'
          }
          if (id.includes('/pages/Pets/')) {
            return 'pet-pages' // Utilisée souvent
          }
          if (id.includes('/pages/Activities/')) {
            return 'activity-pages'
          }
          // Pages moins utilisées : lazy loading
          if (id.includes('/pages/Auth/') || id.includes('/pages/Landing/')) {
            return 'auth-pages' // Moins prioritaire (chargée une fois)
          }
          if (id.includes('/pages/Legal/')) {
            return 'legal-lazy' // Rarement utilisée - Lazy load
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
      // En dev : toutes les requêtes /api/* partent vers le backend (8000).
      // rewrite : enlever le préfixe /api pour que le backend reçoive /csrf/token, /auth/login, etc.
      // Lancer le backend avec : npm run dev:api (depuis la racine du projet)
      '/api': {
        target: 'http://localhost:8000',
        changeOrigin: true,
        rewrite: (path) => {
          const withoutApi = path.replace(/^\/api\/?/, '/') || '/';
          return withoutApi;
        },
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
