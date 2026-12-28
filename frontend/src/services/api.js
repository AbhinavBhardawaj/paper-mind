import axios from 'axios'
import { clearAuthSession, readAuthSession } from '../auth/session'

const apiClient = axios.create({
  baseURL: import.meta.env.VITE_API_URL || 'http://localhost:8000',
  timeout: 240000, // rate limits at arXiv and Semantic Scholar can push one analysis past 2 minutes
  headers: {
    'Content-Type': 'application/json',
  },
})

apiClient.interceptors.request.use(async (config) => {
  const token = readAuthSession()?.access_token
  if (token) config.headers.Authorization = `Bearer ${token}`
  return config
})

apiClient.interceptors.response.use((response) => response, async (error) => {
  if (error.response?.status === 401 && !error.config?.skipAuthRedirect && window.location.pathname !== '/login') {
    clearAuthSession()
    window.location.assign('/login?next=%2Fapp&reason=expired')
  }
  return Promise.reject(error)
})

/** Today's allowance, or null when the server cannot say. */
export async function fetchUsage() {
  try {
    return (await apiClient.get('/api/usage', { skipAuthRedirect: true, timeout: 10000 })).data
  } catch {
    return null
  }
}

/** Account calls under /api/auth. Throws an Error whose message can be shown to the user. */
export async function authRequest(path, body = {}) {
  try {
    return (await apiClient.post(`/api/auth/${path}`, body, { skipAuthRedirect: path !== 'password', timeout: 15000 })).data
  } catch (error) {
    const detail = error.response?.data?.detail
    const fallback = error.response ? 'Something went wrong. Check your details and try again.' : 'Could not reach the server. Check your connection and try again.'
    throw new Error(typeof detail === 'string' ? detail : fallback, { cause: error })
  }
}

/** Costs AI tokens on the server, so call it only when the user asks. */
export async function fetchResearchGaps(query, result) {
  const topics = result.top_accelerating.slice(0, 5)
    .map(({ topic_id, velocity, keywords }) => ({ topic_id, velocity, keywords: keywords.slice(0, 10) }))
  const ids = new Set(topics.map((topic) => topic.topic_id))
  const papers = result.papers.filter((paper) => ids.has(paper.topic_id))
    .map((paper) => ({ topic_id: paper.topic_id, title: String(paper.title ?? '').slice(0, 500) }))
  try {
    return (await apiClient.post('/api/research-gaps', { query, topics, papers })).data.research_gaps
  } catch (error) {
    const detail = error.response?.data?.detail
    throw new Error(typeof detail === 'string' ? detail : 'Research gaps could not be generated. Please try again.', { cause: error })
  }
}

export async function runPipeline(query) {
  console.log('[API] PIPELINE_START:', { query })
  console.time('fetch')

  try {
    const response = await apiClient.post('/api/pipeline', { query })
    console.timeEnd('fetch')

    const payload = response.data
    if (!payload) {
      throw new Error('Empty response from backend')
    }

    // The backend wraps results as { cached, data, elapsed_seconds }
    const data = payload.data || payload
    console.log('[API] EXTRACTED_DATA:', {
      keys: Object.keys(data),
      paperCount: data.papers?.length ?? 0,
      velocityCount: data.velocity?.length ?? 0,
      momentumCount: data.momentum?.length ?? 0,
      forecastCount: data.forecast?.length ?? 0,
      warnings: data.warnings ?? [],
      topicMapSize: Object.keys(data.topic_map || {}).length,
    })

    const asArray = (v) => (Array.isArray(v) ? v : [])

    return {
      papers: asArray(data.papers),
      topic_map: data.topic_map && typeof data.topic_map === 'object' ? data.topic_map : {},
      tfidf_matrix: asArray(data.tfidf_matrix),
      velocity: asArray(data.velocity),
      citation_velocity: asArray(data.citation_velocity),
      momentum: asArray(data.momentum),
      forecast: asArray(data.forecast),
      top_accelerating: asArray(data.top_accelerating),
      research_gaps: asArray(data.research_gaps),
      warnings: asArray(data.warnings),
    }
  } catch (error) {
    // FastAPI errors look like { detail: "message" }
    const detail = error.response?.data?.detail
    const message = typeof detail === 'string' ? detail : error.message
    console.error('[API] FETCH_ERROR:', message, error)
    throw new Error(message, { cause: error })
  }
}
