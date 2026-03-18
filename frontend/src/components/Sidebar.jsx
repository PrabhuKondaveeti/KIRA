/**
 * KIRA Sidebar — source filters, system status, and actions.
 * Glassmorphism edition — frosted glass panel with gradient accents.
 */
import React, { useState, useEffect } from 'react'
import {
  Ticket, FileText, Terminal, Mic, MessageSquare,
  Mail, Code2, GitPullRequest, Video,
  RefreshCw, Trash2, Activity
} from 'lucide-react'
import { getHealth, triggerIngestion } from '../utils/api'

const SOURCE_CONFIG = [
  { id: 'jira',         label: 'Jira',            Icon: Ticket,          color: '#3b82f6' },
  { id: 'confluence',   label: 'Confluence',       Icon: FileText,        color: '#60a5fa' },
  { id: 'logs',         label: 'System Logs',      Icon: Terminal,        color: '#f87171' },
  { id: 'transcript',   label: 'Meetings',         Icon: Mic,             color: '#a78bfa' },
  { id: 'chat',         label: 'Chat',             Icon: MessageSquare,   color: '#22d3ee' },
  { id: 'email',        label: 'Email',            Icon: Mail,            color: '#34d399' },
  { id: 'repository',   label: 'Code Repos',       Icon: Code2,           color: '#fb923c' },
  { id: 'pull_request', label: 'Pull Requests',    Icon: GitPullRequest,  color: '#c084fc' },
  { id: 'kt_session',   label: 'KT Sessions',      Icon: Video,           color: '#38bdf8' },
]

export default function Sidebar({
  activeFilters,
  onToggleFilter,
  onClearFilters,
  onClearChat,
  lastQuery,
  onSendMessage,
  isLoading,
}) {
  const [health, setHealth]       = useState(null)
  const [ingesting, setIngesting] = useState(false)
  const [ingestMsg, setIngestMsg] = useState(null)

  useEffect(() => {
    fetchHealth()
    const interval = setInterval(fetchHealth, 30000)
    return () => clearInterval(interval)
  }, [])

  async function fetchHealth() {
    try {
      const data = await getHealth()
      setHealth(data)
    } catch {
      setHealth(null)
    }
  }

  async function handleIngest() {
    setIngesting(true)
    setIngestMsg(null)
    try {
      const result = await triggerIngestion(false)
      setIngestMsg(`✓ Indexed ${result.total_chunks} chunks`)
      fetchHealth()
    } catch {
      setIngestMsg('✗ Ingestion failed')
    } finally {
      setIngesting(false)
      setTimeout(() => setIngestMsg(null), 4000)
    }
  }

  function handleReSearch() {
    if (lastQuery && !isLoading) {
      onSendMessage(lastQuery)
    }
  }

  const isFiltered   = activeFilters.length > 0
  const canReSearch  = isFiltered && !!lastQuery && !isLoading
  const activeLabels = SOURCE_CONFIG
    .filter(s => activeFilters.includes(s.id))
    .map(s => s.label)

  return (
    <aside style={styles.sidebar}>

      {/* ── Logo / Brand ─────────────────────────────────────── */}
      <div style={styles.brand}>
        <div style={styles.logoWrap}>
          <div style={styles.logoGlow} />
          <div style={styles.logoCircle}>
            <span style={styles.logoText}>K</span>
          </div>
        </div>
        <div>
          <div style={styles.brandName}>
            <span className="gradient-text">KIRA</span>
          </div>
          <div style={styles.brandSub}>Knowledge Assistant</div>
        </div>
      </div>

      <div style={styles.divider} />

      {/* ── Source Filters ───────────────────────────────────── */}
      <div style={styles.section}>
        <div style={styles.sectionHeader}>
          <span>Search Scope</span>
          {isFiltered && (
            <button style={styles.clearBtn} onClick={onClearFilters}>
              Reset
            </button>
          )}
        </div>

        <div style={styles.hint}>
          {isFiltered
            ? `${activeFilters.length} of ${SOURCE_CONFIG.length} sources active`
            : 'All sources active — click to filter'}
        </div>

        <div style={styles.sourceList}>
          {SOURCE_CONFIG.map((src) => {
            const selected = activeFilters.includes(src.id)
            const excluded = isFiltered && !selected
            return (
              <button
                key={src.id}
                className={selected ? 'source-btn-active' : ''}
                style={{
                  ...styles.sourceBtn,
                  opacity:     excluded ? 0.28 : 1,
                  borderColor: selected ? src.color + '50' : 'transparent',
                  background:  selected
                    ? `linear-gradient(135deg, ${src.color}15, ${src.color}06)`
                    : 'transparent',
                  '--src-color': src.color,
                }}
                onClick={() => onToggleFilter(src.id)}
                title={selected ? `Remove ${src.label}` : `Add ${src.label}`}
              >
                {/* SVG icon */}
                <src.Icon
                  size={14}
                  style={{
                    color: selected ? src.color : 'var(--text-muted)',
                    flexShrink: 0,
                    transition: 'color 0.2s',
                    filter: selected ? `drop-shadow(0 0 4px ${src.color})` : 'none',
                  }}
                />
                <span style={{
                  ...styles.sourceLabel,
                  color: selected ? 'var(--text-primary)' : 'var(--text-secondary)',
                }}>
                  {src.label}
                </span>
                {/* Pulsing active dot */}
                {selected && (
                  <span
                    className="pulse-dot"
                    style={{ background: src.color, color: src.color }}
                  />
                )}
              </button>
            )
          })}
        </div>

        {/* Active filter banner */}
        {isFiltered && (
          <div style={styles.filterBanner}>
            <div style={styles.filterBannerTitle}>🔍 Filtered</div>
            <div style={styles.filterBannerSources}>{activeLabels.join(' · ')}</div>
          </div>
        )}

        {/* Re-search button */}
        {canReSearch && (
          <button style={styles.reSearchBtn} onClick={handleReSearch}>
            <span style={styles.reSearchIcon}>↺</span>
            <div style={styles.reSearchText}>
              <div style={styles.reSearchLabel}>Re-search with filter</div>
              <div style={styles.reSearchQuery}>"{lastQuery.slice(0, 38)}{lastQuery.length > 38 ? '…' : ''}"</div>
            </div>
          </button>
        )}

        {isLoading && isFiltered && lastQuery && (
          <div style={styles.searchingNote}>⏳ Searching…</div>
        )}
      </div>

      <div style={styles.divider} />

      {/* ── System Status ────────────────────────────────────── */}
      <div style={styles.section}>
        <div style={styles.sectionHeader}>
          <span style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
            <Activity size={10} style={{ color: health?.status === 'ok' ? '#34d399' : 'var(--text-muted)' }} />
            System Status
          </span>
        </div>
        {health ? (
          <div style={styles.statusCard}>
            <StatusRow
              label="Status"
              value={health.status === 'ok' ? '● Online' : '● Not Indexed'}
              valueColor={health.status === 'ok' ? '#34d399' : '#fbbf24'}
            />
            <StatusRow label="Chunks" value={health.vector_store_count?.toLocaleString()} />
            <StatusRow label="LLM" value={health.llm_provider} />
            <StatusRow label="Embeddings" value={health.embedding_model?.split('/').pop()} />
          </div>
        ) : (
          <div style={{ ...styles.statusCard, color: 'var(--text-muted)', fontSize: 12 }}>
            Backend not reachable
          </div>
        )}
      </div>

      <div style={{ flex: 1 }} />

      {/* ── Actions ──────────────────────────────────────────── */}
      <div style={styles.actions}>
        {ingestMsg && <div style={styles.ingestMsg}>{ingestMsg}</div>}
        <button
          style={{ ...styles.actionBtn, opacity: ingesting ? 0.6 : 1 }}
          onClick={handleIngest}
          disabled={ingesting}
        >
          <RefreshCw size={12} style={{ animation: ingesting ? 'spin 1s linear infinite' : 'none' }} />
          {ingesting ? 'Indexing…' : 'Re-Index Data'}
        </button>
        <button style={{ ...styles.actionBtn, marginTop: 6 }} onClick={onClearChat}>
          <Trash2 size={12} />
          Clear Chat
        </button>
      </div>

      <div style={styles.footer}>
        KIRA v1.0 · Enterprise AI
      </div>
    </aside>
  )
}

