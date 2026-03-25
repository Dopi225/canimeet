/**
 * Spots « carte enrichie » : données OSM pour balades / nature (hors couche activités, gérée par l’app).
 */
const envOverpassUrl =
  typeof import.meta !== 'undefined' && import.meta.env?.VITE_OVERPASS_URL
    ? String(import.meta.env.VITE_OVERPASS_URL).trim()
    : ''

/** Env en premier, puis miroirs publics (dédoublonnés, ordre conservé). */
const OVERPASS_ENDPOINTS = dedupeUrls([
  envOverpassUrl,
  'https://overpass-api.de/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
  'https://overpass.openstreetmap.ru/api/interpreter',
])

function dedupeUrls(urls) {
  const seen = new Set()
  const out = []
  for (const u of urls) {
    if (!u || seen.has(u)) continue
    seen.add(u)
    out.push(u)
  }
  return out
}

/** Réponses réussies : garder plus longtemps pour limiter la charge sur les instances publiques. */
const CACHE_TTL_MS = 15 * 60 * 1000

/** Timeout réseau par tentative (ms) — ne pas dépasser ~10s côté client (usage équitable). */
const FETCH_TIMEOUT_PER_ENDPOINT_MS = 8000

const cache = new Map()
/** Une seule requête réseau par clé tant que la promesse est en cours (évite les rafales si plusieurs appels concurrents). */
const inflight = new Map()

/**
 * Après échec sur **tous** les endpoints : pause globale (évite de marteler la communauté).
 * Un seul miroir en 429 puis succès sur le suivant → pas de cooldown.
 */
let overpassCooldownUntil = 0
const COOLDOWN_AFTER_STRESS_MS = 120_000

/** Réponse JSON Overpass : erreur « server too busy » / dispatcher (souvent HTTP 200). */
const isOverpassPayloadBusy = (payload) => {
  const r = payload?.remark
  if (typeof r !== 'string') return false
  return (
    r.includes('runtime error') ||
    r.includes('Dispatcher_Client') ||
    r.includes('too busy') ||
    r.includes('request_read_and_idx::timeout') ||
    r.includes('open64')
  )
}

const isOverpassBusyHttpStatus = (status) => status === 503 || status === 504

const isEndpointBusy = (response, payload) =>
  response.status === 429 || isOverpassBusyHttpStatus(response.status) || isOverpassPayloadBusy(payload)

/**
 * POST Overpass avec corps form-urlencoded (`data=`) + timeout par URL.
 * @returns {Promise<object|null>} JSON parsé ou null si corps vide
 */
async function fetchOverpassJsonWithFallback(query, outerSignal) {
  if (OVERPASS_ENDPOINTS.length === 0) {
    throw Object.assign(new Error('overpass_no_endpoints'), { code: 'OVERPASS_BUSY' })
  }

  const body = new URLSearchParams({ data: query }).toString()
  const headers = {
    'Content-Type': 'application/x-www-form-urlencoded',
    Accept: 'application/json',
  }

  let lastFailure = null

  for (const url of OVERPASS_ENDPOINTS) {
    const ctrl = new AbortController()
    let timer = setTimeout(() => ctrl.abort(), FETCH_TIMEOUT_PER_ENDPOINT_MS)

    const onOuterAbort = () => {
      clearTimeout(timer)
      timer = null
      ctrl.abort()
    }

    try {
      if (outerSignal) {
        if (outerSignal.aborted) {
          clearTimeout(timer)
          timer = null
          throw new DOMException('Aborted', 'AbortError')
        }
        outerSignal.addEventListener('abort', onOuterAbort)
      }

      const response = await fetch(url, {
        method: 'POST',
        headers,
        body,
        signal: ctrl.signal,
      })

      if (timer != null) {
        clearTimeout(timer)
        timer = null
      }
      if (outerSignal) outerSignal.removeEventListener('abort', onOuterAbort)

      const text = await response.text()
      let payload = null
      try {
        payload = text ? JSON.parse(text) : null
      } catch {
        payload = null
      }

      if (isEndpointBusy(response, payload)) {
        lastFailure = new Error('overpass_endpoint_busy')
        continue
      }

      if (!response.ok) {
        lastFailure = new Error(`overpass_http_${response.status}`)
        continue
      }

      return payload
    } catch (e) {
      if (timer != null) {
        clearTimeout(timer)
        timer = null
      }
      if (outerSignal) outerSignal.removeEventListener('abort', onOuterAbort)

      if (outerSignal?.aborted) throw e
      if (e?.name === 'AbortError') {
        lastFailure = e
        continue
      }
      lastFailure = e
      continue
    }
  }

  overpassCooldownUntil = Date.now() + COOLDOWN_AFTER_STRESS_MS
  const err = new Error('overpass_all_endpoints_failed')
  err.code = 'OVERPASS_BUSY'
  err.cause = lastFailure
  throw err
}

