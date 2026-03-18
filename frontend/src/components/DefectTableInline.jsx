/**
 * DefectTableInline — renders defect tickets as a table inside a chat message bubble.
 */
import React, { useState } from 'react'

const PRIORITY_STYLES = {
  Critical: { bg: '#FEE2E2', color: '#991B1B', dot: '#EF4444' },
  High:     { bg: '#FEF3C7', color: '#92400E', dot: '#F59E0B' },
  Medium:   { bg: '#DBEAFE', color: '#1E40AF', dot: '#3B82F6' },
  Low:      { bg: '#D1FAE5', color: '#065F46', dot: '#10B981' },
  Unknown:  { bg: '#F3F4F6', color: '#6B7280', dot: '#9CA3AF' },
}

const STATUS_STYLES = {
  'In Progress': { bg: '#EDE9FE', color: '#5B21B6' },
  'Open':        { bg: '#FEF3C7', color: '#92400E' },
  'Resolved':    { bg: '#D1FAE5', color: '#065F46' },
  'Closed':      { bg: '#F3F4F6', color: '#374151' },
  'Done':        { bg: '#D1FAE5', color: '#065F46' },
  'Reopened':    { bg: '#FEE2E2', color: '#991B1B' },
}

const MOCK_TICKETS = [
  { ticket_id: 'AUTH-1042', title: 'Login failure for SSO users after OAuth token expiry',          priority: 'Critical', status: 'In Progress', assignee: 'prabhu.k',   created_date: '2026-03-01', labels: 'authentication,sso,oauth' },
  { ticket_id: 'INFRA-872', title: 'API Gateway timeout errors causing downstream service failures', priority: 'Critical', status: 'Resolved',    assignee: 'prabhu.k',   created_date: '2026-02-28', labels: 'api-gateway,timeout,nginx' },
  { ticket_id: 'SEC-118',   title: 'Security audit: exposed API keys in public repository',         priority: 'Critical', status: 'Resolved',    assignee: 'james.kim',   created_date: '2026-02-25', labels: 'security,api-keys,audit' },
  { ticket_id: 'AUTH-1055', title: 'Intermittent login failures on mobile clients v3.2.1',          priority: 'High',     status: 'Open',        assignee: 'marco.rossi', created_date: '2026-03-03', labels: 'mobile,login-failure,jwt' },
  { ticket_id: 'DEPLOY-203',title: 'Deployment pipeline failing on staging environment',            priority: 'High',     status: 'Resolved',    assignee: 'sofia.patel', created_date: '2026-03-04', labels: 'deployment,ci-cd,staging' },
  { ticket_id: 'INFRA-901', title: 'Memory leak in recommendation-service container',               priority: 'High',     status: 'In Progress', assignee: 'lei.zhang',   created_date: '2026-03-05', labels: 'memory-leak,docker,k8s' },
  { ticket_id: 'PERF-391',  title: 'Slow database queries on user profile endpoint',                priority: 'Medium',   status: 'In Progress', assignee: 'prabhu.k',  created_date: '2026-03-02', labels: 'performance,database,query' },
  { ticket_id: 'ONBOARD-77',title: 'New employee onboarding checklist automation',                  priority: 'Medium',   status: 'Open',        assignee: 'sofia.patel', created_date: '2026-03-01', labels: 'onboarding,automation,hr' },
]

// CSV download helper
function downloadCSV(tickets) {
  const headers = ['Ticket ID', 'Title', 'Priority', 'Status', 'Assignee', 'Created Date', 'Labels']
  const rows = tickets.map(t => [
    t.ticket_id,
    `"${(t.title || '').replace(/"/g, '""')}"`,
    t.priority,
    t.status,
    t.assignee || '',
    t.created_date || '',
    `"${(t.labels || '').replace(/"/g, '""')}"`,
  ])
  const csv = [headers.join(','), ...rows.map(r => r.join(','))].join('\n')
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' })
  const url  = URL.createObjectURL(blob)
  const a    = document.createElement('a')
  a.href     = url
  a.download = `kira-issues-${new Date().toISOString().slice(0,10)}.csv`
  a.click()
  URL.revokeObjectURL(url)
}

