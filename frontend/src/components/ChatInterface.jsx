/**
 * ChatInterface — the main chat panel. Glassmorphism + techy edition.
 */
import React, { useState, useRef, useEffect, useCallback } from 'react'
import { Search, Zap } from 'lucide-react'
import MessageBubble, { TypingIndicator } from './MessageBubble'
import DefectTableInline from './DefectTableInline'

// Typewriter phrases that cycle on the welcome screen
const TYPEWRITER_PHRASES = [
  'Jira tickets, Confluence docs, and system logs…',
  'meeting transcripts and chat messages…',
  'pull requests, code repos, and KT sessions…',
  'emails, incidents, and runbooks…',
  'your entire engineering knowledge base…',
]

const EXAMPLE_QUERIES = [
  { icon: '🔴', text: "What are the recent high-priority issues related to login failures?" },
  { icon: '📚', text: "Summarize the onboarding documentation steps." },
  { icon: '🖥️', text: "Are there logs or tickets related to timeout errors?" },
  { icon: '🎙️', text: "What did the last meeting say about API failures?" },
  { icon: '💬', text: "Do emails or chat messages mention the deployment issue?" },
  { icon: '✨', text: "Suggest a likely fix based on the issue ticket, logs, and related PR comments." },
]

// Custom hook: cycles through typewriter phrases
function useTypewriter(phrases, typingSpeed = 45, pauseMs = 1800, deleteSpeed = 22) {
  const [displayed, setDisplayed] = useState('')
  const [phraseIdx, setPhraseIdx] = useState(0)
  const [charIdx, setCharIdx] = useState(0)
  const [deleting, setDeleting] = useState(false)

  useEffect(() => {
    const current = phrases[phraseIdx]
    let timer
    if (!deleting && charIdx < current.length) {
      timer = setTimeout(() => setCharIdx(i => i + 1), typingSpeed)
    } else if (!deleting && charIdx === current.length) {
      timer = setTimeout(() => setDeleting(true), pauseMs)
    } else if (deleting && charIdx > 0) {
      timer = setTimeout(() => setCharIdx(i => i - 1), deleteSpeed)
    } else if (deleting && charIdx === 0) {
      setDeleting(false)
      setPhraseIdx(i => (i + 1) % phrases.length)
    }
    setDisplayed(current.slice(0, charIdx))
    return () => clearTimeout(timer)
  }, [charIdx, deleting, phraseIdx, phrases, typingSpeed, pauseMs, deleteSpeed])

  return displayed
}

