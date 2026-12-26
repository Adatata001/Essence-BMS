import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import {
  AlertCircle,
  ArrowDownRight,
  ArrowUpRight,
  Briefcase,
  CalendarClock,
  ClipboardCheck,
  Repeat2,
  Sparkles,
  TrendingDown,
  TrendingUp,
  Users,
  Wallet,
} from 'lucide-react'
import { useCollection } from '../lib/useCollection'
import { compactMoney, dateLabel, dateTimeLabel, money } from '../lib/format'
import { csvFilename, downloadCsv } from '../lib/csv'
import { Loader } from '../components/Loader'
import { StatCard } from '../components/StatCard'
import type { Client, Expense, Job, JobPayment, JobStatus, SalaryPayment, StaffMember } from '../lib/types'
import { getTheme } from '../lib/theme'

type Activity = {
  id: string
  title: string
  subtitle: string
  amount: number
  date: string
  type: 'income' | 'expense' | 'payroll'
}

interface SyncRun {
  id: string
  status: string
  rows_seen: number
  rows_upserted: number
  clients_upserted?: number
  message: string | null
  ran_at: string
}

const statusColors: Record<JobStatus, string> = {
  pending: '#f59e0b',
  completed: '#3b82f6',
  rejected: '#e11d48',
  paid: '#10b981',
}

function key(name: string): string {
  return name.trim().toLowerCase().replace(/\s+/g, ' ')
}

const tooltipStyle = {
  borderRadius: 12,
  border: '1px solid #dfe8e6',
  boxShadow: '0 12px 30px rgba(11, 47, 90, 0.12)',
  fontSize: 12,
}