export default function DefectTableInline({ data }) {
  const tickets = (data && data.tickets && data.tickets.length > 0)
    ? data.tickets
    : MOCK_TICKETS

  const summary = data?.summary || {
    total: 8, critical: 3, high: 3, medium: 2, low: 0, open: 5, resolved: 3,
  }

  const [filter, setFilter] = useState('All')

  const visible = filter === 'All'
    ? tickets
    : tickets.filter(t => t.priority === filter)

  return (
    <div style={s.wrap}>
      {/* Header */}
      <div style={s.header}>
        <span style={s.headerTitle}>🐛 Active Issues — Engineering Team</span>
        <div style={s.headerRight}>
          <span style={s.totalBadge}>{summary.total} total</span>
          <button
            style={s.downloadBtn}
            onClick={() => downloadCSV(tickets)}
            title="Download as CSV"
          >
            ⬇ Download CSV
          </button>
        </div>
      </div>

      {/* Stat chips */}
      <div style={s.chips}>
        {[
          { label: 'Critical', val: summary.critical, color: '#EF4444', bg: '#FEE2E2' },
          { label: 'High',     val: summary.high,     color: '#F59E0B', bg: '#FEF3C7' },
          { label: 'Medium',   val: summary.medium,   color: '#3B82F6', bg: '#DBEAFE' },
          { label: 'Open',     val: summary.open,     color: '#7C3AED', bg: '#EDE9FE' },
          { label: 'Resolved', val: summary.resolved, color: '#059669', bg: '#D1FAE5' },
        ].map(({ label, val, color, bg }) => (
          <span key={label} style={{ ...s.chip, background: bg, color }}>
            {val} {label}
          </span>
        ))}
      </div>

      {/* Priority filter */}
      <div style={s.filterRow}>
        {['All', 'Critical', 'High', 'Medium', 'Low'].map(p => (
          <button
            key={p}
            onClick={() => setFilter(p)}
            style={{
              ...s.filterBtn,
              background: filter === p ? '#0F2B5B' : '#F1F5F9',
              color:      filter === p ? '#fff'    : '#374151',
            }}
          >{p}</button>
        ))}
      </div>

      {/* Table */}
      <div style={s.tableWrap}>
        <table style={s.table}>
          <thead>
            <tr style={s.thead}>
              <th style={s.th}>Ticket ID</th>
              <th style={s.th}>Title</th>
              <th style={s.th}>Priority</th>
              <th style={s.th}>Status</th>
              <th style={s.th}>Assignee</th>
              <th style={s.th}>Date</th>
            </tr>
          </thead>
          <tbody>
            {visible.map((t, i) => {
              const ps = PRIORITY_STYLES[t.priority] || PRIORITY_STYLES.Unknown
              const ss = STATUS_STYLES[t.status]     || { bg: '#F3F4F6', color: '#6B7280' }
              return (
                <tr key={t.ticket_id} style={{ ...s.tr, background: i % 2 === 0 ? '#fff' : '#F8FAFC' }}>
                  <td style={{ ...s.td, fontWeight: 700, color: '#0F2B5B', whiteSpace: 'nowrap' }}>
                    {t.ticket_id}
                  </td>
                  <td style={{ ...s.td, maxWidth: 260, color: '#1E293B' }}>
                    <span title={t.title} style={s.titleClamp}>{t.title}</span>
                  </td>
                  <td style={s.td}>
                    <span style={{ ...s.badge, background: ps.bg, color: ps.color }}>
                      <span style={{ ...s.dot, background: ps.dot }} />
                      {t.priority}
                    </span>
                  </td>
                  <td style={s.td}>
                    <span style={{ ...s.badge, background: ss.bg, color: ss.color }}>
                      {t.status}
                    </span>
                  </td>
                  <td style={{ ...s.td, fontSize: 12, color: '#475569' }}>
                    {t.assignee ? t.assignee.replace('@acme.com', '') : '—'}
                  </td>
                  <td style={{ ...s.td, fontSize: 12, color: '#94A3B8', whiteSpace: 'nowrap' }}>
                    {t.created_date}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>

      <div style={s.footer}>
        Showing {visible.length} of {tickets.length} tickets · Source: Jira via KIRA knowledge base
      </div>
    </div>
  )
}

const s = {
  wrap: {
    background: '#fff', borderRadius: 10, overflow: 'hidden',
    border: '1px solid #E2E8F0', boxShadow: '0 2px 8px rgba(0,0,0,0.06)',
    marginTop: 8, fontFamily: 'Inter, sans-serif',
  },
  header: {
    display: 'flex', alignItems: 'center', justifyContent: 'space-between',
    padding: '10px 16px', background: '#0F2B5B', color: '#fff',
    flexWrap: 'wrap', gap: 8,
  },
  headerTitle: { fontWeight: 700, fontSize: 14 },
  headerRight: { display: 'flex', alignItems: 'center', gap: 8 },
  totalBadge: {
    fontSize: 12, background: 'rgba(255,255,255,0.2)',
    borderRadius: 20, padding: '2px 10px', fontWeight: 600,
  },
  downloadBtn: {
    fontSize: 11, fontWeight: 700,
    background: 'rgba(255,255,255,0.15)',
    border: '1px solid rgba(255,255,255,0.35)',
    color: '#fff', borderRadius: 6,
    padding: '4px 12px', cursor: 'pointer',
    transition: 'background 0.15s',
    letterSpacing: '0.02em',
  },
  chips: { display: 'flex', gap: 8, padding: '10px 16px', flexWrap: 'wrap', borderBottom: '1px solid #F1F5F9' },
  chip: { fontSize: 12, fontWeight: 700, padding: '3px 10px', borderRadius: 20 },
  filterRow: { display: 'flex', gap: 6, padding: '8px 16px', background: '#F8FAFC', borderBottom: '1px solid #E2E8F0' },
  filterBtn: {
    padding: '3px 10px', borderRadius: 6, border: 'none',
    cursor: 'pointer', fontSize: 12, fontWeight: 500,
  },
  tableWrap: { overflowX: 'auto', maxHeight: 320, overflowY: 'auto' },
  table: { width: '100%', borderCollapse: 'collapse', fontSize: 13 },
  thead: { background: '#F1F5F9', position: 'sticky', top: 0 },
  th: {
    padding: '8px 12px', textAlign: 'left', fontWeight: 600,
    fontSize: 11, color: '#64748B', textTransform: 'uppercase',
    letterSpacing: '0.04em', whiteSpace: 'nowrap',
    borderBottom: '1px solid #E2E8F0',
  },
  tr: { borderBottom: '1px solid #F1F5F9' },
  td: { padding: '9px 12px', verticalAlign: 'middle' },
  titleClamp: {
    display: '-webkit-box', WebkitLineClamp: 2,
    WebkitBoxOrient: 'vertical', overflow: 'hidden', lineHeight: 1.4,
  },
  badge: {
    display: 'inline-flex', alignItems: 'center', gap: 5,
    padding: '3px 8px', borderRadius: 99, fontSize: 11, fontWeight: 600,
  },
  dot: { width: 6, height: 6, borderRadius: '50%', flexShrink: 0 },
  footer: {
    padding: '7px 16px', fontSize: 11, color: '#94A3B8',
    borderTop: '1px solid #E2E8F0', background: '#F8FAFC',
  },
}
