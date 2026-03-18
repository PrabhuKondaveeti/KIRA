/**
 * KIRA App — root component.
 * Composes the sidebar and chat interface into a two-panel enterprise layout.
 */
import React from 'react'
import Sidebar from './components/Sidebar'
import ChatInterface from './components/ChatInterface'
import { useChat } from './hooks/useChat'

export default function App() {
  const {
    messages,
    isLoading,
    activeFilters,
    lastQuery,
    messagesEndRef,
    sendMessage,
    clearChat,
    toggleFilter,
    clearFilters,
    rateMessage,
  } = useChat()

  return (
    <div style={styles.appShell}>
      {/* Animated gradient orb background */}
      <div style={styles.bgLayer} aria-hidden="true">
        <div style={styles.orb1} />
        <div style={styles.orb2} />
        <div style={styles.orb3} />
        <div style={styles.noiseOverlay} />
      </div>

      {/* Scan-line overlay — techy CRT effect */}
      <div className="scan-overlay" aria-hidden="true" />

      {/* Left: Source filter sidebar */}
      <Sidebar
        activeFilters={activeFilters}
        onToggleFilter={toggleFilter}
        onClearFilters={clearFilters}
        onClearChat={clearChat}
        lastQuery={lastQuery}
        onSendMessage={sendMessage}
        isLoading={isLoading}
      />

      {/* Right: Chat panel — full height, no top bar */}
      <main style={styles.main}>
        <ChatInterface
          messages={messages}
          isLoading={isLoading}
          onSendMessage={sendMessage}
          onRateMessage={rateMessage}
          activeFilters={activeFilters}
          messagesEndRef={messagesEndRef}
        />
      </main>
    </div>
  )
}

const styles = {
  appShell: {
    display: 'flex',
    height: '100vh',
    width: '100vw',
    overflow: 'hidden',
    background: 'var(--bg-app)',
    position: 'relative',
  },
  bgLayer: {
    position: 'fixed',
    inset: 0,
    pointerEvents: 'none',
    zIndex: 0,
    overflow: 'hidden',
  },
  orb1: {
    position: 'absolute',
    top: '-10%',
    left: '-5%',
    width: 600,
    height: 600,
    borderRadius: '50%',
    background: 'radial-gradient(circle, rgba(226,0,116,0.18) 0%, rgba(226,0,116,0.06) 40%, transparent 70%)',
    animation: 'floatOrb 18s ease-in-out infinite',
    filter: 'blur(40px)',
  },
  orb2: {
    position: 'absolute',
    bottom: '-15%',
    right: '-8%',
    width: 700,
    height: 700,
    borderRadius: '50%',
    background: 'radial-gradient(circle, rgba(168,0,92,0.16) 0%, rgba(168,0,92,0.05) 40%, transparent 70%)',
    animation: 'floatOrb2 22s ease-in-out infinite',
    filter: 'blur(50px)',
  },
  orb3: {
    position: 'absolute',
    top: '40%',
    left: '35%',
    width: 400,
    height: 400,
    borderRadius: '50%',
    background: 'radial-gradient(circle, rgba(255,61,150,0.08) 0%, transparent 70%)',
    animation: 'floatOrb 28s ease-in-out infinite reverse',
    filter: 'blur(60px)',
  },
  noiseOverlay: {
    position: 'absolute',
    inset: 0,
    background: 'url("data:image/svg+xml,%3Csvg viewBox=\'0 0 200 200\' xmlns=\'http://www.w3.org/2000/svg\'%3E%3Cfilter id=\'n\'%3E%3CfeTurbulence type=\'fractalNoise\' baseFrequency=\'0.65\' numOctaves=\'3\' stitchTiles=\'stitch\'/%3E%3C/filter%3E%3Crect width=\'100%25\' height=\'100%25\' filter=\'url(%23n)\' opacity=\'1\'/%3E%3C/svg%3E")',
    opacity: 0.018,
  },
  main: {
    flex: 1,
    display: 'flex',
    flexDirection: 'column',
    overflow: 'hidden',
    minWidth: 0,
    position: 'relative',
    zIndex: 1,
  },
}