export function isOverpassInCooldown() {
  return Date.now() < overpassCooldownUntil
}

/** Zoom minimal pour charger les spots (hors activités). */
export const SPOTS_MIN_ZOOM = 11

/** Chemins : uniquement à partir de ce zoom pour garder la carte lisible. */
export const TRAILS_MIN_ZOOM = 14

/**
 * @typedef {Object} DogSpotLayers
 * @property {boolean} parks       leisure=park
 * @property {boolean} dogParks    leisure=dog_park
 * @property {boolean} nature      bois, forêts, plages (usage balade)
 * @property {boolean} trails      path, footway, track (si zoom suffisant)
 */

const inferCategory = (tags = {}) => {
  if (tags.leisure === 'dog_park') return 'dog_park'
  if (tags.leisure === 'park') return 'park'
  if (tags.natural === 'wood' || tags.landuse === 'forest') return 'nature'
  if (tags.natural === 'beach' || tags.leisure === 'beach_resort') return 'beach'
  if (tags.highway === 'path' || tags.highway === 'footway' || tags.highway === 'track') {
    return 'trail'
  }
  return 'spot'
}

/** Réduit les clés quasi uniques (pans minimes) → plus de hits cache / moins de requêtes Overpass. */
const normalizeBbox = (bbox) => {
  const q = (n) => Math.round(Number(n) * 100) / 100
  let south = q(bbox.south)
  let west = q(bbox.west)
  let north = q(bbox.north)
  let east = q(bbox.east)
  if (south > north) {
    const t = south
    south = north
    north = t
  }
  if (west > east) {
    const t = west
    west = east
    east = t
  }
  return { south, west, north, east }
}

const buildCacheKey = (bbox, zoom, layers) => {
  const b = [bbox.south, bbox.west, bbox.north, bbox.east].map((n) => Number(n).toFixed(2)).join(',')
  const z = Math.floor(zoom)
  const trailsOn = layers.trails && z >= TRAILS_MIN_ZOOM
  const L = `${layers.parks ? 1 : 0}${layers.dogParks ? 1 : 0}${layers.nature ? 1 : 0}${trailsOn ? 1 : 0}`
  return `${b}|z${z}|${L}`
}

const buildQuery = ({ south, west, north, east, zoom, layers }) => {
  const blocks = []
  if (layers.parks) {
    blocks.push(`  nwr["leisure"="park"](${south},${west},${north},${east});`)
  }
  if (layers.dogParks) {
    blocks.push(`  nwr["leisure"="dog_park"](${south},${west},${north},${east});`)
  }
  if (layers.nature) {
    blocks.push(`  nwr["natural"="wood"](${south},${west},${north},${east});`)
    blocks.push(`  nwr["landuse"="forest"](${south},${west},${north},${east});`)
    blocks.push(`  nwr["natural"="beach"](${south},${west},${north},${east});`)
    blocks.push(`  nwr["leisure"="beach_resort"](${south},${west},${north},${east});`)
  }
  if (layers.trails && zoom >= TRAILS_MIN_ZOOM) {
    blocks.push(`  way["highway"="path"](${south},${west},${north},${east});`)
    blocks.push(`  way["highway"="footway"](${south},${west},${north},${east});`)
    blocks.push(`  way["highway"="track"](${south},${west},${north},${east});`)
  }
  if (blocks.length === 0) return null
  // timeout serveur ≤ timeout client par tentative (~8s) pour limiter les requêtes pendantes
  return `[out:json][timeout:15];
(
${blocks.join('\n')}
);
out geom;
`
}

