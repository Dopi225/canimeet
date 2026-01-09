/**
 * Précharge en arrière-plan (idle) les routes les plus consultées.
 * Objectif: rendre la navigation "instantanée" après le 1er écran, sans bloquer le rendu initial.
 */
export function prefetchCriticalRoutes(options = {}) {
  if (typeof window === 'undefined') return

  const pathname = options.pathname || window.location.pathname
  const isAuthenticated = options.isAuthenticated

  // Exécute une liste d'imports en "best effort" (sans jamais casser l'app)
  const runImports = (imports) => {
    for (const fn of imports) fn()
  }

  // PHASE 1 (critique) : Home + features critiques (animal/matching/likes/matches/activités)
  const phase1 = []

  // Page principale (ton "hub")
  phase1.push(() => import('../pages/Home/Home.jsx').catch(() => {}))

  // Si on est sur / (landing) et pas auth → précharger landing pour rester fluide
  if (pathname === '/' && isAuthenticated === false) {
    phase1.push(() => import('../pages/Landing/Landing.jsx').catch(() => {}))
  }

  // Critiques: matching/likes/matches/activités/animaux
  phase1.push(() => import('../pages/Matching/Matching.jsx').catch(() => {}))
  phase1.push(() => import('../pages/Likes/Likes.jsx').catch(() => {}))
  phase1.push(() => import('../pages/Matches/Matches.jsx').catch(() => {}))
  phase1.push(() => import('../pages/Activities/Activities.jsx').catch(() => {}))
  phase1.push(() => import('../pages/Pets/Pets.jsx').catch(() => {}))

  // PHASE 2 (détails + actions) : participation/édition/détails (toujours critiques mais moins fréquents que les listes)
  const phase2 = []
  phase2.push(() => import('../pages/Chat/Chat.jsx').catch(() => {}))
  phase2.push(() => import('../pages/Chat/ChatConversation.jsx').catch(() => {}))

  phase2.push(() => import('../pages/Activities/ActivityDetail.jsx').catch(() => {}))
  phase2.push(() => import('../pages/Activities/ActivityForm.jsx').catch(() => {}))

  phase2.push(() => import('../pages/Pets/PetDetail.jsx').catch(() => {}))
  phase2.push(() => import('../pages/Pets/PetForm.jsx').catch(() => {}))
  phase2.push(() => import('../pages/Pets/PetPreferences.jsx').catch(() => {}))
  phase2.push(() => import('../pages/Pets/PetHeatPeriod.jsx').catch(() => {}))

  // Profil reste utile mais moins critique que le cœur "matching/animaux"
  phase2.push(() => import('../pages/Profile/Profile.jsx').catch(() => {}))

  const run = () => {
    runImports(phase1)
    // 🔥 OPTIMISATION : Laisser plus de temps avant la phase 2 pour ne pas surcharger le réseau
    setTimeout(() => runImports(phase2), 3000) // Augmenté à 3s
  }

  // 🔥 OPTIMISATION PERFORMANCE : Délayer encore plus le prefetch pour ne pas bloquer le chargement initial
  // Attendre que l'app soit complètement chargée avant de prefetch
  if ('requestIdleCallback' in window) {
    window.requestIdleCallback(() => run(), { timeout: 5000 }) // Augmenté à 5s max
  } else {
    setTimeout(run, 3000) // Augmenté à 3s pour laisser l'app se charger d'abord
  }
}


