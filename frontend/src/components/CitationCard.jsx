/**
 * CitationCard — compact citation badge. Glassmorphism edition.
 */
import React, { useState } from 'react'

const SOURCE_CONFIG = {
  jira:         { label: 'Jira',       icon: '🎫', color: '#3b82f6' },
  confluence:   { label: 'Confluence', icon: '📄', color: '#60a5fa' },
  logs:         { label: 'Logs',       icon: '🖥️', color: '#f87171' },
  transcript:   { label: 'Meeting',    icon: '🎙️', color: '#a78bfa' },
  chat:         { label: 'Chat',       icon: '💬', color: '#22d3ee' },
  repository:   { label: 'Code Repo',  icon: '💻', color: '#fb923c' },
  pull_request: { label: 'PR',         icon: '🔀', color: '#c084fc' },
  email:        { label: 'Email',      icon: '✉️', color: '#34d399' },
  kt_session:   { label: 'KT Session', icon: '🎬', color: '#38bdf8' },
}

export default function CitationCard({ citation, onClick, onRate, query = '' }) {
  const [hovered,  setHovered]  = useState(false)
  const [feedback, setFeedback] = useState(null)

  const src = SOURCE_CONFIG[citation.source_type] || {
    label: citation.source_type, icon: '📌', color: '#6b7280',
  }

  const scorePercent = Math.round(citation.score * 100)
  const suppressed   = feedback === -1
  const boosted      = feedback === 1

  const handleRate = (e, rating) => {
    e.stopPropagation()
    if (feedback !== null) return
    setFeedback(rating)
    onRate?.(citation, rating, query)
  }

  const borderColor = boosted    ? 'rgba(52,211,153,0.5)'
                    : suppressed ? 'rgba(248,113,113,0.5)'
                    : hovered    ? src.color + '55'
                    : src.color + '28'

  const bgColor = boosted    ? 'rgba(52,211,153,0.06)'
                : suppressed ? 'rgba(248,113,113,0.06)'
                : `${src.color}10`

  return (
    <div
      style={{ ...styles.wrapper, opacity: suppressed ? 0.4 : 1 }}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
    >
      {/* Feedback buttons on hover */}
      {hovered && feedback === null && (
        <div style={styles.feedbackOverlay}>
          <button
            style={{ ...styles.rateBtn, ...styles.upBtn }}
            title="Relevant — boost in future searches"
            onClick={(e) => handleRate(e, 1)}
          >👍</button>
          <button
            style={{ ...styles.rateBtn, ...styles.downBtn }}
            title="Not relevant — suppress in future searches"
            onClick={(e) => handleRate(e, -1)}
          >👎</button>
        </div>
      )}

      {/* Rating badge */}
      {feedback !== null && (
        <div style={{
          ...styles.ratedBadge,
          background: boosted ? 'rgba(52,211,153,0.15)' : 'rgba(248,113,113,0.15)',
          color:      boosted ? '#34d399' : '#f87171',
          border:     `1px solid ${boosted ? 'rgba(52,211,153,0.3)' : 'rgba(248,113,113,0.3)'}`,
        }}>
          {boosted ? '👍 Boosted' : '👎 Suppressed'}
        </div>
      )}

      {/* Card body */}
      <button
        style={{
          ...styles.card,
          borderColor,
          background: bgColor,
          backdropFilter: 'blur(12px)',
          WebkitBackdropFilter: 'blur(12px)',
          boxShadow: hovered
            ? `0 4px 20px rgba(0,0,0,0.4), 0 0 16px ${src.color}15`
            : '0 2px 8px rgba(0,0,0,0.3)',
          transform: hovered ? 'translateY(-1px)' : 'none',
        }}
        onClick={() => onClick(citation)}
        title={suppressed ? 'Suppressed' : 'Click to view source details'}
      >
        <div style={styles.header}>
          <span style={{ ...styles.badge, background: src.color + '22', color: src.color, border: `1px solid ${src.color}40` }}>
            <span style={styles.badgeIcon}>{src.icon}</span>
            {src.label}
          </span>
          <span style={styles.score}>{scorePercent}%</span>
        </div>
        <div style={{ ...styles.title, textDecoration: suppressed ? 'line-through' : 'none' }}>
          {citation.title}
        </div>
        <div style={styles.snippet}>{citation.snippet.slice(0, 110)}…</div>

        {/* KT Session footer */}
        {citation.source_type === 'kt_session' && (() => {
          const meta      = citation.metadata || {}
          const ts        = meta.segment_timestamp
          const deepLink  = meta.deep_link
          const topic     = meta.segment_topic
          if (!ts && !deepLink) return null
          return (
            <div style={styles.ktFooter} onClick={e => e.stopPropagation()}>
              {ts && <span style={styles.ktTimestamp}>⏱ {ts}</span>}
              {topic && <span style={styles.ktTopic}>{topic}</span>}
              {deepLink && ts && (
                <a
                  href={deepLink}
                  target="_blank"
                  rel="noopener noreferrer"
                  style={styles.ktWatchLink}
                >
                  ▶ Watch at {ts}
                </a>
              )}
            </div>
          )
        })()}
      </button>
    </div>
  )
}

