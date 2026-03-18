/**
 * MessageBubble — renders a single chat message (user, assistant, or error).
 * Glassmorphism edition.
 */
import React, { useState, useCallback } from 'react'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import CitationCard from './CitationCard'
import SourceDetailModal from './SourceDetailModal'
import SuggestedFixPanel from './SuggestedFixPanel'
import ArtifactChain from './ArtifactChain'
import { submitCardFeedback } from '../utils/api'

const SOURCE_CONFIG = {
  jira:         { label: 'Jira',     color: '#3b82f6' },
  confluence:   { label: 'Docs',     color: '#60a5fa' },
  logs:         { label: 'Logs',     color: '#f87171' },
  transcript:   { label: 'Meeting',  color: '#a78bfa' },
  chat:         { label: 'Chat',     color: '#22d3ee' },
  email:        { label: 'Email',    color: '#34d399' },
  repository:   { label: 'Code',     color: '#fb923c' },
  pull_request: { label: 'PR',       color: '#c084fc' },
  kt_session:   { label: 'KT',       color: '#38bdf8' },
}

export default function MessageBubble({ message, onRate }) {
  const [selectedCitation, setSelectedCitation] = useState(null)
  const [activeFilter, setActiveFilter]         = useState('all')

  const handleCardRate = useCallback((citation, rating, query) => {
    const meta  = citation.metadata || {}
    const docId = meta.doc_id || meta.log_id || citation.title
    submitCardFeedback({
      docId,
      sourceType: citation.source_type,
      title:      citation.title,
      rating,
      query:      query || message.query || '',
    }).catch(() => {})
  }, [message.query])

  if (message.role === 'user') {
    return (
      <div style={styles.userRow} className="fade-in">
        <div style={styles.userBubble}>{message.content}</div>
        <div style={styles.userAvatar}>
          <span style={styles.userAvatarText}>P</span>
        </div>
      </div>
    )
  }

  if (message.role === 'error') {
    return (
      <div style={styles.errorRow} className="fade-in">
        <div style={styles.errorBubble}>⚠️ {message.content}</div>
      </div>
    )
  }

  // ── Assistant message ──────────────────────────────────────────
  const rawCitations = message.citations || []
  const seenCitKeys  = new Set()
  const citations    = rawCitations.filter((c) => {
    const key = `${c.source_type}|${c.title}`
    if (seenCitKeys.has(key)) return false
    seenCitKeys.add(key)
    return true
  })
  const sourcesSearched = message.sourcesSearched || []
  const suggestedFix    = message.suggestedFix    || null
  const artifactChain   = message.artifactChain   || null
  const feedback        = message.feedback

  const handleRate = (rating) => {
    if (feedback !== null) return
    onRate?.(message.id, rating)
  }

  return (
    <div style={styles.assistantRow} className="fade-in">
      {/* KIRA avatar */}
      <div style={styles.kirasAvatarWrap}>
        <div style={styles.kirasAvatarGlow} />
        <div style={styles.kirasAvatar}>
          <span style={styles.kiraLogo}>K</span>
        </div>
      </div>

      <div style={styles.assistantContent}>
        {/* Sources searched stats */}
        {sourcesSearched.length > 0 && (
          <div style={styles.statsRow}>
            <span style={styles.statsText}>Searched</span>
            {sourcesSearched.map((s) => {
              const cfg = SOURCE_CONFIG[s]
              return cfg ? (
                <span
                  key={s}
                  style={{
                    ...styles.sourceTag,
                    background: cfg.color + '18',
                    color: cfg.color,
                    border: `1px solid ${cfg.color}35`,
                  }}
                >
                  {cfg.label}
                </span>
              ) : null
            })}
            {message.totalChunks > 0 && (
              <span style={styles.statsText}>· {message.totalChunks} chunks</span>
            )}
          </div>
        )}

        {/* Artifact chain */}
        <ArtifactChain chain={artifactChain} />

        {/* Answer bubble — glass card */}
        <div style={styles.assistantBubble}>
          <div className="markdown-content">
            <ReactMarkdown remarkPlugins={[remarkGfm]}>
              {message.content}
            </ReactMarkdown>
          </div>
        </div>

        {/* Suggested fix */}
        <SuggestedFixPanel fix={suggestedFix} />

        {/* Citation cards */}
        {citations.length > 0 && (() => {
          const presentTypes = [...new Set(citations.map((c) => c.source_type))]
          const filtered = activeFilter === 'all'
            ? citations
            : citations.filter((c) => c.source_type === activeFilter)

          return (
            <div style={styles.citationsSection}>
              <div style={styles.citationsHeader}>
                <span style={styles.citationsLabel}>
                  📎 {filtered.length} Citation{filtered.length !== 1 ? 's' : ''}
                  {activeFilter !== 'all' && (
                    <span style={styles.citationsFilterNote}> (of {citations.length})</span>
                  )}
                </span>

                <div style={styles.filterPills}>
                  <button
                    style={{
                      ...styles.filterPill,
                      ...(activeFilter === 'all' ? styles.filterPillActive : {}),
                    }}
                    onClick={() => setActiveFilter('all')}
                  >
                    All <span style={styles.filterCount}>{citations.length}</span>
                  </button>
                  {presentTypes.map((st) => {
                    const cfg = SOURCE_CONFIG[st]
                    if (!cfg) return null
                    const count = citations.filter((c) => c.source_type === st).length
                    const isActive = activeFilter === st
                    return (
                      <button
                        key={st}
                        style={{
                          ...styles.filterPill,
                          ...(isActive
                            ? { background: cfg.color + '20', color: cfg.color, borderColor: cfg.color + '50' }
                            : {}),
                        }}
                        onClick={() => setActiveFilter(isActive ? 'all' : st)}
                      >
                        {cfg.label} <span style={styles.filterCount}>{count}</span>
                      </button>
                    )
                  })}
                </div>
              </div>

              <div style={styles.citationsRow}>
                {filtered.length > 0
                  ? filtered.map((c) => (
                      <CitationCard
                        key={c.index}
                        citation={c}
                        onClick={setSelectedCitation}
                        onRate={handleCardRate}
                        query={message.query}
                      />
                    ))
                  : (
                    <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                      No {SOURCE_CONFIG[activeFilter]?.label ?? activeFilter} citations found.
                    </span>
                  )}
              </div>
            </div>
          )
        })()}

        {/* Footer: timestamp + feedback */}
        <div style={styles.footer}>
          <span style={styles.timestamp}>
            {message.timestamp?.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
          </span>
          <div style={styles.feedbackRow}>
            {feedback === null ? (
              <>
                <span style={styles.feedbackLabel}>Helpful?</span>
                <button style={styles.feedbackBtn} title="Thumbs up" onClick={() => handleRate(1)}>👍</button>
                <button style={styles.feedbackBtn} title="Thumbs down" onClick={() => handleRate(-1)}>👎</button>
              </>
            ) : (
              <span style={{ ...styles.feedbackThanks, color: feedback === 1 ? '#34d399' : '#fbbf24' }}>
                {feedback === 1 ? '👍 Thanks!' : '👎 Got it, improving!'}
              </span>
            )}
          </div>
        </div>
      </div>

      {selectedCitation && (
        <SourceDetailModal
          citation={selectedCitation}
          onClose={() => setSelectedCitation(null)}
        />
      )}
    </div>
  )
}

export function TypingIndicator() {
  return (
    <div style={styles.assistantRow} className="fade-in">
      <div style={styles.kirasAvatarWrap}>
        <div style={styles.kirasAvatarGlow} />
        <div style={styles.kirasAvatar}>
          <span style={styles.kiraLogo}>K</span>
        </div>
      </div>
      <div style={styles.typingBubble}>
        <span className="typing-dot" />
        <span className="typing-dot" />
        <span className="typing-dot" />
        <span style={styles.typingText}>Searching knowledge sources…</span>
      </div>
    </div>
  )
}

const styles = {
  // User
  userRow: {
    display: 'flex', justifyContent: 'flex-end', alignItems: 'flex-start',
    gap: 10, padding: '2px 0',
  },
  userBubble: {
    background: 'linear-gradient(135deg, #E20074, #A8005C)',
    color: '#fff', padding: '12px 18px',
    borderRadius: '18px 4px 18px 18px',
    maxWidth: '65%', fontSize: 14, lineHeight: 1.55,
    boxShadow: '0 4px 20px rgba(226,0,116,0.3)',
    border: '1px solid rgba(255,255,255,0.08)',
  },
  userAvatar: {
    width: 32, height: 32, borderRadius: '50%',
    background: 'rgba(255,255,255,0.08)',
    border: '1px solid var(--glass-border)',
    display: 'flex', alignItems: 'center', justifyContent: 'center',
    flexShrink: 0, backdropFilter: 'blur(8px)',
  },
  userAvatarText: { color: 'var(--text-primary)', fontWeight: 600, fontSize: 13 },

  // Error
  errorRow: { display: 'flex', padding: '2px 0' },
  errorBubble: {
    background: 'rgba(239,68,68,0.08)',
    border: '1px solid rgba(239,68,68,0.25)',
    color: '#fca5a5', padding: '10px 14px',
    borderRadius: 10, fontSize: 13, maxWidth: '70%',
    backdropFilter: 'blur(8px)',
  },

  // Assistant
  assistantRow: {
    display: 'flex', alignItems: 'flex-start', gap: 12, padding: '2px 0',
  },
  kirasAvatarWrap: { position: 'relative', flexShrink: 0 },
  kirasAvatarGlow: {
    position: 'absolute', inset: -4, borderRadius: 14,
    background: 'radial-gradient(circle, rgba(226,0,116,0.45), rgba(168,0,92,0.25) 60%, transparent)',
    filter: 'blur(6px)',
    animation: 'glowPulse 3s ease-in-out infinite',
  },
  kirasAvatar: {
    width: 34, height: 34,
    background: 'linear-gradient(135deg, #E20074, #A8005C)',
    borderRadius: 10, position: 'relative',
    display: 'flex', alignItems: 'center', justifyContent: 'center',
    boxShadow: '0 0 0 1px rgba(255,255,255,0.1)',
  },
  kiraLogo: { color: '#fff', fontWeight: 800, fontSize: 16 },

  assistantContent: {
    flex: 1, display: 'flex', flexDirection: 'column', gap: 8,
  },
  assistantBubble: {
    background: 'rgba(255,255,255,0.04)',
    backdropFilter: 'blur(12px)',
    WebkitBackdropFilter: 'blur(12px)',
    border: '1px solid var(--glass-border)',
    padding: '14px 18px', borderRadius: '4px 16px 16px 16px',
    fontSize: 14, lineHeight: 1.7, color: 'var(--text-primary)',
    maxWidth: '90%',
    maxHeight: 420, overflowY: 'auto',
    boxShadow: '0 4px 24px rgba(0,0,0,0.3)',
  },

  statsRow: {
    display: 'flex', alignItems: 'center', gap: 5, flexWrap: 'wrap',
  },
  statsText: { fontSize: 11, color: 'var(--text-muted)' },
  sourceTag: {
    fontSize: 10, fontWeight: 600, padding: '2px 8px', borderRadius: 20,
  },

  citationsSection: { display: 'flex', flexDirection: 'column', gap: 6 },
  citationsHeader: {
    display: 'flex', alignItems: 'center', justifyContent: 'space-between',
    flexWrap: 'wrap', gap: 6,
  },
  citationsLabel: { fontSize: 11, color: 'var(--text-muted)', fontWeight: 500 },
  citationsFilterNote: { fontSize: 11, color: 'var(--text-muted)', fontStyle: 'italic' },
  filterPills: { display: 'flex', gap: 4, flexWrap: 'wrap' },
  filterPill: {
    display: 'inline-flex', alignItems: 'center', gap: 4,
    fontSize: 10, fontWeight: 600, padding: '3px 9px',
    borderRadius: 20, border: '1px solid var(--glass-border)',
    background: 'rgba(255,255,255,0.03)', color: 'var(--text-muted)',
    cursor: 'pointer', transition: 'all 0.15s', lineHeight: 1.4,
    backdropFilter: 'blur(8px)',
  },
  filterPillActive: {
    background: 'rgba(59,130,246,0.15)', color: '#60a5fa',
    borderColor: 'rgba(59,130,246,0.4)',
  },
  filterCount: { opacity: 0.65, fontSize: 9, fontWeight: 700 },
  citationsRow: { display: 'flex', gap: 8, flexWrap: 'wrap' },

  footer: {
    display: 'flex', justifyContent: 'space-between', alignItems: 'center',
    flexWrap: 'wrap', gap: 8,
  },
  timestamp: { fontSize: 10, color: 'var(--text-muted)' },
  feedbackRow: { display: 'flex', alignItems: 'center', gap: 6 },
  feedbackLabel: { fontSize: 11, color: 'var(--text-muted)' },
  feedbackBtn: {
    background: 'rgba(255,255,255,0.04)',
    border: '1px solid var(--glass-border)',
    borderRadius: 8, padding: '3px 8px',
    cursor: 'pointer', fontSize: 14,
    transition: 'background 0.15s, transform 0.1s',
    lineHeight: 1, backdropFilter: 'blur(8px)',
  },
  feedbackThanks: { fontSize: 11, fontWeight: 500 },

  // Typing
  typingBubble: {
    background: 'rgba(255,255,255,0.04)',
    backdropFilter: 'blur(12px)',
    border: '1px solid var(--glass-border)',
    padding: '12px 16px', borderRadius: '4px 16px 16px 16px',
    display: 'flex', alignItems: 'center', gap: 8,
    boxShadow: '0 4px 24px rgba(0,0,0,0.3)',
  },
  typingText: { fontSize: 12, color: 'var(--text-muted)', marginLeft: 4 },
}
