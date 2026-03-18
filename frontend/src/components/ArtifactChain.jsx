/**
 * ArtifactChain — visualises the cross-source evidence chain:
 * Issue → Logs → Repository Files → Pull Requests
 * Only shown when at least 2 engineering artifact types are present.
 */
import React from 'react'

export default function ArtifactChain({ chain }) {
  if (!chain) return null

  const steps = []

  if (chain.issue_id) {
    steps.push({ icon: '🎫', label: 'Issue', value: chain.issue_id, color: '#0052cc' })
  }
  if (chain.log_count > 0) {
    steps.push({ icon: '🖥️', label: 'Logs', value: `${chain.log_count} event${chain.log_count > 1 ? 's' : ''}`, color: '#e53e3e' })
  }
  if (chain.repo_files?.length > 0) {
    steps.push({
      icon: '💻',
      label: 'Repo Files',
      value: chain.repo_files.map(f => f.split('/').pop()).join(', '),
      color: '#f97316',
    })
  }
  if (chain.pull_requests?.length > 0) {
    steps.push({
      icon: '🔀',
      label: 'Pull Requests',
      value: chain.pull_requests.join(', '),
      color: '#a855f7',
    })
  }

  if (steps.length < 2) return null

  return (
    <div style={styles.container}>
      <div style={styles.label}>🔗 Evidence Chain</div>
      <div style={styles.chain}>
        {steps.map((step, i) => (
          <React.Fragment key={step.label}>
            <div style={styles.node}>
              <div style={{ ...styles.nodeBadge, background: step.color + '20', border: `1px solid ${step.color}55` }}>
                <span style={styles.nodeIcon}>{step.icon}</span>
                <div style={styles.nodeText}>
                  <div style={{ ...styles.nodeLabel, color: step.color }}>{step.label}</div>
                  <div style={styles.nodeValue}>{step.value}</div>
                </div>
              </div>
            </div>
            {i < steps.length - 1 && (
              <div style={styles.arrow}>→</div>
            )}
          </React.Fragment>
        ))}
      </div>
    </div>
  )
}

const styles = {
  container: {
    background: 'rgba(255,255,255,0.02)',
    border: '1px solid var(--border)',
    borderRadius: 10,
    padding: '10px 14px',
  },
  label: {
    fontSize: 11, fontWeight: 600, color: 'var(--text-muted)',
    letterSpacing: '0.6px', textTransform: 'uppercase', marginBottom: 8,
  },
  chain: {
    display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap',
  },
  node: { flexShrink: 0 },
  nodeBadge: {
    display: 'flex', alignItems: 'center', gap: 6,
    padding: '5px 10px', borderRadius: 7,
  },
  nodeIcon: { fontSize: 14 },
  nodeText: {},
  nodeLabel: { fontSize: 10, fontWeight: 700, lineHeight: 1 },
  nodeValue: { fontSize: 11, color: 'var(--text-secondary)', lineHeight: 1.3 },
  arrow: {
    color: 'var(--text-muted)', fontSize: 14, fontWeight: 300,
  },
}