const toGeometryFeature = (element) => {
  if (!Array.isArray(element.geometry) || element.geometry.length < 2) {
    return null
  }
  const coords = element.geometry
    .map((point) => [Number(point.lon), Number(point.lat)])
    .filter(([lon, lat]) => !Number.isNaN(lon) && !Number.isNaN(lat))

  if (coords.length < 2) return null

  const isPolygon =
    coords.length >= 4 &&
    coords[0][0] === coords[coords.length - 1][0] &&
    coords[0][1] === coords[coords.length - 1][1]
  return {
    type: 'Feature',
    geometry: {
      type: isPolygon ? 'Polygon' : 'LineString',
      coordinates: isPolygon ? [coords] : coords,
    },
    properties: {
      id: `${element.type}-${element.id}`,
      category: inferCategory(element.tags || {}),
      name: element.tags?.name || null,
    },
  }
}

const toPoint = (element) => {
  const lat = Number(element?.lat ?? element?.center?.lat)
  const lon = Number(element?.lon ?? element?.center?.lon)
  if (Number.isNaN(lat) || Number.isNaN(lon)) return null
  return {
    id: `${element.type}-${element.id}`,
    latitude: lat,
    longitude: lon,
    category: inferCategory(element.tags || {}),
    name: element.tags?.name || null,
  }
}

const styleForCategory = (category) => {
  if (category === 'trail') {
    return {
      color: '#a16207',
      weight: 2,
      opacity: 0.75,
      fillOpacity: 0,
    }
  }
  if (category === 'beach') {
    return {
      color: '#0284c7',
      weight: 2,
      fillColor: '#bae6fd',
      fillOpacity: 0.14,
    }
  }
  if (category === 'dog_park') {
    return {
      color: '#15803d',
      weight: 2,
      fillColor: '#86efac',
      fillOpacity: 0.2,
    }
  }
  if (category === 'nature') {
    return {
      color: '#166534',
      weight: 2,
      fillColor: '#bbf7d0',
      fillOpacity: 0.11,
    }
  }
  if (category === 'park') {
    return {
      color: '#22c55e',
      weight: 2,
      fillColor: '#86efac',
      fillOpacity: 0.13,
    }
  }
  return {
    color: '#16a34a',
    weight: 2,
    fillColor: '#bbf7d0',
    fillOpacity: 0.1,
  }
}

/**
 * @param {{ south: number, west: number, north: number, east: number }} bbox
 * @param {AbortSignal} [signal]
 * @param {{ zoom: number, layers: DogSpotLayers }} options
 */
export async function fetchDogSpotsByBbox(bbox, signal, options = {}) {
  const zoom = Number(options.zoom ?? 11)
  const layers = options.layers || {}
  const anyLayer = layers.parks || layers.dogParks || layers.nature || layers.trails
  if (!bbox || !anyLayer) {
    return { zoneGeoJson: null, points: [] }
  }

  bbox = normalizeBbox(bbox)

  const key = buildCacheKey(bbox, zoom, layers)
  const now = Date.now()

  if (now < overpassCooldownUntil) {
    const cached = cache.get(key)
    if (cached) return cached.value
    const err = new Error('overpass_rate_limited')
    err.code = 'OVERPASS_COOLDOWN'
    throw err
  }

  const cached = cache.get(key)
  if (cached && now - cached.ts < CACHE_TTL_MS) {
    return cached.value
  }

  const query = buildQuery({
    south: bbox.south,
    west: bbox.west,
    north: bbox.north,
    east: bbox.east,
    zoom,
    layers,
  })
  if (!query) {
    return { zoneGeoJson: null, points: [] }
  }

  let promise = inflight.get(key)
  if (!promise) {
    promise = (async () => {
      try {
        const payload = await fetchOverpassJsonWithFallback(query, signal)
        const elements = Array.isArray(payload?.elements) ? payload.elements : []

        const zoneFeatures = elements
          .map((element) => toGeometryFeature(element))
          .filter(Boolean)

        const points = elements
          .map((element) => toPoint(element))
          .filter(Boolean)

        const value = {
          zoneGeoJson: {
            type: 'FeatureCollection',
            features: zoneFeatures,
          },
          points,
          styleForCategory,
        }
        cache.set(key, { ts: Date.now(), value })
        return value
      } finally {
        inflight.delete(key)
      }
    })()
    inflight.set(key, promise)
  }

  return promise
}

export { inferCategory }
