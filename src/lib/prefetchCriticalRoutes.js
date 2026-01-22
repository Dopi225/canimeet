/**
 * 🔥 VISION PRODUIT : Précharge les routes et données critiques
 * Objectif: rendre la navigation "instantanée" après le 1er écran, sans bloquer le rendu initial.
 * Priorité : Carte > Animaux > Matches > Chat > Activités
 */
export function prefetchCriticalRoutes(options = {}) {
  if (typeof window === 'undefined') return

  const pathname = options.pathname || window.location.pathname
  const isAuthenticated = options.isAuthenticated

  // Exécute une liste d'imports en "best effort" (sans jamais casser l'app)
  const runImports = (imports) => {
    for (const fn of imports) fn()
  }

  // 🔥 PRÉCHARGEMENT LEAFLET : Précharger Leaflet pour éviter bugs et redemandes API
  // Leaflet est lourd (~200KB) mais critique pour la carte, on le précharge en priorité
  const prefetchLeaflet = () => {
    // Précharger le module Leaflet complet (une seule fois)
    const leafletPromise = import('leaflet').catch(() => {})
    
    // Précharger react-leaflet (une seule fois)
    const reactLeafletPromise = import('react-leaflet').catch(() => {})
    
    // Précharger le CSS Leaflet (si pas déjà chargé)
    // Le CSS est chargé dynamiquement dans LiveMap.jsx, mais on peut le précharger
    // Note: Le CSS sera chargé automatiquement quand LiveMap sera importé
    // On précharge juste les modules JS ici
    
    // Précharger tous les composants en parallèle
    Promise.all([
      leafletPromise,
      reactLeafletPromise,
    ]).then(([, reactLeaflet]) => {
      // Une fois chargés, précharger les composants spécifiques
      if (reactLeaflet) {
        // Les composants sont déjà chargés avec react-leaflet
        // On force juste le chargement en accédant aux exports
        reactLeaflet.MapContainer
        reactLeaflet.TileLayer
        reactLeaflet.Circle
        reactLeaflet.Marker
        reactLeaflet.Popup
      }
    }).catch(() => {}) // Ignorer les erreurs (non-bloquant)
  }

  // 🔥 VISION PRODUIT : Phase 1 - Pages critiques pour réactivité maximale
  // Priorité : Carte > Animaux > Matches > Chat > Activités
  const phase1 = []

  // 🗺️ CARTE VIVANTE : Page principale (priorité absolue)
  // Note: Leaflet est préchargé dans run() avant phase1
  phase1.push(() => import('../pages/LiveMap/LiveMap.jsx').catch(() => {}))
  // Composants critiques de la carte (chargés avec LiveMap)
  phase1.push(() => import('../components/LazyMap/LazyMap.jsx').catch(() => {}))
  
  // 🐾 ANIMAUX : Critique (gestion des profils)
  phase1.push(() => import('../pages/Pets/Pets.jsx').catch(() => {}))
  
  // 💝 MATCHES : Critique (résultats des rencontres)
  phase1.push(() => import('../pages/Matches/Matches.jsx').catch(() => {}))
  
  // 💬 CHAT : Critique (messagerie - déplacé en phase 1)
  phase1.push(() => import('../pages/Chat/Chat.jsx').catch(() => {}))
  phase1.push(() => import('../pages/Chat/ChatConversation.jsx').catch(() => {}))
  
  // 🎉 ACTIVITÉS : Important (post-rencontre)
  phase1.push(() => import('../pages/Activities/Activities.jsx').catch(() => {}))
  
  // 🚶 START WALK : Shortcut PWA (démarrage rapide de balade)
  phase1.push(() => import('../pages/StartWalk/StartWalk.jsx').catch(() => {}))
  
  // 🏁 FIN DE BALADE : Route critique (historique et feedback)
  phase1.push(() => import('../pages/WalkHistory/WalkHistory.jsx').catch(() => {}))
  
  // 🏠 HOME : Conservée pour compatibilité (redirige vers live-map)
  phase1.push(() => import('../pages/Home/Home.jsx').catch(() => {}))
  
  // 🔥 COMPOSANTS FIN DE BALADE : Précharger les composants critiques
  phase1.push(() => import('../components/WalkQuickActions/WalkQuickActions.jsx').catch(() => {}))
  phase1.push(() => import('../components/WalkFeedbackModal/WalkFeedbackModal.jsx').catch(() => {}))

  // Si on est sur / (landing) et pas auth → précharger landing pour rester fluide
  if (pathname === '/' && isAuthenticated === false) {
    phase1.push(() => import('../pages/Landing/Landing.jsx').catch(() => {}))
  }

  // 🔥 VISION PRODUIT : Phase 2 - Détails et actions (préchargés après phase 1)
  const phase2 = []
  
  // Détails animaux (très utilisé)
  phase2.push(() => import('../pages/Pets/PetDetail.jsx').catch(() => {}))
  phase2.push(() => import('../pages/Pets/PetForm.jsx').catch(() => {}))
  phase2.push(() => import('../pages/Pets/PetPreferences.jsx').catch(() => {}))
  phase2.push(() => import('../pages/Pets/PetHeatPeriod.jsx').catch(() => {}))

  // Détails activités
  phase2.push(() => import('../pages/Activities/ActivityDetail.jsx').catch(() => {}))
  phase2.push(() => import('../pages/Activities/ActivityForm.jsx').catch(() => {}))

  // Profil utilisateur
  phase2.push(() => import('../pages/Profile/Profile.jsx').catch(() => {}))
  
  // Paramètres et localisation
  phase2.push(() => import('../pages/Settings/Settings.jsx').catch(() => {}))
  phase2.push(() => import('../pages/Location/Location.jsx').catch(() => {}))

  // 🔥 PWA ULTRA-RAPIDE : Prefetch plus agressif en PWA (meilleure connexion)
  const isPWA = window.matchMedia('(display-mode: standalone)').matches || 
                (window.navigator.standalone === true) ||
                document.referrer.includes('android-app://');
  
  const run = () => {
    // 🔥 PRÉCHARGEMENT LEAFLET : Précharger Leaflet EN PREMIER (avant tout)
    // Cela évite les bugs de chargement et les redemandes à l'API
    // Leaflet doit être chargé avant LiveMap pour éviter les erreurs
    if (isAuthenticated) {
      prefetchLeaflet()
    }
    
    // Phase 1 : Routes critiques (immédiat)
    // Ces routes chargeront automatiquement leurs données via React Query
    runImports(phase1)
    
    // Phase 2 : Détails et actions (après un délai)
    // PWA : prefetch phase 2 plus tôt (1s), navigateur : plus tard (3s)
    setTimeout(() => runImports(phase2), isPWA ? 1000 : 3000)
  }

  // 🔥 PWA : Prefetch immédiatement après chargement (meilleure performance)
  // Navigateur : Attendre idle pour ne pas bloquer
  if (isPWA) {
    // En PWA, prefetch dès que possible (après 500ms)
    setTimeout(run, 500)
  } else if ('requestIdleCallback' in window) {
    window.requestIdleCallback(() => run(), { timeout: 5000 })
  } else {
    setTimeout(run, 3000)
  }
}