export default function ChatInterface({ messages, isLoading, onSendMessage, onRateMessage, activeFilters, messagesEndRef }) {
  const [inputValue, setInputValue] = useState('')
  const [inputFocused, setInputFocused] = useState(false)
  const inputRef = useRef(null)
  const typewriterText = useTypewriter(TYPEWRITER_PHRASES)

  useEffect(() => { inputRef.current?.focus() }, [])

  const handleSubmit = (e) => {
    e?.preventDefault()
    if (inputValue.trim() && !isLoading) {
      onSendMessage(inputValue.trim())
      setInputValue('')
    }
  }

  const handleKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      handleSubmit()
    }
  }

  const isEmpty = messages.length === 0

  return (
    <div style={styles.container}>
      {/* Header bar — glass */}
      <div style={styles.header}>
        <div style={styles.headerLeft}>
          <div style={styles.headerLogoWrap}>
            <div style={styles.headerLogoGlow} />
            <div style={styles.headerLogo}>K</div>
          </div>
          <div>
            <div style={styles.headerTitle}>
              <span className="gradient-text">KIRA</span>
            </div>
            <div style={styles.headerSub}>
              {isLoading
                ? <><span style={styles.onlineDot} />Searching knowledge sources…</>
                : <><span style={{ ...styles.onlineDot, background: '#34d399' }} />Ready · Ask me anything</>}
            </div>
          </div>
        </div>
        {activeFilters.length > 0 && (
          <div style={styles.filterBadge}>
            ⚡ {activeFilters.length} filter{activeFilters.length > 1 ? 's' : ''} active
          </div>
        )}
      </div>

      {/* Messages area */}
      <div style={styles.messagesArea}>
        {isEmpty ? (
          <WelcomeScreen onExample={(q) => onSendMessage(q)} typewriterText={typewriterText} />
        ) : (
          <div style={styles.messageList}>
            {messages.map((msg) => (
              msg.role === 'defect_table' ? (
                <div key={msg.id} style={styles.defectTableMsg}>
                  <div style={styles.defectTableLabel}>KIRA</div>
                  <p style={styles.defectTableCaption}>{msg.content}</p>
                  <DefectTableInline data={msg.defectData} />
                </div>
              ) : (
                <MessageBubble key={msg.id} message={msg} onRate={onRateMessage} />
              )
            ))}
            {isLoading && <TypingIndicator />}
            <div ref={messagesEndRef} />
          </div>
        )}
      </div>

      {/* Input area — glass */}
      <div style={styles.inputArea}>
        {activeFilters.length > 0 && (
          <div style={styles.filterHint}>
            ⚡ Filtering: {activeFilters.map(f => f.charAt(0).toUpperCase() + f.slice(1)).join(', ')}
          </div>
        )}
        {/* Rotating gradient border wrapper — activates on focus */}
        <div className={`rotating-border-wrap${inputFocused ? ' focused' : ''}`}>
          <form style={styles.inputForm} onSubmit={handleSubmit}>
            <Search size={15} style={styles.searchIcon} />
            <textarea
              ref={inputRef}
              value={inputValue}
              onChange={(e) => setInputValue(e.target.value)}
              onKeyDown={handleKeyDown}
              onFocus={() => setInputFocused(true)}
              onBlur={() => setInputFocused(false)}
              placeholder="Ask a question across all your knowledge sources…"
              style={styles.textarea}
              rows={1}
              disabled={isLoading}
            />
            <button
              type="submit"
              disabled={!inputValue.trim() || isLoading}
              style={{
                ...styles.sendBtn,
                opacity: (!inputValue.trim() || isLoading) ? 0.35 : 1,
                boxShadow: inputValue.trim() && !isLoading
                  ? '0 0 20px rgba(226,0,116,0.5)'
                  : 'none',
              }}
            >
              <SendIcon />
            </button>
          </form>
        </div>
        <div style={styles.inputHint}>
          Enter to send · Shift+Enter for new line · Filter by source in sidebar
        </div>
      </div>
    </div>
  )
}

function WelcomeScreen({ onExample, typewriterText }) {
  return (
    <div style={styles.welcome}>
      {/* Centered logo + title */}
      <div style={styles.welcomeLogoWrap}>
        <div style={styles.welcomeLogoGlow} />
        <div style={styles.welcomeLogo}>
          <span style={styles.welcomeLogoText}>K</span>
        </div>
      </div>

      <h1 style={styles.welcomeTitle}>
        Ask <span className="gradient-text">KIRA</span> anything
      </h1>

      {/* Typewriter subtitle */}
      <p style={styles.welcomeDesc}>
        Searching across{' '}
        <span style={styles.typewriterSpan}>
          {typewriterText}
          <span className="typewriter-cursor" />
        </span>
      </p>

      {/* Example cards grid */}
      <div style={styles.exampleSection}>
        <div style={styles.exampleLabel}>Try asking</div>
        <div style={styles.exampleGrid}>
          {EXAMPLE_QUERIES.map((q, i) => (
            <ExampleCard key={i} icon={q.icon} text={q.text} onClick={() => onExample(q.text)} />
          ))}
        </div>
      </div>
    </div>
  )
}

function ExampleCard({ icon, text, onClick }) {
  const [hovered, setHovered] = useState(false)
  return (
    <button
      style={{
        ...styles.exampleBtn,
        background: hovered
          ? 'linear-gradient(135deg, rgba(226,0,116,0.1), rgba(168,0,92,0.06))'
          : 'rgba(255,255,255,0.03)',
        borderColor: hovered ? 'rgba(226,0,116,0.35)' : 'var(--glass-border)',
        transform: hovered ? 'translateY(-1px)' : 'none',
        boxShadow: hovered ? '0 4px 20px rgba(0,0,0,0.3), 0 0 20px rgba(226,0,116,0.08)' : 'none',
      }}
      onClick={onClick}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
    >
      <span style={styles.exampleIcon}>{icon}</span>
      <span style={styles.exampleText}>{text}</span>
      <span style={{ ...styles.exampleArrow, opacity: hovered ? 1 : 0 }}>→</span>
    </button>
  )
}

