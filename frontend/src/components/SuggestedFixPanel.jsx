/**
 * SuggestedFixPanel — renders the AI-generated fix suggestion section.
 * Always clearly labelled as AI-generated to distinguish from retrieved evidence.
 */
import React, { useState } from 'react'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'

const CONFIDENCE_CONFIG = {
  high:   { color: '#22c55e', bg: '#22c55e18', label: '● High Confidence' },
  medium: { color: '#f59e0b', bg: '#f59e0b18', label: '◑ Medium Confidence' },
  low:    { color: '#ef4444', bg: '#ef444418', label: '○ Low Confidence' },
}

export default function SuggestedFixPanel({ fix }) {
  const [expanded, setExpanded] = useState(true)
  if (!fix) return null

  const conf = CONFIDENCE_CONFIG[fix.confidence] || CONFIDENCE_CONFIG.low

  return (
    <div style={styles.panel} className="fade-in">
      {/* Header */}
      <div style={styles.header} onClick={() => setExpanded(e => !e)}>
        <div style={styles.headerLeft}>
          <span style={styles.headerIcon}>🛠️</span>
          <div>
            <div style={styles.headerTitle}>Suggested Fix / Next Steps</div>
            <div style={styles.aiLabel}>⚠️ AI-Generated — validate before applying to production</div>
          </div>
        </div>
        <div style={styles.headerRight}>
          <span style={{ ...styles.confidenceBadge, background: conf.bg, color: conf.color }}>
            {conf.label}
          </span>
          <span style={styles.chevron}>{expanded ? '▲' : '▼'}</span>
        </div>
      </div>

      {expanded && (
        <div style={styles.body}>
          {/* Disclaimer banner */}
          <div style={styles.disclaimer}>
            <span style={styles.disclaimerIcon}>ℹ️</span>
            <span style={styles.disclaimerText}>
              This suggestion is AI-generated based on the retrieved evidence below.
              It is <strong>not</strong> a substitute for expert engineering judgment.
              Verify against your codebase before making any changes.
            </span>
          </div>

          {/* Fix content */}
          <div style={styles.fixContent} className="markdown-content">
            <ReactMarkdown remarkPlugins={[remarkGfm]}>
              {fix.content}
            </ReactMarkdown>
          </div>

          {/* Evidence used */}
          {fix.evidence_source_ids?.length > 0 && (
            <div style={styles.evidenceSection}>
              <div style={styles.evidenceLabel}>📎 Evidence Used to Generate This Suggestion</div>
              <div style={styles.evidenceList}>
                {fix.evidence_source_ids.map((src, i) => (
                  <div key={i} style={styles.evidenceItem}>
                    <span style={styles.evidenceNum}>{i + 1}</span>
                    <span style={styles.evidenceSrc}>{src}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  )
}

const styles = {
  panel: {
    border: '1px solid #a855f733',
    borderRadius: 10,
    overflow: 'hidden',
    background: 'rgba(168,85,247,0.04)',
  },
  header: {
    display: 'flex', justifyContent: 'space-between', alignItems: 'center',
    padding: '12px 14px',
    cursor: 'pointer',
    borderBottom: '1px solid #a855f722',
    background: 'rgba(168,85,247,0.06)',
    userSelect: 'none',
  },
  headerLeft: { display: 'flex', alignItems: 'center', gap: 10 },
  headerIcon: { fontSize: 20, flexShrink: 0 },
  headerTitle: { fontSize: 13, fontWeight: 700, color: 'var(--text-primary)' },
  aiLabel: { fontSize: 10, color: '#f59e0b', marginTop: 2 },
  headerRight: { display: 'flex', alignItems: 'center', gap: 8 },
  confidenceBadge: {
    fontSize: 10, fontWeight: 600, padding: '3px 9px', borderRadius: 20,
  },
  chevron: { fontSize: 10, color: 'var(--text-muted)' },

  body: { padding: '14px' },
  disclaimer: {
    display: 'flex', gap: 8, alignItems: 'flex-start',
    background: 'rgba(245,158,11,0.08)', border: '1px solid rgba(245,158,11,0.25)',
    borderRadius: 7, padding: '9px 12px', marginBottom: 14,
  },
  disclaimerIcon: { fontSize: 14, flexShrink: 0 },
  disclaimerText: { fontSize: 12, color: '#fbbf24', lineHeight: 1.5 },

  fixContent: {
    fontSize: 13, color: 'var(--text-primary)', lineHeight: 1.65,
    marginBottom: 14,
  },

  evidenceSection: {
    borderTop: '1px solid var(--border)', paddingTop: 10,
  },
  evidenceLabel: {
    fontSize: 11, fontWeight: 600, color: 'var(--text-muted)',
    letterSpacing: '0.5px', textTransform: 'uppercase', marginBottom: 8,
  },
  evidenceList: { display: 'flex', flexDirection: 'column', gap: 4 },
  evidenceItem: { display: 'flex', alignItems: 'flex-start', gap: 8 },
  evidenceNum: {
    width: 18, height: 18, borderRadius: '50%',
    background: 'rgba(168,85,247,0.2)', color: '#a855f7',
    fontSize: 10, fontWeight: 700, flexShrink: 0,
    display: 'flex', alignItems: 'center', justifyContent: 'center',
  },
  evidenceSrc: { fontSize: 11, color: 'var(--text-secondary)', lineHeight: 1.4 },
}