const styles = {
  wrapper: {
    position: 'relative',
    display: 'inline-flex',
    flexDirection: 'column',
    gap: 4,
    minWidth: 200, maxWidth: 280,
    flexShrink: 0,
    transition: 'opacity 0.3s',
  },

  feedbackOverlay: {
    position: 'absolute', top: -10, right: -6, zIndex: 10,
    display: 'flex', gap: 4,
  },
  rateBtn: {
    border: '1px solid var(--glass-border)',
    borderRadius: 8, padding: '2px 7px',
    fontSize: 13, cursor: 'pointer', lineHeight: 1.4,
    transition: 'transform 0.1s',
    backdropFilter: 'blur(8px)',
  },
  upBtn:   { background: 'rgba(52,211,153,0.12)' },
  downBtn: { background: 'rgba(248,113,113,0.12)' },

  ratedBadge: {
    alignSelf: 'flex-start',
    fontSize: 10, fontWeight: 600,
    padding: '2px 8px', borderRadius: 20,
  },

  card: {
    display: 'block', textAlign: 'left',
    border: '1px solid',
    borderRadius: 10, padding: '10px 12px',
    cursor: 'pointer',
    transition: 'all 0.2s ease',
    width: '100%',
  },
  header: {
    display: 'flex', justifyContent: 'space-between',
    alignItems: 'center', marginBottom: 6,
  },
  badge: {
    display: 'inline-flex', alignItems: 'center', gap: 4,
    padding: '2px 8px', borderRadius: 20,
    fontSize: 10, fontWeight: 700,
  },
  badgeIcon: { fontSize: 11 },
  score: { fontSize: 10, color: 'var(--text-muted)', fontWeight: 600 },
  title: {
    fontSize: 12, fontWeight: 600, color: 'var(--text-primary)',
    marginBottom: 4, lineHeight: 1.4,
    display: '-webkit-box', WebkitLineClamp: 2,
    WebkitBoxOrient: 'vertical', overflow: 'hidden',
  },
  snippet: {
    fontSize: 11, color: 'var(--text-secondary)', lineHeight: 1.4,
    display: '-webkit-box', WebkitLineClamp: 2,
    WebkitBoxOrient: 'vertical', overflow: 'hidden',
  },

  ktFooter: {
    marginTop: 8, paddingTop: 7,
    borderTop: '1px solid rgba(56,189,248,0.2)',
    display: 'flex', flexDirection: 'column', gap: 4,
  },
  ktTimestamp: {
    display: 'inline-flex', alignItems: 'center',
    fontSize: 10, fontWeight: 700, color: '#38bdf8',
  },
  ktTopic: {
    fontSize: 10, color: 'var(--text-muted)', lineHeight: 1.3,
    display: '-webkit-box', WebkitLineClamp: 1,
    WebkitBoxOrient: 'vertical', overflow: 'hidden',
  },
  ktWatchLink: {
    display: 'inline-flex', alignItems: 'center', gap: 4,
    fontSize: 11, fontWeight: 600, color: '#38bdf8',
    textDecoration: 'none',
    background: 'rgba(56,189,248,0.1)',
    border: '1px solid rgba(56,189,248,0.25)',
    borderRadius: 6, padding: '3px 9px',
    alignSelf: 'flex-start',
  },
}