function SendIcon() {
  return (
    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
      <line x1="22" y1="2" x2="11" y2="13" />
      <polygon points="22 2 15 22 11 13 2 9 22 2" />
    </svg>
  )
}

const styles = {
  container: {
    flex: 1, display: 'flex', flexDirection: 'column',
    height: '100%', overflow: 'hidden',
  },

  // Header
  header: {
    display: 'flex', alignItems: 'center', justifyContent: 'space-between',
    padding: '12px 28px',
    borderBottom: '1px solid var(--glass-border)',
    background: 'rgba(7,11,20,0.6)',
    backdropFilter: 'var(--glass-blur)',
    WebkitBackdropFilter: 'var(--glass-blur)',
    flexShrink: 0,
  },
  headerLeft: { display: 'flex', alignItems: 'center', gap: 12 },
  headerLogoWrap: { position: 'relative', flexShrink: 0 },
  headerLogoGlow: {
    position: 'absolute', inset: -3, borderRadius: 11,
    background: 'radial-gradient(circle, rgba(226,0,116,0.5), rgba(168,0,92,0.3) 60%, transparent)',
    filter: 'blur(6px)',
    animation: 'glowPulse 3s ease-in-out infinite',
  },
  headerLogo: {
    width: 32, height: 32, borderRadius: 9,
    background: 'linear-gradient(135deg, #E20074, #A8005C)',
    display: 'flex', alignItems: 'center', justifyContent: 'center',
    position: 'relative', color: '#fff', fontWeight: 800, fontSize: 16,
    boxShadow: '0 0 0 1px rgba(255,255,255,0.1)',
  },
  headerTitle: { fontWeight: 700, fontSize: 16, letterSpacing: '-0.3px' },
  headerSub: {
    fontSize: 11, color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: 5, marginTop: 1,
  },
  onlineDot: {
    display: 'inline-block', width: 6, height: 6, borderRadius: '50%',
    background: '#E20074',
    boxShadow: '0 0 6px currentColor',
    flexShrink: 0,
  },
  filterBadge: {
    fontSize: 11, background: 'rgba(226,0,116,0.1)',
    border: '1px solid rgba(226,0,116,0.25)',
    color: '#FF3D96', padding: '4px 12px', borderRadius: 20,
    fontWeight: 600, backdropFilter: 'blur(8px)',
  },

  // Messages
  messagesArea: { flex: 1, overflow: 'hidden', position: 'relative' },
  messageList: {
    height: '100%', overflowY: 'auto',
    padding: '24px 28px', display: 'flex', flexDirection: 'column', gap: 18,
  },

  // Input
  inputArea: {
    padding: '16px 28px 20px',
    borderTop: '1px solid var(--glass-border)',
    background: 'rgba(7,11,20,0.7)',
    backdropFilter: 'var(--glass-blur)',
    WebkitBackdropFilter: 'var(--glass-blur)',
    flexShrink: 0,
  },
  filterHint: {
    fontSize: 11, color: '#FF3D96',
    background: 'rgba(226,0,116,0.07)',
    border: '1px solid rgba(226,0,116,0.18)',
    padding: '4px 12px', borderRadius: 20, marginBottom: 10,
    display: 'inline-block', fontWeight: 600,
  },
  inputForm: {
    display: 'flex', gap: 10, alignItems: 'flex-end',
    background: 'rgba(7, 11, 20, 0.9)',
    backdropFilter: 'blur(12px)',
    borderRadius: 13, padding: '10px 10px 10px 14px',
  },
  searchIcon: {
    color: 'var(--text-muted)', flexShrink: 0, marginBottom: 2, marginRight: -2,
  },
  textarea: {
    flex: 1, background: 'none', border: 'none', outline: 'none',
    color: 'var(--text-primary)', fontSize: 14, lineHeight: 1.5,
    resize: 'none', maxHeight: 120, overflowY: 'auto',
    fontFamily: 'inherit',
  },
  sendBtn: {
    width: 38, height: 38, borderRadius: 10, flexShrink: 0,
    background: 'linear-gradient(135deg, #E20074, #A8005C)',
    border: 'none', cursor: 'pointer', color: '#fff',
    display: 'flex', alignItems: 'center', justifyContent: 'center',
    transition: 'opacity 0.2s, box-shadow 0.2s',
  },
  inputHint: {
    fontSize: 10, color: 'var(--text-muted)', marginTop: 8,
    textAlign: 'center', letterSpacing: '0.2px',
  },

  // Defect table msg
  defectTableMsg: { display: 'flex', flexDirection: 'column', maxWidth: '100%' },
  defectTableLabel: {
    fontSize: 10, fontWeight: 700, color: 'var(--text-muted)', marginBottom: 4,
    textTransform: 'uppercase', letterSpacing: '0.08em',
  },
  defectTableCaption: { fontSize: 13, color: 'var(--text-secondary)', margin: '0 0 8px 0' },

  // Welcome — scrollable flex column so logo always visible at top
  welcome: {
    height: '100%', display: 'flex', flexDirection: 'column',
    alignItems: 'center', justifyContent: 'flex-start',
    padding: '28px 28px 24px', textAlign: 'center', overflowY: 'auto',
  },
  welcomeLogoWrap: { position: 'relative', marginBottom: 14, marginTop: 8, flexShrink: 0 },
  welcomeLogoGlow: {
    position: 'absolute', inset: -10, borderRadius: '50%',
    background: 'radial-gradient(circle, rgba(226,0,116,0.45) 0%, rgba(168,0,92,0.25) 40%, transparent 70%)',
    filter: 'blur(12px)',
    animation: 'glowPulse 3s ease-in-out infinite',
  },
  welcomeLogo: {
    width: 52, height: 52,
    background: 'linear-gradient(135deg, #E20074, #A8005C)',
    borderRadius: 16,
    display: 'flex', alignItems: 'center', justifyContent: 'center',
    boxShadow: '0 0 0 1px rgba(255,255,255,0.1)',
    position: 'relative',
  },
  welcomeLogoText: { color: '#fff', fontWeight: 900, fontSize: 24, letterSpacing: '-1px' },
  welcomeTitle: {
    fontSize: 26, fontWeight: 800, color: 'var(--text-primary)',
    marginBottom: 8, letterSpacing: '-0.5px', lineHeight: 1.2, flexShrink: 0,
  },
  welcomeDesc: {
    fontSize: 13, color: 'var(--text-secondary)', maxWidth: 520,
    lineHeight: 1.7, marginBottom: 20, flexShrink: 0,
    minHeight: 24,
  },
  typewriterSpan: {
    color: '#FF7AB8', fontWeight: 500,
  },

  exampleSection: { width: '100%', maxWidth: 700, textAlign: 'left', flexShrink: 0 },
  exampleLabel: {
    fontSize: 10, fontWeight: 700, color: 'var(--text-muted)',
    textTransform: 'uppercase', letterSpacing: '1px', marginBottom: 8,
    textAlign: 'center',
  },
  exampleGrid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(2, 1fr)',
    gap: 7,
  },
  exampleBtn: {
    display: 'flex', alignItems: 'center', gap: 10,
    padding: '11px 14px', borderRadius: 10,
    border: '1px solid var(--glass-border)',
    cursor: 'pointer', textAlign: 'left',
    backdropFilter: 'blur(12px)',
    WebkitBackdropFilter: 'blur(12px)',
    transition: 'all 0.2s ease',
    color: 'var(--text-secondary)', fontSize: 12.5,
  },
  exampleIcon: { fontSize: 15, flexShrink: 0 },
  exampleText: { flex: 1, lineHeight: 1.4 },
  exampleArrow: {
    color: '#FF3D96', fontWeight: 700, flexShrink: 0,
    fontSize: 14, transition: 'opacity 0.15s',
  },
}