export function DashboardPage() {
  const darkTheme = getTheme() === 'dark'
  const chartTextColor = darkTheme ? '#b7c8da' : '#66788a'
  const chartGridColor = darkTheme ? '#34465c' : '#dbe7f3'
  const chartTooltipStyle = {
    ...tooltipStyle,
    color: darkTheme ? '#e5edf7' : '#102033',
    backgroundColor: darkTheme ? '#111d2c' : '#ffffff',
    borderColor: darkTheme ? '#34465c' : '#dfe8e6',
  }
  const jobs = useCollection<Job>('jobs', 'job_date')
  const payments = useCollection<JobPayment>('job_payments', 'payment_date')
  const expenses = useCollection<Expense>('expenses', 'expense_date')
  const clients = useCollection<Client>('clients', 'client_date')
  const staff = useCollection<StaffMember>('staff', 'start_date')
  const salaryPayments = useCollection<SalaryPayment>('salary_payments', 'payment_date')
  const syncRuns = useCollection<SyncRun>('sync_runs', 'ran_at')

  const paidByJob = useMemo(() => {
    const totals = new Map<string, number>()
    payments.items.forEach((payment) => {
      totals.set(payment.job_id, (totals.get(payment.job_id) ?? 0) + Number(payment.amount))
    })
    return totals
  }, [payments.items])

  const summary = useMemo(() => {
    const revenue = payments.items.reduce((total, payment) => total + Number(payment.amount), 0)
    const outstanding = jobs.items
      .filter((job) => job.status !== 'rejected')
      .reduce((total, job) => total + Math.max(0, Number(job.amount) - (paidByJob.get(job.id) ?? 0)), 0)
    const operatingExpenses = expenses.items.reduce((total, item) => total + Number(item.amount), 0)
    const payroll = salaryPayments.items.reduce((total, item) => total + Number(item.amount), 0)
    const totalExpenses = operatingExpenses + payroll

    const names = new Set<string>()
    ;[
      ...clients.items.map((client) => client.full_name),
      ...jobs.items.map((job) => job.client_name),
    ].forEach((name) => {
      const cleaned = key(name)
      if (cleaned) names.add(cleaned)
    })

    const jobCounts = new Map<string, number>()
    jobs.items.forEach((job) => {
      const cleaned = key(job.client_name)
      if (cleaned) jobCounts.set(cleaned, (jobCounts.get(cleaned) ?? 0) + 1)
    })

    const currentMonth = new Date().toISOString().slice(0, 7)
    return {
      revenue,
      outstanding,
      operatingExpenses,
      payroll,
      totalExpenses,
      netProfit: revenue - totalExpenses,
      paidInFullJobs: jobs.items.filter((job) => Number(job.amount) > 0 && (paidByJob.get(job.id) ?? 0) >= Number(job.amount) - 0.009).length,
      partPaidJobs: jobs.items.filter((job) => (paidByJob.get(job.id) ?? 0) > 0 && (paidByJob.get(job.id) ?? 0) < Number(job.amount) - 0.009).length,
      unpaidJobs: jobs.items.filter((job) => job.status !== 'rejected' && (paidByJob.get(job.id) ?? 0) <= 0 && Number(job.amount) > 0).length,
      paymentMethods: [...payments.items.reduce((totals, payment) => {
        const current = totals.get(payment.payment_method) ?? { amount: 0, count: 0 }
        totals.set(payment.payment_method, { amount: current.amount + Number(payment.amount), count: current.count + 1 })
        return totals
      }, new Map<string, { amount: number; count: number }>())]
        .map(([method, totals]) => ({ method, ...totals }))
        .sort((first, second) => second.amount - first.amount),
      totalCustomers: names.size,
      recurring: [...jobCounts.values()].filter((count) => count > 1).length,
      jobsThisMonth: jobs.items.filter((job) => job.job_date?.startsWith(currentMonth)).length,
      residential: jobs.items.filter((job) => (job.property_type ?? '').toLowerCase() === 'residential').length,
      office: jobs.items.filter((job) => (job.property_type ?? '').toLowerCase() === 'office').length,
      commercial: jobs.items.filter((job) => (job.property_type ?? '').toLowerCase() === 'commercial').length,
    }
  }, [clients.items, expenses.items, jobs.items, paidByJob, payments.items, salaryPayments.items])

  const activity = useMemo<Activity[]>(() => {
    const staffNames = new Map(staff.items.map((member) => [member.id, member.full_name]))
    const paymentActivity: Activity[] = payments.items.map((payment) => {
      const job = jobs.items.find((candidate) => candidate.id === payment.job_id)
      return {
        id: payment.id,
        title: job?.client_name ?? 'Client payment',
        subtitle: `${job?.service_name ?? 'Job payment'} · ${payment.payment_method}`,
        amount: Number(payment.amount),
        date: payment.payment_date,
        type: 'income',
      }
    })
    const expenseActivity: Activity[] = expenses.items.map((item) => ({
      id: item.id,
      title: item.category,
      subtitle: item.notes || 'Operating expense',
      amount: Number(item.amount),
      date: item.expense_date,
      type: 'expense',
    }))
    const payrollActivity: Activity[] = salaryPayments.items.map((item) => ({
      id: item.id,
      title: staffNames.get(item.staff_id) ?? 'Staff payment',
      subtitle: item.period_label || 'Salary payment',
      amount: Number(item.amount),
      date: item.payment_date,
      type: 'payroll',
    }))

    return [...paymentActivity, ...expenseActivity, ...payrollActivity]
      .sort((a, b) => b.date.localeCompare(a.date))
      .slice(0, 6)
  }, [expenses.items, jobs.items, payments.items, salaryPayments.items, staff.items])

  const months = useMemo(() => {
    const result: string[] = []
    const date = new Date()
    date.setDate(1)
    for (let index = 0; index < 6; index += 1) {
      const target = new Date(date.getFullYear(), date.getMonth() + index, 1)
      result.push(`${target.getFullYear()}-${String(target.getMonth() + 1).padStart(2, '0')}`)
    }
    return result
  }, [])

  const chart = useMemo(() => {
    const monthLabel = new Intl.DateTimeFormat('en-NG', { month: 'short' })
    return months.map((month) => {
      const [year, monthNumber] = month.split('-').map(Number)
      const label = monthLabel.format(new Date(year, monthNumber - 1, 1))
      const monthJobs = jobs.items.filter((job) => job.job_date?.startsWith(month))
      const income = payments.items
        .filter((payment) => payment.payment_date?.startsWith(month))
        .reduce((total, payment) => total + Number(payment.amount), 0)
      const cost =
        expenses.items
          .filter((item) => item.expense_date?.startsWith(month))
          .reduce((total, item) => total + Number(item.amount), 0) +
        salaryPayments.items
          .filter((item) => item.payment_date?.startsWith(month))
          .reduce((total, item) => total + Number(item.amount), 0)
      return { month, label, income, cost, count: monthJobs.length }
    })
  }, [expenses.items, jobs.items, months, payments.items, salaryPayments.items])

  const statusData = useMemo(
    () =>
      (['pending', 'completed', 'rejected', 'paid'] as JobStatus[]).map((status) => ({
        name: status,
        value: jobs.items.filter((job) => job.status === status).length,
        color: statusColors[status],
      })),
    [jobs.items],
  )

  const topServices = useMemo(() => {
    const totals = new Map<string, number>()
    payments.items.forEach((payment) => {
      const job = jobs.items.find((candidate) => candidate.id === payment.job_id)
      if (job) {
        totals.set(job.service_name, (totals.get(job.service_name) ?? 0) + Number(payment.amount))
      }
    })
    return [...totals.entries()]
      .map(([name, value]) => ({ name, value }))
      .sort((a, b) => b.value - a.value)
      .slice(0, 5)
  }, [jobs.items, payments.items])

  const customerSpark = useMemo(
    () =>
      chart.map((point) => {
        const names = new Set(
          jobs.items
            .filter((job) => job.job_date?.slice(0, 7) <= point.month)
            .map((job) => key(job.client_name))
            .filter(Boolean),
        )
        return names.size
      }),
    [chart, jobs.items],
  )

  const latestSync = syncRuns.items[0]

  const exportDashboard = () => {
    downloadCsv(csvFilename('essence-dashboard-summary'), [
      ['Metric', 'Value'],
      ['Revenue received', summary.revenue],
      ['Operating expenses', summary.operatingExpenses],
      ['Salary payments', summary.payroll],
      ['Total expenses', summary.totalExpenses],
      ['Net profit', summary.netProfit],
      ['Outstanding job balance', summary.outstanding],
      ['Fully paid jobs', summary.paidInFullJobs],
      ['Part-paid jobs', summary.partPaidJobs],
      ['Unpaid jobs', summary.unpaidJobs],
      ['Total customers', summary.totalCustomers],
      ['Recurring customers', summary.recurring],
      ['Jobs this month', summary.jobsThisMonth],
      ['Residential jobs', summary.residential],
      ['Office jobs', summary.office],
      ['Commercial jobs', summary.commercial],
    ])
  }

  const loading =
    jobs.loading || payments.loading || expenses.loading || clients.loading || staff.loading || salaryPayments.loading

  if (loading) return <Loader label="Building your dashboard" />

  const errors = [jobs.error, payments.error, expenses.error, clients.error, staff.error, salaryPayments.error].filter(
    (value): value is string => Boolean(value),
  )

  return (
    <div className="page-stack">
      {errors.map((error) => (
        <div className="alert alert-error" key={error}>
          <AlertCircle size={17} />
          {error}
        </div>
      ))}

      <div className="dashboard-actions">
        <div>
          <p className="eyebrow">Essence Cleaning Services</p>
          <h2 className="dashboard-title">Business performance</h2>
        </div>
        <button className="button button-export" type="button" onClick={exportDashboard}>
          <Sparkles size={16} /> Export summary CSV
        </button>
      </div>

      <div className="stat-grid stat-grid-six">
        <StatCard label="Payments received" value={money(summary.revenue)} hint="Recorded client payments" icon={<TrendingUp size={20} />} tone="teal" spark={chart.map((point) => point.income)} />
        <StatCard label="Total expenses" value={money(summary.totalExpenses)} hint={`${money(summary.operatingExpenses)} running + ${money(summary.payroll)} salaries`} icon={<TrendingDown size={20} />} tone="rose" spark={chart.map((point) => point.cost)} />
        <StatCard label="Net profit" value={money(summary.netProfit)} hint={summary.netProfit >= 0 ? 'Healthy margin' : 'Costs exceed revenue'} icon={<Wallet size={20} />} tone="blue" spark={chart.map((point) => point.income - point.cost)} />
        <StatCard label="Total customers" value={String(summary.totalCustomers)} hint="Manual and synced records" icon={<Users size={20} />} tone="purple" spark={customerSpark} />
        <StatCard label="Recurring customers" value={String(summary.recurring)} hint="More than one recorded job" icon={<Repeat2 size={20} />} tone="amber" spark={chart.map((point) => point.count)} />
        <StatCard label="Jobs this month" value={String(summary.jobsThisMonth)} hint={`${money(summary.outstanding)} balance due`} icon={<Briefcase size={20} />} tone="teal" spark={chart.map((point) => point.count)} />
      </div>

      <section className="dashboard-hero">
        <div className="hero-glow hero-glow-one" />
        <div className="hero-glow hero-glow-two" />
        <div className="hero-chart">
          <div className="card-header hero-card-header">
            <div>
              <p className="eyebrow">Cashflow intelligence</p>
              <h3>Revenue versus costs</h3>
              <p>Six-month view of money in and money out</p>
            </div>
            <div className="chart-legend">
              <span><i className="legend-dot legend-income" /> Income</span>
              <span><i className="legend-dot legend-cost" /> Costs</span>
            </div>
          </div>
          <div className="hero-area-chart">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={chart} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
                <defs>
                  <linearGradient id="incomeGradient" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#93c5fd" stopOpacity={0.7} />
                    <stop offset="95%" stopColor="#1a5fb4" stopOpacity={0.03} />
                  </linearGradient>
                  <linearGradient id="costGradient" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#fb7185" stopOpacity={0.55} />
                    <stop offset="95%" stopColor="#e11d48" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 6" vertical={false} stroke={chartGridColor} />
                <XAxis dataKey="label" axisLine={false} tickLine={false} tick={{ fill: chartTextColor, fontSize: 11 }} />
                <YAxis axisLine={false} tickLine={false} tick={{ fill: chartTextColor, fontSize: 11 }} tickFormatter={(value: number | string) => compactMoney(Number(value))} />
                <Tooltip formatter={(value) => money(Number(value))} contentStyle={chartTooltipStyle} labelStyle={{ color: darkTheme ? '#e5edf7' : '#102033', fontWeight: 700 }} />
                <Area type="monotone" dataKey="income" stroke="#3b8eea" strokeWidth={3} fill="url(#incomeGradient)" activeDot={{ r: 5, strokeWidth: 2, stroke: '#ffffff' }} />
                <Area type="monotone" dataKey="cost" stroke="#e11d48" strokeWidth={3} fill="url(#costGradient)" activeDot={{ r: 5, strokeWidth: 2, stroke: '#ffffff' }} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="hero-donut">
          <div className="card-header">
            <div>
              <h3>Job pipeline</h3>
              <p>Where every request stands</p>
            </div>
          </div>
          <div className="donut-wrap">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie data={statusData} dataKey="value" nameKey="name" cx="50%" cy="50%" innerRadius={58} outerRadius={88} paddingAngle={5} cornerRadius={7}>
                  {statusData.map((entry) => <Cell key={entry.name} fill={entry.color} />)}
                </Pie>
                <Tooltip contentStyle={chartTooltipStyle} />
              </PieChart>
            </ResponsiveContainer>
            <div className="donut-center">
              <strong>{jobs.items.length}</strong>
              <span>total jobs</span>
            </div>
          </div>
          <div className="donut-legend">
            {statusData.map((status) => (
              <div key={status.name}>
                <span><i style={{ background: status.color }} /> {status.name}</span>
                <strong>{status.value}</strong>
              </div>
            ))}
          </div>
        </div>
      </section>

      <div className="dashboard-grid">
        <section className="card">
          <div className="card-header">
            <div>
              <h3>Top earning services</h3>
              <p>Revenue by service</p>
            </div>
          </div>
          {topServices.length === 0 ? (
            <div className="mini-empty">No completed services yet.</div>
          ) : (
            <div className="service-chart">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={topServices} layout="vertical" margin={{ top: 0, right: 14, left: 6, bottom: 0 }}>
                  <defs>
                    <linearGradient id="serviceGradient" x1="0" y1="0" x2="1" y2="0">
                      <stop offset="0%" stopColor="#1a5fb4" />
                      <stop offset="100%" stopColor="#93c5fd" />
                    </linearGradient>
                  </defs>
                  <CartesianGrid horizontal={false} stroke={chartGridColor} />
                  <XAxis type="number" axisLine={false} tickLine={false} tick={{ fill: chartTextColor, fontSize: 10 }} tickFormatter={(value: number | string) => compactMoney(Number(value))} />
                  <YAxis type="category" dataKey="name" width={122} axisLine={false} tickLine={false} tick={{ fill: chartTextColor, fontSize: 11 }} />
                  <Tooltip formatter={(value) => money(Number(value))} contentStyle={chartTooltipStyle} />
                  <Bar dataKey="value" fill="url(#serviceGradient)" radius={[0, 8, 8, 0]} barSize={18} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </section>

        <section className="card">
          <div className="card-header">
            <div>
              <h3>Recent activity</h3>
              <p>Jobs, running costs and salary payments</p>
            </div>
          </div>
          {activity.length === 0 ? (
            <div className="mini-empty">No activity yet. Add a job to get started.</div>
          ) : (
            <div className="activity-list">
              {activity.map((item) => (
                <div className="activity-row" key={`${item.type}-${item.id}`}>
                  <div className={`activity-icon activity-${item.type}`}>
                    {item.type === 'income' ? <ArrowUpRight size={17} /> : item.type === 'payroll' ? <ClipboardCheck size={17} /> : <ArrowDownRight size={17} />}
                  </div>
                  <div className="activity-info">
                    <strong>{item.title || 'Untitled'}</strong>
                    <span>{item.subtitle}</span>
                  </div>
                  <div className="activity-amount">
                    <strong className={item.type === 'income' ? 'positive' : 'negative'}>
                      {item.type === 'income' ? '+' : '-'}
                      {money(item.amount)}
                    </strong>
                    <span>{dateLabel(item.date)}</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      <div className="dashboard-grid dashboard-grid-bottom">
        <section className="card sheet-card">
          <div className="card-header">
            <div>
              <h3>Google Form sync</h3>
              <p>Runs daily at 12:00 PM WAT or whenever you start a manual sync</p>
            </div>
            <Link to="/settings" className="button button-ghost button-sm">Check sheet</Link>
          </div>
          <div className="sheet-summary">
            <div><span className="sheet-number">{latestSync?.rows_seen ?? 0}</span><span>Rows seen</span></div>
            <div><span className="sheet-number">{latestSync?.rows_upserted ?? 0}</span><span>Rows upserted</span></div>
            <div><span className="sheet-number sheet-sync-time">{dateTimeLabel(latestSync?.ran_at)}</span><span>Last sync</span></div>
          </div>
          {latestSync ? (
            <div className={`alert ${latestSync.status === 'success' ? 'alert-success' : 'alert-warning'}`}>
              <CalendarClock size={17} />
              {latestSync.message || `Sync ${latestSync.status}`}
            </div>
          ) : (
            <div className="alert alert-warning">
              <CalendarClock size={17} />
              No sheet sync has run yet. Check the source tab and set up the server credentials in Settings.
            </div>
          )}
        </section>

        <section className="card payment-dashboard-card">
          <div className="card-header">
            <div>
              <h3>Client payments</h3>
              <p>Received amounts and what is still outstanding</p>
            </div>
            <Link to="/jobs" className="button button-ghost button-sm">View jobs</Link>
          </div>
          <div className="payment-dashboard-summary">
            <div><span>Received</span><strong>{money(summary.revenue)}</strong></div>
            <div><span>Balance due</span><strong>{money(summary.outstanding)}</strong></div>
          </div>
          <div className="payment-job-counts">
            <span><strong>{summary.paidInFullJobs}</strong> paid in full</span>
            <span><strong>{summary.partPaidJobs}</strong> part paid</span>
            <span><strong>{summary.unpaidJobs}</strong> unpaid</span>
          </div>
          <div className="payment-method-list">
            <strong className="payment-method-heading">Payments by method</strong>
            {summary.paymentMethods.length === 0 ? (
              <span className="muted">No payments recorded yet.</span>
            ) : summary.paymentMethods.map((method) => (
              <div className="payment-method-row" key={method.method}>
                <span>{method.method} <small>{method.count} {method.count === 1 ? 'payment' : 'payments'}</small></span>
                <strong>{money(method.amount)}</strong>
              </div>
            ))}
          </div>
        </section>

        <section className="card">
          <div className="card-header">
            <div>
              <h3>Operations snapshot</h3>
              <p>Where the business stands today</p>
            </div>
          </div>
          <div className="snapshot-grid">
            <div><span>Pending jobs</span><strong>{statusData[0].value}</strong></div>
            <div><span>Completed jobs</span><strong>{statusData[1].value}</strong></div>
            <div><span>Rejected jobs</span><strong>{statusData[2].value}</strong></div>
            <div><span>Paid in full</span><strong>{summary.paidInFullJobs}</strong></div>
            <div><span>Residential jobs</span><strong>{summary.residential}</strong></div>
            <div><span>Office jobs</span><strong>{summary.office}</strong></div>
          </div>
          <div className="quick-actions">
            <Link to="/jobs" className="button button-primary button-sm"><Briefcase size={15} /> Record a job</Link>
            <Link to="/expenses" className="button button-secondary button-sm"><Sparkles size={15} /> Add an expense</Link>
          </div>
        </section>
      </div>
    </div>
  )
}
