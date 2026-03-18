/**
 * KIRA Defect Report Dashboard
 * Shows all Jira defects from the last N days in a tabular format
 * with summary stat cards at the top.
 */
import React, { useState, useEffect, useCallback } from 'react'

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

const PERIOD_OPTIONS = [7, 14, 30, 60, 90]

// ── Fallback mock data (shown when backend is unavailable) ───────────
const MOCK_DATA = {
  period_days: 30,
  summary: { total: 8, critical: 3, high: 3, medium: 2, low: 0, open: 5, resolved: 3 },
  tickets: [
    { ticket_id: 'AUTH-1042', title: 'Login failure for SSO users after OAuth token expiry',        priority: 'Critical', status: 'In Progress', assignee: 'prabhu.k',   created_date: '2026-03-01', labels: 'authentication,sso,oauth' },
    { ticket_id: 'INFRA-872', title: 'API Gateway timeout errors causing downstream service failures', priority: 'Critical', status: 'Resolved',    assignee: 'prabhu.k',   created_date: '2026-02-28', labels: 'api-gateway,timeout,nginx' },
    { ticket_id: 'SEC-118',   title: 'Security audit: exposed API keys in public repository',        priority: 'Critical', status: 'Resolved',    assignee: 'james.kim',   created_date: '2026-02-25', labels: 'security,api-keys,audit' },
    { ticket_id: 'AUTH-1055', title: 'Intermittent login failures on mobile clients v3.2.1',         priority: 'High',     status: 'Open',        assignee: 'marco.rossi', created_date: '2026-03-03', labels: 'mobile,login-failure,jwt' },
    { ticket_id: 'DEPLOY-203',title: 'Deployment pipeline failing on staging environment',           priority: 'High',     status: 'Resolved',    assignee: 'sofia.patel', created_date: '2026-03-04', labels: 'deployment,ci-cd,staging' },
    { ticket_id: 'INFRA-901', title: 'Memory leak in recommendation-service container',              priority: 'High',     status: 'In Progress', assignee: 'lei.zhang',   created_date: '2026-03-05', labels: 'memory-leak,docker,k8s' },
    { ticket_id: 'PERF-391',  title: 'Slow database queries on user profile endpoint',               priority: 'Medium',   status: 'In Progress', assignee: 'prabhu.k',  created_date: '2026-03-02', labels: 'performance,database,query' },
    { ticket_id: 'ONBOARD-77',title: 'New employee onboarding checklist automation',                 priority: 'Medium',   status: 'Open',        assignee: 'sofia.patel', created_date: '2026-03-01', labels: 'onboarding,automation,hr' },
  ],
}