function StatusRow({ label, value, valueColor }) {
  return (
    <div style={styles.statusRow}>
      <span style={styles.statusLabel}>{label}</span>
      <span style={{ ...styles.statusValue, color: valueColor || 'var(--text-primary)' }}>
        {value}
      </span>
    </div>
  )
}

const styles = {
  sidebar: {
    width: 'var(--sidebar-width)',
    minWidth: 'var(--sidebar-width)',
    background: 'var(--bg-sidebar)',
    backdropFilter: 'var(--glass-blur)',
    WebkitBackdropFilter: 'var(--glass-blur)',
    borderRight: '1px solid var(--glass-border)',
    display: 'flex',
    flexDirection: 'column',
    padding: '16px 12px',
    height: '100%',
    overflow: 'hidden',
    position: 'relative',
    zIndex: 2,
  },
  brand: {
    display: 'flex',
    alignItems: 'center',
    gap: 12,
    padding: '4px 4px 12px',
  },
  logoWrap: {
    position: 'relative',
    flexShrink: 0,
  },
  logoGlow: {
    position: 'absolute',
    inset: -4,
    borderRadius: 14,
    background: 'radial-gradient(circle, rgba(226,0,116,0.5) 0%, rgba(168,0,92,0.3) 50%, transparent 70%)',
    filter: 'blur(8px)',
    animation: 'glowPulse 3s ease-in-out infinite',
  },
  logoCircle: {
    width: 38, height: 38,
    borderRadius: 10,
    background: 'linear-gradient(135deg, #E20074, #A8005C)',
    display: 'flex', alignItems: 'center', justifyContent: 'center',
    flexShrink: 0,
    position: 'relative',
    boxShadow: '0 0 0 1px rgba(255,255,255,0.1)',
  },
  logoText: { color: '#fff', fontWeight: 800, fontSize: 20, letterSpacing: '-0.5px' },
  brandName: { fontWeight: 700, fontSize: 17, letterSpacing: '-0.3px' },
  brandSub: { fontSize: 11, color: 'var(--text-muted)', letterSpacing: '0.3px', marginTop: 1 },

  divider: {
    height: 1,
    background: 'linear-gradient(90deg, transparent, var(--glass-border) 30%, var(--glass-border) 70%, transparent)',
    margin: '8px 0',
  },

  section: { padding: '8px 4px' },
  sectionHeader: {
    fontSize: 10, fontWeight: 700, color: 'var(--text-muted)',
    letterSpacing: '1px', textTransform: 'uppercase',
    marginBottom: 6, display: 'flex', justifyContent: 'space-between', alignItems: 'center',
  },
  hint: {
    fontSize: 11, color: 'var(--text-muted)', marginBottom: 8, lineHeight: 1.4,
  },
  clearBtn: {
    background: 'rgba(248,113,113,0.1)',
    border: '1px solid rgba(248,113,113,0.2)',
    color: '#f87171',
    cursor: 'pointer', fontSize: 10, padding: '2px 8px',
    borderRadius: 4, fontWeight: 600,
  },

  sourceList: { display: 'flex', flexDirection: 'column', gap: 2, marginBottom: 8 },
  sourceBtn: {
    display: 'flex', alignItems: 'center', gap: 8,
    padding: '7px 10px', borderRadius: 8,
    border: '1px solid transparent',
    cursor: 'pointer', transition: 'all 0.18s ease',
    color: 'var(--text-secondary)', fontSize: 13,
    textAlign: 'left', width: '100%',
  },
  sourceIcon: { fontSize: 14, flexShrink: 0 },
  sourceLabel: { flex: 1, fontSize: 12.5 },
  checkDot: {
    width: 6, height: 6, borderRadius: '50%', flexShrink: 0,
    boxShadow: '0 0 6px currentColor',
  },

  filterBanner: {
    background: 'rgba(59,130,246,0.07)',
    border: '1px solid rgba(59,130,246,0.2)',
    borderRadius: 8, padding: '8px 10px', marginBottom: 8,
    backdropFilter: 'blur(8px)',
  },
  filterBannerTitle: {
    fontSize: 10, fontWeight: 700, color: '#60a5fa', marginBottom: 3, letterSpacing: '0.5px',
  },
  filterBannerSources: {
    fontSize: 11, color: 'var(--text-primary)', fontWeight: 500, lineHeight: 1.4,
  },

  reSearchBtn: {
    display: 'flex', alignItems: 'flex-start', gap: 8,
    width: '100%', textAlign: 'left',
    background: 'linear-gradient(135deg, rgba(59,130,246,0.12), rgba(139,92,246,0.08))',
    border: '1px solid rgba(59,130,246,0.3)',
    borderRadius: 8, padding: '9px 11px',
    cursor: 'pointer', transition: 'all 0.15s',
    marginBottom: 4,
  },
  reSearchIcon: { fontSize: 16, color: '#60a5fa', flexShrink: 0, fontWeight: 300 },
  reSearchText: { flex: 1, minWidth: 0 },
  reSearchLabel: { fontSize: 11, fontWeight: 700, color: '#93c5fd', marginBottom: 2 },
  reSearchQuery: {
    fontSize: 10, color: 'var(--text-muted)',
    whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis',
  },
  searchingNote: {
    fontSize: 10, color: 'var(--text-muted)', textAlign: 'center', padding: '4px 0',
  },

  statusCard: {
    background: 'rgba(255,255,255,0.02)',
    border: '1px solid var(--glass-border)',
    borderRadius: 10, padding: '10px 12px',
    display: 'flex', flexDirection: 'column', gap: 7,
    backdropFilter: 'blur(8px)',
  },
  statusRow: {
    display: 'flex', justifyContent: 'space-between', alignItems: 'center',
  },
  statusLabel: { fontSize: 11, color: 'var(--text-muted)' },
  statusValue: { fontSize: 11, fontWeight: 500 },

  actions: { padding: '0 4px 8px' },
  actionBtn: {
    width: '100%', padding: '8px 12px',
    background: 'rgba(255,255,255,0.03)',
    border: '1px solid var(--glass-border)',
    borderRadius: 8, color: 'var(--text-secondary)',
    cursor: 'pointer', fontSize: 12, transition: 'all 0.15s',
    display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6,
    backdropFilter: 'blur(8px)',
  },
  ingestMsg: {
    fontSize: 11, color: 'var(--text-secondary)',
    textAlign: 'center', marginBottom: 6, padding: '4px',
    background: 'rgba(255,255,255,0.03)', borderRadius: 4,
  },
  footer: {
    fontSize: 10, color: 'var(--text-muted)',
    textAlign: 'center', padding: '8px 4px 0',
    borderTop: '1px solid var(--glass-border)',
  },
}
