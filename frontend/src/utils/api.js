/**
 * KIRA API client — all calls to the FastAPI backend.
 */
import axios from 'axios'

const BASE_URL = import.meta.env.VITE_API_URL || '/api'

const api = axios.create({
  baseURL: BASE_URL,
  timeout: 60000, // 60s — LLM calls can be slow
  headers: { 'Content-Type': 'application/json' },
})

/**
 * Send a chat message and receive an answer with citations.
 * @param {string} message - The user's question
 * @param {string[]|null} sourceFilter - Optional list of source types to filter
 * @param {Array} conversationHistory - Prior messages for context
 * @returns {Promise<{answer, citations, query, sources_searched, total_chunks_retrieved}>}
 */
export async function sendChatMessage(message, sourceFilter = null, conversationHistory = []) {
  const response = await api.post('/chat', {
    message,
    source_filter: sourceFilter?.length ? sourceFilter : null,
    conversation_history: conversationHistory,
  })
  return response.data
}

/**
 * Trigger data ingestion from all source files.
 * @param {boolean} clearFirst - Whether to clear existing index before re-ingesting
 */
export async function triggerIngestion(clearFirst = false) {
  const response = await api.post('/ingest', { clear_first: clearFirst })
  return response.data
}

/**
 * Get health/status of the backend and vector store.
 */
export async function getHealth() {
  const response = await api.get('/health')
  return response.data
}

/**
 * Get list of all knowledge sources.
 */
export async function getSources() {
  const response = await api.get('/sources')
  return response.data
}

/**
 * Get example queries for the UI.
 */
export async function getExampleQueries() {
  const response = await api.get('/example-queries')
  return response.data
}

/**
 * Submit thumbs-up / thumbs-down feedback for a response.
 * @param {object} params
 * @param {number}   params.rating       1 = 👍  -1 = 👎
 * @param {string}   params.query        The user's question
 * @param {string}   params.answer       KIRA's answer
 * @param {string[]} params.sourceTypes  Sources cited in the response
 * @param {string}   [params.note]       Optional free-text comment
 */
export async function submitFeedback({ rating, query, answer, sourceTypes = [], note = null }) {
  const response = await api.post('/feedback', {
    rating,
    query,
    answer,
    source_types: sourceTypes,
    note,
  })
  return response.data
}

/**
 * Fetch aggregate feedback stats.
 */
export async function getFeedbackSummary() {
  const response = await api.get('/feedback/summary')
  return response.data
}

/**
 * Rate an individual citation card as relevant or irrelevant.
 * Thumbs-down cards are suppressed from future search results.
 * Thumbs-up cards are boosted in future search results.
 *
 * @param {object} params
 * @param {string} params.docId       Unique doc ID from citation metadata
 * @param {string} params.sourceType  e.g. 'jira', 'pull_request'
 * @param {string} params.title       Citation title
 * @param {number} params.rating      1 = 👍 relevant   -1 = 👎 irrelevant
 * @param {string} params.query       The query that surfaced this card
 */
export async function submitCardFeedback({ docId, sourceType, title, rating, query }) {
  const response = await api.post('/feedback/card', {
    doc_id:      docId,
    source_type: sourceType,
    title,
    rating,
    query,
  })
  return response.data
}

export default api
