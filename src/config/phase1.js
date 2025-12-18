/**
 * Feature flag FRONT (interne)
 *
 * IMPORTANT (UX):
 * - Ne jamais exposer dans l’UI des termes d’orchestration interne.
 * - Ce flag sert uniquement à activer/désactiver une orchestration UX douce.
 *
 * Activation:
 * - Définir VITE_PHASE_1=true dans l'env Vite.
 * - Par défaut: false (sécurité).
 */

export const PHASE_1 = String(import.meta.env.VITE_PHASE_1 ?? 'false').toLowerCase() === 'true'

export const PHASE_1_CONFIG = {
  enabled: PHASE_1,
  // Label UI neutre
  label: 'À proximité',
}


