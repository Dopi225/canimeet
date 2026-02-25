const WARN_THRESHOLD = 45

const GENERIC_PROFANITY = ['putain', 'merde', 'bordel', 'con', 'conne', 'chiant', 'relou']
const SEVERE_INSULTS = ['connard', 'connasse', 'encule', 'enculee', 'salope', 'salaud', 'fdp', 'fils de pute', 'batard']

function normalizeText(text) {
  if (!text) return ''
  let normalized = String(text).toLowerCase()
  normalized = normalized.normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  normalized = normalized.replace(/\s+/g, ' ').trim()
  return normalized
}

function hasWord(text, word) {
  const escaped = word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  return new RegExp(`(^|[^\\p{L}])${escaped}([^\\p{L}]|$)`, 'u').test(text)
}

export function classifyMessage(text, context = {}) {
  const normalized = normalizeText(text)
  if (!normalized) {
    return { decision: 'allow', score: 0, reasons: [] }
  }

  let score = 0
  const reasons = []

  const genericCount = GENERIC_PROFANITY.reduce((count, word) => count + (hasWord(normalized, word) ? 1 : 0), 0)
  if (genericCount > 0) {
    score += Math.min(24, genericCount * 8)
    reasons.push('generic_profanity')
  }

  const severeCount = SEVERE_INSULTS.reduce((count, word) => count + (hasWord(normalized, word) ? 1 : 0), 0)
  if (severeCount > 0) {
    score += Math.min(55, severeCount * 24)
    reasons.push('severe_insult')
  }

  if (/\b(tu|toi|vous|ta|ton|tes|sale)\b/u.test(normalized) && severeCount > 0) {
    score += 30
    reasons.push('targeted_harassment')
  }

  if (/\b(je vais te tuer|je vais te buter|tu vas mourir|on va te retrouver)\b/u.test(normalized)) {
    return {
      decision: 'warn', // côté client: warn only; le serveur décidera le block final.
      score: 95,
      reasons: ['possible_threat'],
    }
  }

  const linkCount = (normalized.match(/https?:\/\/[^\s]+/g) || []).length
  if (linkCount >= 2) {
    score += 40
    reasons.push('spam_links')
  } else if (linkCount === 1) {
    score += 10
    reasons.push('single_link')
  }

  if (context?.channel === 'dm') {
    score = Math.max(0, score - 5)
  }

  return {
    decision: score >= WARN_THRESHOLD ? 'warn' : 'allow',
    score: Math.min(100, score),
    reasons,
  }
}

export default classifyMessage