export default function DefectReport({ onBack }) {
  const [data, setData]         = useState(null)
  const [loading, setLoading]   = useState(true)
  const [error, setError]       = useState(null)
  const [period, setPeriod]     = useState(30)
  const [filter, setFilter]     = useState('All')       // priority filter
  const [statusFilter, setStatusFilter] = useState('All')
  const [search, setSearch]     = useState('')
  const [sortKey, setSortKey]   = useState('priority')
  const [sortDir, setSortDir]   = useState('asc')

  const [usingMock, setUsingMock] = useState(false)

  const fetchData = useCallback(async (days) => {
    setLoading(true)
    setError(null)
    setUsingMock(false)
    try {
      const res = await fetch(`/api/reports/defects?days=${days}`)
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      const json = await res.json()
      // If backend returned 0 tickets, fall back to mock so demo always works
      if (!json.tickets || json.tickets.length === 0) {
        setData(MOCK_DATA)
        setUsingMock(true)
      } else {
        setData(json)
      }
    } catch (e) {
      // Backend not running — use mock data silently for demo
      setData(MOCK_DATA)
      setUsingMock(true)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { fetchData(period) }, [period, fetchData])

  // ── Derived filtered + sorted list ──────────────────────────────
  const visibleTickets = React.useMemo(() => {
    if (!data) return []
    let list = [...data.tickets]

    if (filter !== 'All')
      list = list.filter(t => t.priority === filter)

    if (statusFilter !== 'All')
      list = list.filter(t => t.status === statusFilter)

    if (search.trim())
      list = list.filter(t =>
        t.title.toLowerCase().includes(search.toLowerCase()) ||
        t.ticket_id.toLowerCase().includes(search.toLowerCase()) ||
        t.assignee.toLowerCase().includes(search.toLowerCase())
      )

    const PORDER = { Critical: 0, High: 1, Medium: 2, Low: 3, Unknown: 4 }
    list.sort((a, b) => {
      let va = a[sortKey], vb = b[sortKey]
      if (sortKey === 'priority') { va = PORDER[a.priority] ?? 99; vb = PORDER[b.priority] ?? 99 }
      if (typeof va === 'string') va = va.toLowerCase()
      if (typeof vb === 'string') vb = vb.toLowerCase()
      if (va < vb) return sortDir === 'asc' ? -1 : 1
      if (va > vb) return sortDir === 'asc' ? 1 : -1
      return 0
    })
    return list
  }, [data, filter, statusFilter, search, sortKey, sortDir])

  const handleSort = (key) => {
    if (sortKey === key) setSortDir(d => d === 'asc' ? 'desc' : 'asc')
    else { setSortKey(key); setSortDir('asc') }
  }

  const SortIcon = ({ col }) => {
    if (sortKey !== col) return <span style={{ opacity: 0.3 }}> ↕</span>
    return <span style={{ color: '#3B82F6' }}>{sortDir === 'asc' ? ' ↑' : ' ↓'}</span>
  }

  // ── Render ───────────────────────────────────────────────────────
  return (
    <div style={s.wrap}>

      {/* ── TOP HEADER ── */}
      <div style={s.header}>
        <div style={s.headerLeft}>
          <button onClick={onBack} style={s.backBtn}>← Back to Chat</button>
          <div>
            <h1 style={s.title}>
              🐛 Defect Report
              {usingMock && (
                <span style={s.mockBadge}>● Sample Data</span>
              )}
            </h1>
            <p style={s.subtitle}>Jira tickets from the last
              <select
                value={period}
                onChange={e => setPeriod(Number(e.target.value))}
                style={s.periodSelect}
              >
                {PERIOD_OPTIONS.map(d => (
                  <option key={d} value={d}>{d} days</option>
                ))}
              </select>
            </p>
          </div>
        </div>
        <button onClick={() => fetchData(period)} style={s.refreshBtn}>⟳ Refresh</button>
      </div>

      {loading && (
        <div style={s.center}>
          <div style={s.spinner} />
          <p style={{ color: '#6B7280', marginTop: 12 }}>Loading defects...</p>
        </div>
      )}

      {error && (
        <div style={s.errorBox}>
          ⚠️ Could not load report: {error}
          <br /><small>Make sure the KIRA backend is running.</small>
        </div>
      )}

      {!loading && !error && data && (
        <>
          {/* ── SUMMARY STAT CARDS ── */}
          <div style={s.statsRow}>
            {[
              { label: 'Total',    value: data.summary.total,    bg: '#1E293B', color: '#F8FAFC' },
              { label: 'Critical', value: data.summary.critical, bg: '#FEE2E2', color: '#991B1B' },
              { label: 'High',     value: data.summary.high,     bg: '#FEF3C7', color: '#92400E' },
              { label: 'Medium',   value: data.summary.medium,   bg: '#DBEAFE', color: '#1E40AF' },
              { label: 'Low',      value: data.summary.low,      bg: '#D1FAE5', color: '#065F46' },
              { label: 'Open',     value: data.summary.open,     bg: '#EDE9FE', color: '#5B21B6' },
              { label: 'Resolved', value: data.summary.resolved, bg: '#F0FDF4', color: '#166534' },
            ].map(({ label, value, bg, color }) => (
              <div
                key={label}
                style={{ ...s.statCard, background: bg, cursor: 'pointer' }}
                onClick={() => {
                  if (['Critical','High','Medium','Low'].includes(label))
                    setFilter(f => f === label ? 'All' : label)
                  else if (label === 'Open')
                    setStatusFilter(f => f === 'Open' ? 'All' : 'Open')
                  else if (label === 'Resolved')
                    setStatusFilter(f => f === 'Resolved' ? 'All' : 'Resolved')
                  else { setFilter('All'); setStatusFilter('All') }
                }}
              >
                <span style={{ ...s.statNum, color }}>{value}</span>
                <span style={{ ...s.statLabel, color }}>{label}</span>
              </div>
            ))}
          </div>

          {/* ── FILTERS ROW ── */}
          <div style={s.filtersRow}>
            <input
              placeholder="🔍  Search by title, ID, or assignee..."
              value={search}
              onChange={e => setSearch(e.target.value)}
              style={s.searchInput}
            />
            <div style={s.filterGroup}>
              <span style={s.filterLabel}>Priority:</span>
              {['All', 'Critical', 'High', 'Medium', 'Low'].map(p => (
                <button
                  key={p}
                  onClick={() => setFilter(p)}
                  style={{
                    ...s.filterBtn,
                    background: filter === p ? '#0F2B5B' : '#F1F5F9',
                    color: filter === p ? '#fff' : '#374151',
                  }}
                >{p}</button>
              ))}
            </div>
            <div style={s.filterGroup}>
              <span style={s.filterLabel}>Status:</span>
              {['All', 'Open', 'In Progress', 'Resolved', 'Closed'].map(st => (
                <button
                  key={st}
                  onClick={() => setStatusFilter(st)}
                  style={{
                    ...s.filterBtn,
                    background: statusFilter === st ? '#0F2B5B' : '#F1F5F9',
                    color: statusFilter === st ? '#fff' : '#374151',
                  }}
                >{st}</button>
              ))}
            </div>
          </div>

          {/* ── RESULTS COUNT ── */}
          <div style={s.resultsMeta}>
            Showing <strong>{visibleTickets.length}</strong> of {data.tickets.length} tickets
            {(filter !== 'All' || statusFilter !== 'All' || search) && (
              <button
                onClick={() => { setFilter('All'); setStatusFilter('All'); setSearch('') }}
                style={s.clearFiltersBtn}
              >✕ Clear filters</button>
            )}
          </div>

          {/* ── TABLE ── */}
          {visibleTickets.length === 0 ? (
            <div style={s.emptyState}>
              <p>🎉 No defects match your filters for this period.</p>
            </div>
          ) : (
            <div style={s.tableWrap}>
              <table style={s.table}>
                <thead>
                  <tr style={s.theadRow}>
                    {[
                      { key: 'ticket_id',    label: 'Ticket ID' },
                      { key: 'title',        label: 'Title' },
                      { key: 'priority',     label: 'Priority' },
                      { key: 'status',       label: 'Status' },
                      { key: 'assignee',     label: 'Assignee' },
                      { key: 'created_date', label: 'Created' },
                      { key: 'labels',       label: 'Labels' },
                    ].map(({ key, label }) => (
                      <th
                        key={key}
                        style={s.th}
                        onClick={() => handleSort(key)}
                      >
                        {label}<SortIcon col={key} />
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {visibleTickets.map((ticket, i) => {
                    const ps = PRIORITY_STYLES[ticket.priority] || PRIORITY_STYLES.Unknown
                    const ss = STATUS_STYLES[ticket.status] || { bg: '#F3F4F6', color: '#6B7280' }
                    return (
                      <tr
                        key={ticket.ticket_id}
                        style={{ ...s.tr, background: i % 2 === 0 ? '#FFFFFF' : '#F8FAFC' }}
                      >
                        {/* Ticket ID */}
                        <td style={{ ...s.td, fontWeight: 600, color: '#0F2B5B', whiteSpace: 'nowrap' }}>
                          {ticket.ticket_id}
                        </td>

                        {/* Title */}
                        <td style={{ ...s.td, maxWidth: 320 }}>
                          <span title={ticket.title} style={s.titleCell}>
                            {ticket.title}
                          </span>
                        </td>

                        {/* Priority badge */}
                        <td style={s.td}>
                          <span style={{ ...s.badge, background: ps.bg, color: ps.color }}>
                            <span style={{ ...s.dot, background: ps.dot }} />
                            {ticket.priority}
                          </span>
                        </td>

                        {/* Status badge */}
                        <td style={s.td}>
                          <span style={{ ...s.badge, background: ss.bg, color: ss.color }}>
                            {ticket.status}
                          </span>
                        </td>

                        {/* Assignee */}
                        <td style={{ ...s.td, color: '#374151', fontSize: 13 }}>
                          {ticket.assignee
                            ? ticket.assignee.replace('@acme.com', '')
                            : 'Unassigned'}
                        </td>

                        {/* Date */}
                        <td style={{ ...s.td, color: '#6B7280', fontSize: 13, whiteSpace: 'nowrap' }}>
                          {ticket.created_date}
                        </td>

                        {/* Labels */}
                        <td style={s.td}>
                          <div style={s.labelsWrap}>
                            {(ticket.labels || '').split(',').filter(Boolean).map(l => (
                              <span key={l.trim()} style={s.labelChip}>
                                {l.trim()}
                              </span>
                            ))}
                          </div>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}

          {/* ── FOOTER ── */}
          <div style={s.footer}>
            Data sourced from Jira via KIRA's knowledge base &nbsp;·&nbsp;
            Last refreshed: {new Date().toLocaleTimeString()}
          </div>
        </>
      )}
    </div>
  )
}

// ── Styles ─────────────────────────────────────────────────────────
const s = {
  wrap: {
    display: 'flex', flexDirection: 'column', height: '100vh',
    background: '#F8FAFC', overflowY: 'auto', fontFamily: 'Inter, Calibri, sans-serif',
  },
  header: {
    display: 'flex', alignItems: 'center', justifyContent: 'space-between',
    padding: '16px 24px', background: '#0F2B5B', color: '#fff',
    borderBottom: '3px solid #00B4D8', flexShrink: 0,
  },
  headerLeft: { display: 'flex', alignItems: 'center', gap: 16 },
  backBtn: {
    background: 'rgba(255,255,255,0.15)', color: '#fff', border: '1px solid rgba(255,255,255,0.3)',
    borderRadius: 6, padding: '6px 14px', cursor: 'pointer', fontSize: 13,
  },
  title: { margin: 0, fontSize: 22, fontWeight: 700, color: '#fff', display: 'flex', alignItems: 'center', gap: 10 },
  mockBadge: { fontSize: 11, fontWeight: 600, background: 'rgba(255,200,0,0.2)', color: '#FFD700', border: '1px solid rgba(255,200,0,0.4)', borderRadius: 4, padding: '2px 8px', letterSpacing: '0.04em' },
  subtitle: { margin: '2px 0 0', fontSize: 13, color: '#93C5FD', display: 'flex', alignItems: 'center', gap: 6 },
  periodSelect: {
    marginLeft: 6, background: 'transparent', color: '#93C5FD',
    border: '1px solid rgba(255,255,255,0.3)', borderRadius: 4,
    padding: '2px 6px', fontSize: 13, cursor: 'pointer',
  },
  refreshBtn: {
    background: '#00B4D8', color: '#fff', border: 'none', borderRadius: 6,
    padding: '8px 16px', cursor: 'pointer', fontSize: 13, fontWeight: 600,
  },
  center: { display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', flex: 1, padding: 40 },
  spinner: {
    width: 40, height: 40, border: '4px solid #E2E8F0',
    borderTop: '4px solid #00B4D8', borderRadius: '50%',
    animation: 'spin 0.8s linear infinite',
  },
  errorBox: {
    margin: 24, padding: 20, background: '#FEE2E2', color: '#991B1B',
    borderRadius: 8, border: '1px solid #FECACA',
  },
  statsRow: {
    display: 'flex', gap: 12, padding: '16px 24px', flexShrink: 0, flexWrap: 'wrap',
  },
  statCard: {
    display: 'flex', flexDirection: 'column', alignItems: 'center',
    padding: '12px 20px', borderRadius: 10, minWidth: 80,
    boxShadow: '0 1px 4px rgba(0,0,0,0.08)', transition: 'transform 0.1s',
  },
  statNum:   { fontSize: 28, fontWeight: 800, lineHeight: 1 },
  statLabel: { fontSize: 11, fontWeight: 600, marginTop: 4, textTransform: 'uppercase', letterSpacing: '0.05em' },
  filtersRow: {
    display: 'flex', alignItems: 'center', gap: 12,
    padding: '8px 24px 12px', flexWrap: 'wrap', flexShrink: 0,
    borderBottom: '1px solid #E2E8F0', background: '#fff',
  },
  searchInput: {
    flex: '1 1 200px', padding: '8px 12px', borderRadius: 7, fontSize: 13,
    border: '1.5px solid #E2E8F0', outline: 'none', minWidth: 200,
  },
  filterGroup: { display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' },
  filterLabel: { fontSize: 12, color: '#6B7280', fontWeight: 600, marginRight: 2 },
  filterBtn: {
    padding: '4px 10px', borderRadius: 6, border: 'none',
    cursor: 'pointer', fontSize: 12, fontWeight: 500, transition: 'all 0.15s',
  },
  resultsMeta: {
    padding: '8px 24px', fontSize: 13, color: '#6B7280',
    display: 'flex', alignItems: 'center', gap: 10, flexShrink: 0,
  },
  clearFiltersBtn: {
    background: 'none', border: '1px solid #E2E8F0', borderRadius: 5,
    padding: '2px 8px', cursor: 'pointer', fontSize: 12, color: '#6B7280',
  },
  tableWrap: { overflowX: 'auto', flex: 1, margin: '0 24px 16px', borderRadius: 10, boxShadow: '0 1px 6px rgba(0,0,0,0.07)' },
  table: { width: '100%', borderCollapse: 'collapse', background: '#fff', fontSize: 13 },
  theadRow: { background: '#0F2B5B' },
  th: {
    padding: '11px 14px', textAlign: 'left', fontWeight: 600, fontSize: 12,
    color: '#93C5FD', textTransform: 'uppercase', letterSpacing: '0.04em',
    cursor: 'pointer', userSelect: 'none', whiteSpace: 'nowrap',
  },
  tr:  { borderBottom: '1px solid #F1F5F9', transition: 'background 0.1s' },
  td:  { padding: '10px 14px', verticalAlign: 'middle' },
  titleCell: {
    display: '-webkit-box', WebkitLineClamp: 2,
    WebkitBoxOrient: 'vertical', overflow: 'hidden',
    lineHeight: 1.4, color: '#1E293B',
  },
  badge: {
    display: 'inline-flex', alignItems: 'center', gap: 5,
    padding: '3px 9px', borderRadius: 99, fontSize: 12, fontWeight: 600,
  },
  dot: { width: 7, height: 7, borderRadius: '50%', flexShrink: 0 },
  labelsWrap: { display: 'flex', flexWrap: 'wrap', gap: 4 },
  labelChip: {
    background: '#EFF6FF', color: '#1D4ED8', borderRadius: 4,
    padding: '2px 7px', fontSize: 11, fontWeight: 500,
  },
  emptyState: {
    textAlign: 'center', padding: 60, color: '#6B7280', fontSize: 16,
  },
  footer: {
    padding: '10px 24px', fontSize: 11, color: '#94A3B8',
    borderTop: '1px solid #E2E8F0', background: '#fff', flexShrink: 0,
  },
}
