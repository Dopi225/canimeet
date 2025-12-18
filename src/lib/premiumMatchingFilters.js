/**
 * Filtres Premium — stockage local et application côté front
 *
 * Objectif:
 * - Rendre les filtres avancés réellement actifs même sans endpoint backend dédié.
 *
 * Contraintes:
 * - Additif / non destructif
 * - Best-effort (si localStorage indisponible, on dégrade silencieusement)
 * - Isolation par animal actif (activePetId)
 */

const keyFor = (activePetId) => `premium_matching_filters_${activePetId || 'global'}`

export function getPremiumMatchingFilters(activePetId) {
  try {
    const raw = localStorage.getItem(keyFor(activePetId))
    if (!raw) return null
    const parsed = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object') return null
    return parsed
  } catch {
    return null
  }
}

export function setPremiumMatchingFilters(activePetId, filters) {
  try {
    localStorage.setItem(keyFor(activePetId), JSON.stringify(filters || null))
    return true
  } catch {
    return false
  }
}

export function clearPremiumMatchingFilters(activePetId) {
  try {
    localStorage.removeItem(keyFor(activePetId))
    return true
  } catch {
    return false
  }
}

export function hasActivePremiumFilters(filters) {
  if (!filters || typeof filters !== 'object') return false

  const {
    ageMin,
    ageMax,
    breed,
    sterilized,
    vaccinated,
    dominant,
    size,
    // energy / sociability existent dans l’UI mais ne sont appliqués que si data dispo
    energy,
    sociability,
  } = filters

  return Boolean(
    (String(ageMin || '').trim() !== '') ||
    (String(ageMax || '').trim() !== '') ||
    (String(breed || '').trim() !== '') ||
    Boolean(sterilized) ||
    Boolean(vaccinated) ||
    Boolean(dominant) ||
    (String(size || '').trim() !== '') ||
    (String(energy || '').trim() !== '') ||
    (String(sociability || '').trim() !== '')
  )
}

export function normalizePremiumFilters(filters) {
  const safe = filters && typeof filters === 'object' ? filters : {}

  return {
    ageMin: safe.ageMin ?? '',
    ageMax: safe.ageMax ?? '',
    breed: safe.breed ?? '',
    sterilized: Boolean(safe.sterilized),
    vaccinated: Boolean(safe.vaccinated),
    dominant: Boolean(safe.dominant),
    size: safe.size ?? '',
    energy: safe.energy ?? '',
    sociability: safe.sociability ?? '',
  }
}


