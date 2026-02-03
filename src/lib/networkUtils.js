/**
 * Détection réseau lent / data saver pour adapter l'UX (prefetch, refetch, etc.)
 */
export function isSlowOrSaveData() {
  if (typeof navigator === 'undefined') return false
  const conn = navigator.connection || navigator.mozConnection || navigator.webkitConnection
  if (!conn) return false
  const saveData = conn.saveData === true
  const effectiveType = (conn.effectiveType || '').toLowerCase()
  const slow = effectiveType.includes('2g') || effectiveType === 'slow-2g'
  return saveData || slow
}

export function isSaveData() {
  if (typeof navigator === 'undefined') return false
  const conn = navigator.connection || navigator.mozConnection || navigator.webkitConnection
  return conn?.saveData === true
}
