/**
 * useChat — custom React hook managing the full chat state.
 * Handles messages, loading, citations, source filtering, and history.
 */
import { useState, useCallback, useRef } from 'react'
import { sendChatMessage, submitFeedback } from '../utils/api'

export function useChat() {
  const [messages, setMessages] = useState([])
  const [isLoading, setIsLoading] = useState(false)
  const [error, setError] = useState(null)
  const [activeFilters, setActiveFilters] = useState([]) // [] = all sources
  const [lastQuery, setLastQuery] = useState(null)       // last user question — for re-search
  const messagesEndRef = useRef(null)

  const scrollToBottom = useCallback(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [])

  // Detect if a query is asking for a defect/issue table
  const isDefectTableQuery = (text) => {
    const t = text.toLowerCase()
    // Pattern 1: explicit defect/bug table requests
    const hasDefect = t.includes('defect') || t.includes('bug') || t.includes('ticket')
    const hasTable  = t.includes('tabl') || t.includes('report') || t.includes('show') ||
                      t.includes('list') || t.includes('format') || t.includes('dashboard')
    if (hasDefect && hasTable) return true
    // Pattern 2: "critical/high priority issues the team is dealing with"
    const criticalPatterns = [
      'most critical issues',
      'critical issues',
      'critical problems',
      'high priority issues',
      'top issues',
      'open issues',
      'current issues',
      'what issues',
      'what are the issues',
      'issues the engineering',
      'issues the team',
      'engineering team is dealing',
      'team is dealing',
      'dealing with right now',
      'active issues',
      'ongoing issues',
    ]
    return criticalPatterns.some(p => t.includes(p))
  }

  const sendMessage = useCallback(async (text) => {
    if (!text.trim() || isLoading) return

    const userMessage = {
      id: Date.now(),
      role: 'user',
      content: text,
      timestamp: new Date(),
    }

    setMessages((prev) => [...prev, userMessage])
    setIsLoading(true)
    setError(null)
    setLastQuery(text)

    // ── Defect table shortcut ─────────────────────────────────────────
    if (isDefectTableQuery(text)) {
      try {
        const res = await fetch('/api/reports/defects?days=30')
        const data = res.ok ? await res.json() : null
        setMessages((prev) => [
          ...prev,
          {
            id: Date.now() + 1,
            role: 'defect_table',
            content: 'Here are the Jira defects from the last 30 days:',
            defectData: data,
            timestamp: new Date(),
          },
        ])
      } catch {
        // Backend down — component will use its own mock fallback
        setMessages((prev) => [
          ...prev,
          {
            id: Date.now() + 1,
            role: 'defect_table',
            content: 'Here are the Jira defects from the last 30 days:',
            defectData: null,
            timestamp: new Date(),
          },
        ])
      } finally {
        setIsLoading(false)
        setTimeout(scrollToBottom, 100)
      }
      return
    }

    // Build conversation history for context (last 6 turns)
    const history = messages.slice(-6).map((m) => ({
      role: m.role,
      content: m.content,
    }))

    try {
      const response = await sendChatMessage(
        text,
        activeFilters.length > 0 ? activeFilters : null,
        history
      )

      const assistantMessage = {
        id: Date.now() + 1,
        role: 'assistant',
        content: response.answer,
        citations: response.citations || [],
        sourcesSearched: response.sources_searched || [],
        totalChunks: response.total_chunks_retrieved || 0,
        suggestedFix: response.suggested_fix || null,
        artifactChain: response.artifact_chain || null,
        messageId: response.message_id || null,
        query: text,
        feedback: null,   // null | 1 | -1
        timestamp: new Date(),
      }

      setMessages((prev) => [...prev, assistantMessage])
    } catch (err) {
      const errMsg = err.response?.data?.detail || err.message || 'Network error'
      setError(errMsg)

      setMessages((prev) => [
        ...prev,
        {
          id: Date.now() + 1,
          role: 'error',
          content: `Error: ${errMsg}`,
          timestamp: new Date(),
        },
      ])
    } finally {
      setIsLoading(false)
      setTimeout(scrollToBottom, 100)
    }
  }, [messages, isLoading, activeFilters, scrollToBottom])

  const clearChat = useCallback(() => {
    setMessages([])
    setError(null)
    setLastQuery(null)
  }, [])

  const toggleFilter = useCallback((sourceType) => {
    setActiveFilters((prev) =>
      prev.includes(sourceType)
        ? prev.filter((f) => f !== sourceType)
        : [...prev, sourceType]
    )
  }, [])

  const clearFilters = useCallback(() => setActiveFilters([]), [])

  /** Submit thumbs-up/down for a specific assistant message. */
  const rateMessage = useCallback(async (messageId, rating) => {
    // Optimistically update UI
    setMessages((prev) =>
      prev.map((m) => m.id === messageId ? { ...m, feedback: rating } : m)
    )
    // Find the message to get query/answer/sources
    setMessages((prev) => {
      const msg = prev.find((m) => m.id === messageId)
      if (msg) {
        submitFeedback({
          rating,
          query:       msg.query || '',
          answer:      msg.content || '',
          sourceTypes: (msg.citations || []).map((c) => c.source_type),
        }).catch(() => {/* silent — feedback is best-effort */})
      }
      return prev
    })
  }, [])

  return {
    messages,
    isLoading,
    error,
    activeFilters,
    lastQuery,
    messagesEndRef,
    sendMessage,
    clearChat,
    toggleFilter,
    clearFilters,
    rateMessage,
  }
}
