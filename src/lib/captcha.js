/**
 * Service de gestion du captcha invisible
 * AUDIT: timeouts pour ne jamais bloquer une requête (ex. création d'activité).
 */

import { getApiPathPrefix, isDev } from '@/config/env.js';

let captchaChallenge = null;
let captchaExpiresAt = null;

/** Timeout des appels captcha pour ne jamais bloquer les requêtes (dev ou prod) */
const CAPTCHA_FETCH_TIMEOUT_MS = 5000;

function fetchWithTimeout(url, options = {}, timeoutMs = CAPTCHA_FETCH_TIMEOUT_MS) {
  const controller = new AbortController();
  const id = setTimeout(() => controller.abort(), timeoutMs);
  return fetch(url, { ...options, signal: controller.signal })
    .finally(() => clearTimeout(id));
}

/**
 * Génère un challenge captcha (avec timeout pour ne pas bloquer)
 */
export async function generateCaptchaChallenge() {
  try {
    const prefix = getApiPathPrefix();
    const response = await fetchWithTimeout(`${prefix}/captcha/challenge`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
    });
    if (response.ok) {
      const data = await response.json();
      const challenge = data.challenge ?? data.data?.challenge;
      if (challenge) {
        captchaChallenge = challenge;
        captchaExpiresAt = Date.now() + (5 * 60 * 1000);
        return captchaChallenge;
      }
    }
  } catch (error) {
    if (error?.name !== 'AbortError') {
      import('./logger.js').then(({ default: logger }) => {
        logger.error('Erreur génération captcha:', error);
      });
    }
  }
  return null;
}

/**
 * Récupère le challenge actuel ou en génère un nouveau (ne bloque pas indéfiniment)
 */
export async function getCaptchaChallenge() {
  if (captchaChallenge && captchaExpiresAt && Date.now() < captchaExpiresAt) {
    return captchaChallenge;
  }
  return await generateCaptchaChallenge();
}

// Cache court pour requiresCaptcha : évite 2x GET /api/captcha/check quand plusieurs requêtes partent en parallèle
let _requiresCaptchaCache = { action: null, result: null, ts: 0 };
const REQUIRES_CAPTCHA_CACHE_MS = 5000;

/**
 * Vérifie si un captcha est requis pour une action.
 * En dev, pas de captcha pour "activities" pour éviter que des requêtes en attente fassent échouer la création.
 * Timeout pour ne jamais bloquer.
 */
export async function requiresCaptcha(action) {
  if (isDev && action === 'activities') {
    return false;
  }
  const now = Date.now();
  if (_requiresCaptchaCache.action === action && now - _requiresCaptchaCache.ts < REQUIRES_CAPTCHA_CACHE_MS) {
    return _requiresCaptchaCache.result;
  }
  try {
    const prefix = getApiPathPrefix();
    const response = await fetchWithTimeout(`${prefix}/captcha/check?action=${action}`, {
      method: 'GET',
      credentials: 'include',
    });
    if (response.ok) {
      const data = await response.json();
      const result = data.requires_captcha ?? data.data?.requires_captcha ?? false;
      _requiresCaptchaCache = { action, result, ts: Date.now() };
      return result;
    }
  } catch (error) {
    if (error?.name !== 'AbortError') {
      import('./logger.js').then(({ default: logger }) => {
        logger.error('Erreur vérification captcha:', error);
      });
    }
  }
  return false;
}

/**
 * Réinitialise le challenge
 */
export function resetCaptcha() {
  captchaChallenge = null;
  captchaExpiresAt = null;
}

