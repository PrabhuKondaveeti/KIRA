/**
 * SourceDetailModal — shows full source details when a citation is clicked.
 * - Repository files: shows full code in a monospace code block with language tag
 * - Pull requests: shows full description + all review comments as a discussion thread
 * - All others: shows metadata table + content snippet
 */
import React, { useEffect } from 'react'

const SOURCE_CONFIG = {
  jira:         { label: 'Jira Ticket',          icon: '🎫', color: '#0052cc' },
  confluence:   { label: 'Confluence Document',  icon: '📄', color: '#2684ff' },
  logs:         { label: 'System Log',           icon: '🖥️', color: '#e53e3e' },
  transcript:   { label: 'Meeting Transcript',   icon: '🎙️', color: '#7c3aed' },
  chat:         { label: 'Chat Message',         icon: '💬', color: '#0891b2' },
  email:        { label: 'Email',                icon: '✉️', color: '#059669' },
  repository:   { label: 'Code Repository File', icon: '💻', color: '#f97316' },
  pull_request: { label: 'Pull Request',         icon: '🔀', color: '#a855f7' },
  kt_session:   { label: 'KT Session',           icon: '🎬', color: '#0ea5e9' },
}

export default function SourceDetailModal({ citation, onClose }) {
  const src = SOURCE_CONFIG[citation?.source_type] || { label: 'Source', icon: '📌', color: '#666' }
  const meta = citation?.metadata || {}

  useEffect(() => {
    const handler = (e) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [onClose])

  if (!citation) return null

  const isRepo = citation.source_type === 'repository'
  const isPR   = citation.source_type === 'pull_request'
  const isKT   = citation.source_type === 'kt_session'

  return (
    <div style={styles.overlay} onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div style={{ ...styles.modal, maxWidth: isRepo || isPR ? 820 : 680 }} className="fade-in">

        {/* Header */}
        <div style={{ ...styles.modalHeader, borderBottom: `2px solid ${src.color}` }}>
          <div style={styles.headerLeft}>
            <span style={{ ...styles.typeBadge, background: src.color }}>
              {src.icon} {src.label}
            </span>
            <span style={styles.scoreTag}>{Math.round(citation.score * 100)}% relevance</span>
          </div>
          <button style={styles.closeBtn} onClick={onClose}>✕</button>
        </div>

        <div style={styles.modalBody}>
          <h2 style={styles.title}>{citation.title}</h2>

          {/* ── Repo file — metadata strip + full code block ── */}
          {isRepo && <RepoView meta={meta} />}

          {/* ── Pull request — metadata + description + review thread ── */}
          {isPR && <PRView meta={meta} />}

          {/* ── KT Session — deep-link watch button + metadata + snippet ── */}
          {isKT && (
            <>
              {meta.deep_link && meta.segment_timestamp && (
                <div style={styles.ktWatchBar}>
                  <span style={styles.ktWatchLabel}>
                    🎬 {meta.session_title || citation.title}
                  </span>
                  <a
                    href={meta.deep_link}
                    target="_blank"
                    rel="noopener noreferrer"
                    style={styles.ktWatchBtn}
                  >
                    ▶ Watch at {meta.segment_timestamp}
                  </a>
                </div>
              )}
              <MetadataSection meta={meta} sourceType={citation.source_type} />
              <div style={styles.contentSection}>
                <div style={styles.sectionLabel}>Segment Content</div>
                <div style={styles.contentBox}>
                  <pre style={styles.contentText}>{citation.snippet}</pre>
                </div>
              </div>
            </>
          )}

          {/* ── All other sources — metadata table + snippet ── */}
          {!isRepo && !isPR && !isKT && (
            <>
              <MetadataSection meta={meta} sourceType={citation.source_type} />
              <div style={styles.contentSection}>
                <div style={styles.sectionLabel}>Content</div>
                <div style={styles.contentBox}>
                  <pre style={styles.contentText}>{citation.snippet}</pre>
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  )
}

/* ── Repository file view ────────────────────────────────────────── */
function RepoView({ meta }) {
  const codeContent = meta.code_content || '# Code content not available'
  const lineCount   = codeContent.split('\n').length

  return (
    <>
      {/* File info strip */}
      <div style={styles.fileStrip}>
        <span style={styles.fileStripItem}>
          <span style={styles.fileStripLabel}>📁 Repo</span> {meta.repo_name}
        </span>
        <span style={styles.fileStripDivider}>·</span>
        <span style={styles.fileStripItem}>
          <span style={styles.fileStripLabel}>📄 File</span> {meta.file_path}
        </span>
        <span style={styles.fileStripDivider}>·</span>
        <span style={styles.fileStripItem}>
          <span style={styles.fileStripLabel}>🔤 Lang</span> {meta.language}
        </span>
        <span style={styles.fileStripDivider}>·</span>
        <span style={styles.fileStripItem}>
          <span style={styles.fileStripLabel}>✏️ Author</span> {meta.author}
        </span>
        <span style={styles.fileStripDivider}>·</span>
        <span style={styles.fileStripItem}>
          <span style={styles.fileStripLabel}>🔖 Commit</span>
          <span style={styles.commitBadge}>{meta.commit_id}</span>
        </span>
        {meta.linked_issue_id && (
          <>
            <span style={styles.fileStripDivider}>·</span>
            <span style={styles.fileStripItem}>
              <span style={styles.fileStripLabel}>🎫 Issue</span>
              <span style={styles.issueBadge}>{meta.linked_issue_id}</span>
            </span>
          </>
        )}
      </div>

      {/* Description */}
      {meta.description && (
        <p style={styles.repoDescription}>{meta.description}</p>
      )}

      {/* Full code block */}
      <div style={styles.codeSection}>
        <div style={styles.codeHeader}>
          <span style={styles.codeFilePath}>{meta.file_path}</span>
          <span style={styles.codeLineCount}>{lineCount} lines</span>
        </div>
        <div style={styles.codeBody}>
          <div style={styles.lineNumbers}>
            {codeContent.split('\n').map((_, i) => (
              <span key={i} style={styles.lineNum}>{i + 1}</span>
            ))}
          </div>
          <pre style={styles.codeText}>{codeContent}</pre>
        </div>
      </div>
    </>
  )
}

/* ── Pull request view ───────────────────────────────────────────── */
function PRView({ meta }) {
  // Parse serialized review comments back from string
  let reviewComments = []
  try {
    if (meta.pr_review_comments) {
      // Python repr → JSON: replace Python True/False/None
      const jsonStr = meta.pr_review_comments
        .replace(/True/g, 'true')
        .replace(/False/g, 'false')
        .replace(/None/g, 'null')
        .replace(/'/g, '"')
      reviewComments = JSON.parse(jsonStr)
    }
  } catch {
    reviewComments = []
  }

  const statusColor = {
    'Open':   '#22c55e',
    'Merged': '#a855f7',
    'Closed': '#6b7280',
    'Draft':  '#f59e0b',
  }[meta.status] || '#6b7280'

  return (
    <>
      {/* PR summary strip */}
      <div style={styles.prStrip}>
        <span style={{ ...styles.prStatusBadge, background: statusColor + '22', color: statusColor, border: `1px solid ${statusColor}55` }}>
          {meta.status === 'Merged' ? '✓ Merged' : meta.status === 'Open' ? '● Open' : meta.status}
        </span>
        <span style={styles.prMeta}>
          <b>{meta.repo_name}</b> · by {meta.author} · {meta.created_date}
        </span>
        {meta.linked_issue_id && (
          <span style={styles.issueBadge}>🎫 {meta.linked_issue_id}</span>
        )}
      </div>

      {/* Reviewers + changed files */}
      <div style={styles.prInfoRow}>
        {meta.reviewers && (
          <div style={styles.prInfoItem}>
            <span style={styles.prInfoLabel}>Reviewers</span>
            <span style={styles.prInfoValue}>{meta.reviewers}</span>
          </div>
        )}
        {meta.changed_files && (
          <div style={styles.prInfoItem}>
            <span style={styles.prInfoLabel}>Changed Files</span>
            <span style={styles.prInfoValue}>{meta.changed_files}</span>
          </div>
        )}
      </div>

      {/* Full PR description */}
      {meta.pr_description && (
        <div style={styles.prDescSection}>
          <div style={styles.sectionLabel}>📝 Description</div>
          <div style={styles.prDescBox}>
            <pre style={styles.prDescText}>{meta.pr_description}</pre>
          </div>
        </div>
      )}

      {/* Review comments thread */}
      {reviewComments.length > 0 && (
        <div style={styles.reviewSection}>
          <div style={styles.sectionLabel}>
            💬 Review Discussion ({reviewComments.length} comment{reviewComments.length > 1 ? 's' : ''})
          </div>
          <div style={styles.reviewThread}>
            {reviewComments.map((c, i) => (
              <div key={i} style={styles.reviewComment}>
                <div style={styles.commentHeader}>
                  <span style={styles.commentAvatar}>
                    {c.reviewer?.[0]?.toUpperCase() || '?'}
                  </span>
                  <div style={styles.commentMeta}>
                    <span style={styles.commentAuthor}>{c.reviewer}</span>
                    <span style={styles.commentLocation}>
                      on <code style={styles.commentFile}>{c.file}</code>
                      {c.line && <> line {c.line}</>}
                    </span>
                  </div>
                  <span style={{
                    ...styles.resolvedBadge,
                    background: c.resolved ? '#22c55e22' : '#f59e0b22',
                    color: c.resolved ? '#22c55e' : '#f59e0b',
                  }}>
                    {c.resolved ? '✓ Resolved' : '○ Open'}
                  </span>
                </div>
                <div style={styles.commentBody}>{c.comment}</div>
              </div>
            ))}
          </div>
        </div>
      )}
    </>
  )
}

/* ── Generic metadata table for other sources ───────────────────── */
function MetadataSection({ meta, sourceType }) {
  const fields = getFields(meta, sourceType)
  if (!fields.length) return null
  return (
    <div style={styles.metaSection}>
      <div style={styles.sectionLabel}>Details</div>
      <div style={styles.metaGrid}>
        {fields.map(({ label, value }) => value ? (
          <div key={label} style={styles.metaRow}>
            <span style={styles.metaLabel}>{label}</span>
            <span style={styles.metaValue}>{value}</span>
          </div>
        ) : null)}
      </div>
    </div>
  )
}

function getFields(meta, sourceType) {
  switch (sourceType) {
    case 'jira':
      return [
        { label: 'Ticket ID', value: meta.ticket_id },
        { label: 'Priority',  value: meta.priority },
        { label: 'Status',    value: meta.status },
        { label: 'Assignee',  value: meta.assignee },
        { label: 'Created',   value: meta.created_date },
        { label: 'Labels',    value: meta.labels },
      ]
    case 'confluence':
      return [
        { label: 'Doc ID',  value: meta.doc_id },
        { label: 'Owner',   value: meta.owner },
        { label: 'Created', value: meta.created_date },
        { label: 'Tags',    value: meta.tags },
      ]
    case 'logs':
      return [
        { label: 'Log ID',         value: meta.log_id },
        { label: 'Service',        value: meta.service },
        { label: 'Severity',       value: meta.severity },
        { label: 'Timestamp',      value: meta.timestamp },
        { label: 'Correlation ID', value: meta.correlation_id },
      ]
    case 'transcript':
      return [
        { label: 'Meeting',      value: meta.meeting_title },
        { label: 'Date',         value: meta.date },
        { label: 'Participants', value: meta.participants },
      ]
    case 'chat':
      return [
        { label: 'Channel',   value: meta.channel },
        { label: 'Sender',    value: meta.sender },
        { label: 'Timestamp', value: meta.timestamp },
      ]
    case 'email':
      return [
        { label: 'Subject', value: meta.subject },
        { label: 'From',    value: meta.sender },
        { label: 'To',      value: meta.recipients },
        { label: 'Date',    value: meta.date },
      ]
    case 'kt_session':
      return [
        { label: 'Session ID', value: meta.session_id },
        { label: 'Presenter',  value: meta.presenter?.split('@')[0] },
        { label: 'Date',       value: meta.date },
        { label: 'Timestamp',  value: meta.segment_timestamp },
        { label: 'Topic',      value: meta.segment_topic },
        { label: 'Duration',   value: meta.duration_minutes ? `${meta.duration_minutes} min` : null },
      ]
    default:
      return []
  }
}

/* ── Styles ──────────────────────────────────────────────────────── */
const styles = {
  overlay: {
    position: 'fixed', inset: 0, zIndex: 1000,
    background: 'rgba(0,0,0,0.8)',
    display: 'flex', alignItems: 'center', justifyContent: 'center',
    padding: 20,
  },
  modal: {
    background: 'var(--bg-card)',
    border: '1px solid var(--border-light)',
    borderRadius: 14,
    width: '100%',
    maxHeight: '90vh',
    display: 'flex', flexDirection: 'column',
    boxShadow: 'var(--shadow-md)',
    overflow: 'hidden',
  },
  modalHeader: {
    display: 'flex', justifyContent: 'space-between', alignItems: 'center',
    padding: '14px 20px',
    background: 'rgba(255,255,255,0.02)',
    flexShrink: 0,
  },
  headerLeft: { display: 'flex', alignItems: 'center', gap: 10 },
  typeBadge: {
    display: 'inline-flex', alignItems: 'center', gap: 5,
    padding: '4px 12px', borderRadius: 20,
    color: '#fff', fontSize: 12, fontWeight: 600,
  },
  scoreTag: {
    fontSize: 11, color: 'var(--text-muted)',
    background: 'rgba(255,255,255,0.06)', padding: '3px 8px', borderRadius: 20,
  },
  closeBtn: {
    background: 'rgba(255,255,255,0.06)', border: '1px solid var(--border)',
    color: 'var(--text-secondary)', cursor: 'pointer',
    width: 30, height: 30, borderRadius: 8,
    display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 12,
  },
  modalBody: {
    padding: '18px 20px', overflowY: 'auto', flex: 1,
    display: 'flex', flexDirection: 'column', gap: 14,
  },
  title: { fontSize: 15, fontWeight: 700, color: 'var(--text-primary)', lineHeight: 1.4 },
  sectionLabel: {
    fontSize: 11, fontWeight: 600, color: 'var(--text-muted)',
    textTransform: 'uppercase', letterSpacing: '0.6px', marginBottom: 8,
  },

  /* ── Repo file ── */
  fileStrip: {
    display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center',
    background: 'rgba(249,115,22,0.06)', border: '1px solid rgba(249,115,22,0.2)',
    borderRadius: 8, padding: '8px 12px', fontSize: 11,
  },
  fileStripItem: { display: 'flex', alignItems: 'center', gap: 4, color: 'var(--text-secondary)' },
  fileStripLabel: { color: 'var(--text-muted)', fontWeight: 600 },
  fileStripDivider: { color: 'var(--text-muted)', opacity: 0.4 },
  commitBadge: {
    fontFamily: 'monospace', background: 'rgba(255,255,255,0.08)',
    padding: '1px 6px', borderRadius: 4, fontSize: 11,
  },
  issueBadge: {
    background: 'rgba(0,82,204,0.15)', color: '#60a5fa',
    padding: '2px 8px', borderRadius: 20, fontSize: 11, fontWeight: 600,
  },
  repoDescription: {
    fontSize: 12, color: 'var(--text-secondary)',
    lineHeight: 1.5, margin: 0,
    padding: '8px 12px',
    background: 'rgba(255,255,255,0.02)',
    borderRadius: 6, border: '1px solid var(--border)',
  },
  codeSection: {
    border: '1px solid var(--border)', borderRadius: 8, overflow: 'hidden',
    fontFamily: "'Fira Code', 'Consolas', 'Monaco', monospace",
  },
  codeHeader: {
    display: 'flex', justifyContent: 'space-between', alignItems: 'center',
    padding: '7px 14px',
    background: 'rgba(249,115,22,0.08)',
    borderBottom: '1px solid var(--border)',
  },
  codeFilePath: { fontSize: 11, color: '#f97316', fontWeight: 600 },
  codeLineCount: { fontSize: 10, color: 'var(--text-muted)' },
  codeBody: {
    display: 'flex', maxHeight: 420, overflowY: 'auto',
    background: 'rgba(0,0,0,0.35)',
  },
  lineNumbers: {
    display: 'flex', flexDirection: 'column', alignItems: 'flex-end',
    padding: '12px 10px', minWidth: 40,
    background: 'rgba(0,0,0,0.2)',
    borderRight: '1px solid var(--border)',
    userSelect: 'none',
    gap: 0,
  },
  lineNum: {
    fontSize: 11, color: 'var(--text-muted)', lineHeight: '1.6em',
    display: 'block',
  },
  codeText: {
    flex: 1, margin: 0, padding: '12px 14px',
    fontSize: 12, color: '#e2e8f0',
    lineHeight: '1.6em', whiteSpace: 'pre', overflowX: 'auto',
    fontFamily: 'inherit',
  },

  /* ── Pull request ── */
  prStrip: {
    display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap',
  },
  prStatusBadge: {
    fontSize: 12, fontWeight: 700, padding: '4px 12px', borderRadius: 20,
  },
  prMeta: { fontSize: 12, color: 'var(--text-secondary)' },
  prInfoRow: {
    display: 'flex', gap: 16, flexWrap: 'wrap',
    background: 'rgba(168,85,247,0.05)',
    border: '1px solid rgba(168,85,247,0.15)',
    borderRadius: 8, padding: '10px 14px',
  },
  prInfoItem: { display: 'flex', flexDirection: 'column', gap: 2 },
  prInfoLabel: { fontSize: 10, color: 'var(--text-muted)', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.5px' },
  prInfoValue: { fontSize: 12, color: 'var(--text-secondary)' },
  prDescSection: {},
  prDescBox: {
    background: 'rgba(0,0,0,0.2)', border: '1px solid var(--border)',
    borderRadius: 8, padding: 14, maxHeight: 220, overflowY: 'auto',
  },
  prDescText: {
    fontSize: 12, color: 'var(--text-secondary)',
    lineHeight: 1.6, whiteSpace: 'pre-wrap', fontFamily: 'inherit', margin: 0,
  },
  reviewSection: {},
  reviewThread: { display: 'flex', flexDirection: 'column', gap: 8 },
  reviewComment: {
    background: 'rgba(255,255,255,0.03)',
    border: '1px solid var(--border)', borderRadius: 8, overflow: 'hidden',
  },
  commentHeader: {
    display: 'flex', alignItems: 'center', gap: 10,
    padding: '8px 12px',
    background: 'rgba(255,255,255,0.02)',
    borderBottom: '1px solid var(--border)',
  },
  commentAvatar: {
    width: 26, height: 26, borderRadius: '50%',
    background: 'rgba(168,85,247,0.25)', color: '#c084fc',
    fontSize: 11, fontWeight: 700,
    display: 'flex', alignItems: 'center', justifyContent: 'center',
    flexShrink: 0,
  },
  commentMeta: { flex: 1, display: 'flex', flexDirection: 'column', gap: 1 },
  commentAuthor: { fontSize: 12, fontWeight: 600, color: 'var(--text-primary)' },
  commentLocation: { fontSize: 10, color: 'var(--text-muted)' },
  commentFile: {
    fontFamily: 'monospace', background: 'rgba(255,255,255,0.08)',
    padding: '1px 4px', borderRadius: 3, fontSize: 10,
  },
  resolvedBadge: {
    fontSize: 10, fontWeight: 600, padding: '2px 8px', borderRadius: 20, flexShrink: 0,
  },
  commentBody: {
    padding: '10px 12px', fontSize: 12,
    color: 'var(--text-secondary)', lineHeight: 1.5,
  },

  /* ── KT Session ── */
  ktWatchBar: {
    display: 'flex', alignItems: 'center', justifyContent: 'space-between',
    flexWrap: 'wrap', gap: 10,
    background: 'rgba(14,165,233,0.08)',
    border: '1px solid rgba(14,165,233,0.25)',
    borderRadius: 10, padding: '10px 16px',
  },
  ktWatchLabel: {
    fontSize: 13, fontWeight: 600, color: 'var(--text-primary)',
    flex: 1,
  },
  ktWatchBtn: {
    display: 'inline-flex', alignItems: 'center', gap: 6,
    background: '#0ea5e9', color: '#fff',
    fontSize: 12, fontWeight: 700,
    padding: '7px 16px', borderRadius: 8,
    textDecoration: 'none', flexShrink: 0,
    transition: 'background 0.15s',
  },

  /* ── Generic ── */
  metaSection: {},
  metaGrid: {
    background: 'rgba(255,255,255,0.03)', border: '1px solid var(--border)',
    borderRadius: 8, overflow: 'hidden',
  },
  metaRow: {
    display: 'flex', borderBottom: '1px solid var(--border)',
  },
  metaLabel: {
    width: 130, padding: '8px 12px',
    fontSize: 11, color: 'var(--text-muted)', fontWeight: 500,
    background: 'rgba(255,255,255,0.02)', flexShrink: 0,
  },
  metaValue: {
    flex: 1, padding: '8px 12px',
    fontSize: 12, color: 'var(--text-primary)', wordBreak: 'break-word',
  },
  contentSection: {},
  contentBox: {
    background: 'rgba(0,0,0,0.25)', border: '1px solid var(--border)',
    borderRadius: 8, padding: 14, maxHeight: 300, overflowY: 'auto',
  },
  contentText: {
    fontSize: 12, color: 'var(--text-secondary)',
    lineHeight: 1.6, whiteSpace: 'pre-wrap', fontFamily: 'inherit', margin: 0,
  },
}
