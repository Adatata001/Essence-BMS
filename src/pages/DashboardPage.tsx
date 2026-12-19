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
  ClipboardCheck,
  RefreshCw,
  Repeat2,
  Sparkles,
  TrendingDown,
  TrendingUp,
  Users,
  Wallet,
} from 'lucide-react'
import { useCollection } from '../lib/useCollection'
import { useSheets } from '../context/SheetContext'
import { compactMoney, dateLabel, money, todayInput } from '../lib/format'
import { Loader } from '../components/Loader'
import { StatCard } from '../components/StatCard'
import type {
  Client,
  Expense,
  Job,
  JobStatus,
  SalaryPayment,
  StaffMember,
} from '../lib/types'

type UnifiedJob = {
  id: string
  clientName: string
  serviceName: string
  amount: number
  date: string
  status: JobStatus
  cleaningType: string
  propertyType: string
  source: 'manual' | 'sheet'
}

type Activity = {
  id: string
  title: string
  subtitle: string
  amount: number
  date: string
  type: 'income' | 'expense' | 'payroll'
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
  boxShadow: '0 12px 30px rgba(15, 80, 72, 0.12)',
  fontSize: 12,
}

export function DashboardPage() {
  const jobs = useCollection<Job>('jobs', 'job_date')
  const expenses = useCollection<Expense>('expenses', 'expense_date')
  const clients = useCollection<Client>('clients', 'created_at')
  const staff = useCollection<StaffMember>('staff', 'full_name', true)
  const salaryPayments = useCollection<SalaryPayment>('salary_payments', 'payment_date')
  const sheets = useSheets()

  const allJobs = useMemo<UnifiedJob[]>(() => {
    const manual: UnifiedJob[] = jobs.items.map((job) => ({
      id: job.id,
      clientName: job.client_name,
      serviceName: job.service_name,
      amount: Number(job.amount),
      date: job.job_date,
      status: job.status,
      cleaningType: job.cleaning_type ?? '',
      propertyType: job.property_type ?? '',
      source: 'manual',
    }))

    const form: UnifiedJob[] = sheets.responses
      .filter((response) => response.name || response.serviceName)
      .map((response) => ({
        id: `sheet-${response.rowId}`,
        clientName: response.name || 'Form respondent',
        serviceName: response.serviceName || response.cleaningType || 'Cleaning Service',
        amount: Number(response.amount),
        date: response.date || todayInput(),
        status: response.status,
        cleaningType: response.cleaningType,
        propertyType: response.propertyType,
        source: 'sheet',
      }))

    return [...manual, ...form]
  }, [jobs.items, sheets.responses])

  const summary = useMemo(() => {
    const revenue = allJobs
      .filter((job) => job.status === 'paid' || job.status === 'completed')
      .reduce((total, job) => total + job.amount, 0)
    const outstanding = allJobs
      .filter((job) => job.status === 'pending')
      .reduce((total, job) => total + job.amount, 0)
    const operatingExpenses = expenses.items.reduce((total, item) => total + Number(item.amount), 0)
    const payroll = salaryPayments.items.reduce((total, item) => total + Number(item.amount), 0)
    const totalExpenses = operatingExpenses + payroll

    const names = new Set<string>()
    ;[
      ...clients.items.map((client) => client.full_name),
      ...sheets.clients.map((client) => client.name),
      ...allJobs.map((job) => job.clientName),
    ].forEach((name) => {
      const cleaned = key(name)
      if (cleaned) names.add(cleaned)
    })

    const jobCounts = new Map<string, number>()
    allJobs.forEach((job) => {
      const cleaned = key(job.clientName)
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
      totalCustomers: names.size,
      recurring: [...jobCounts.values()].filter((count) => count > 1).length,
      jobsThisMonth: allJobs.filter((job) => job.date?.startsWith(currentMonth)).length,
      residential: allJobs.filter((job) => job.propertyType.toLowerCase() === 'residential').length,
      business: allJobs.filter((job) => job.propertyType.toLowerCase() === 'business').length,
    }
  }, [allJobs, clients.items, expenses.items, salaryPayments.items, sheets.clients])

  const activity = useMemo<Activity[]>(() => {
    const staffNames = new Map(staff.items.map((member) => [member.id, member.full_name]))
    const jobActivity: Activity[] = allJobs.map((job) => ({
      id: job.id,
      title: job.clientName,
      subtitle: `${job.serviceName} - ${job.status}`,
      amount: job.amount,
      date: job.date,
      type: 'income',
    }))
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

    return [...jobActivity, ...expenseActivity, ...payrollActivity]
      .sort((a, b) => b.date.localeCompare(a.date))
      .slice(0, 6)
  }, [allJobs, expenses.items, salaryPayments.items, staff.items])

  const months = useMemo(() => {
    const result: string[] = []
    const date = new Date()
    date.setDate(1)
    for (let index = 5; index >= 0; index -= 1) {
      const target = new Date(date.getFullYear(), date.getMonth() - index, 1)
      result.push(target.toISOString().slice(0, 7))
    }
    return result
  }, [])

  const chart = useMemo(() => {
    const monthLabel = new Intl.DateTimeFormat('en-NG', { month: 'short' })
    return months.map((month) => {
      const [year, monthNumber] = month.split('-').map(Number)
      const label = monthLabel.format(new Date(year, monthNumber - 1, 1))
      const monthJobs = allJobs.filter((job) => job.date?.startsWith(month))
      const income = monthJobs
        .filter((job) => job.status === 'paid' || job.status === 'completed')
        .reduce((total, job) => total + job.amount, 0)
      const cost =
        expenses.items
          .filter((item) => item.expense_date?.startsWith(month))
          .reduce((total, item) => total + Number(item.amount), 0) +
        salaryPayments.items
          .filter((item) => item.payment_date?.startsWith(month))
          .reduce((total, item) => total + Number(item.amount), 0)
      return { month, label, income, cost, count: monthJobs.length }
    })
  }, [allJobs, expenses.items, months, salaryPayments.items])

  const statusData = useMemo(
    () =>
      (['pending', 'completed', 'rejected', 'paid'] as JobStatus[]).map((status) => ({
        name: status,
        value: allJobs.filter((job) => job.status === status).length,
        color: statusColors[status],
      })),
    [allJobs],
  )

  const topServices = useMemo(() => {
    const totals = new Map<string, number>()
    allJobs
      .filter((job) => job.status === 'paid' || job.status === 'completed')
      .forEach((job) => {
        totals.set(job.serviceName, (totals.get(job.serviceName) ?? 0) + job.amount)
      })
    return [...totals.entries()]
      .map(([name, value]) => ({ name, value }))
      .sort((a, b) => b.value - a.value)
      .slice(0, 5)
  }, [allJobs])

  const customerSpark = useMemo(
    () =>
      chart.map((point) => {
        const names = new Set(
          allJobs
            .filter((job) => job.date?.slice(0, 7) <= point.month)
            .map((job) => key(job.clientName))
            .filter(Boolean),
        )
        return names.size
      }),
    [allJobs, chart],
  )

  const loading =
    jobs.loading ||
    expenses.loading ||
    clients.loading ||
    staff.loading ||
    salaryPayments.loading

  if (loading) return <Loader label="Building your dashboard" />

  const errors = [
    jobs.error,
    expenses.error,
    clients.error,
    staff.error,
    salaryPayments.error,
  ].filter((value): value is string => Boolean(value))

  return (
    <div className="page-stack">
      {errors.map((error) => (
        <div className="alert alert-error" key={error}>
          <AlertCircle size={17} />
          {error}
        </div>
      ))}

      <div className="stat-grid stat-grid-six">
        <StatCard
          label="Revenue received"
          value={money(summary.revenue)}
          hint="Paid and completed jobs"
          icon={<TrendingUp size={20} />}
          tone="teal"
          spark={chart.map((point) => point.income)}
        />
        <StatCard
          label="Total expenses"
          value={money(summary.totalExpenses)}
          hint={`${money(summary.operatingExpenses)} running + ${money(summary.payroll)} salaries`}
          icon={<TrendingDown size={20} />}
          tone="rose"
          spark={chart.map((point) => point.cost)}
        />
        <StatCard
          label="Net profit"
          value={money(summary.netProfit)}
          hint={summary.netProfit >= 0 ? 'Healthy margin' : 'Costs exceed revenue'}
          icon={<Wallet size={20} />}
          tone="blue"
          spark={chart.map((point) => point.income - point.cost)}
        />
        <StatCard
          label="Total customers"
          value={String(summary.totalCustomers)}
          hint="Form, manual and job records"
          icon={<Users size={20} />}
          tone="purple"
          spark={customerSpark}
        />
        <StatCard
          label="Recurring customers"
          value={String(summary.recurring)}
          hint="More than one recorded job"
          icon={<Repeat2 size={20} />}
          tone="amber"
          spark={chart.map((point) => point.count)}
        />
        <StatCard
          label="Jobs this month"
          value={String(summary.jobsThisMonth)}
          hint={`${money(summary.outstanding)} still pending`}
          icon={<Briefcase size={20} />}
          tone="teal"
          spark={chart.map((point) => point.count)}
        />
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
                    <stop offset="5%" stopColor="#5eead4" stopOpacity={0.7} />
                    <stop offset="95%" stopColor="#0f766e" stopOpacity={0.03} />
                  </linearGradient>
                  <linearGradient id="costGradient" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#fb7185" stopOpacity={0.55} />
                    <stop offset="95%" stopColor="#e11d48" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 6" vertical={false} stroke="#e2eeeb" />
                <XAxis dataKey="label" axisLine={false} tickLine={false} tick={{ fill: '#6b817d', fontSize: 11 }} />
                <YAxis
                  axisLine={false}
                  tickLine={false}
                  tick={{ fill: '#6b817d', fontSize: 11 }}
                  tickFormatter={(value: number | string) => compactMoney(Number(value))}
                />
                <Tooltip
                  formatter={(value) => money(Number(value))}
                  contentStyle={tooltipStyle}
                  labelStyle={{ color: '#17332f', fontWeight: 700 }}
                />
                <Area
                  type="monotone"
                  dataKey="income"
                  stroke="#0d9488"
                  strokeWidth={3}
                  fill="url(#incomeGradient)"
                  activeDot={{ r: 5, strokeWidth: 2, stroke: '#ffffff' }}
                />
                <Area
                  type="monotone"
                  dataKey="cost"
                  stroke="#e11d48"
                  strokeWidth={3}
                  fill="url(#costGradient)"
                  activeDot={{ r: 5, strokeWidth: 2, stroke: '#ffffff' }}
                />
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
                <Pie
                  data={statusData}
                  dataKey="value"
                  nameKey="name"
                  cx="50%"
                  cy="50%"
                  innerRadius={58}
                  outerRadius={88}
                  paddingAngle={5}
                  cornerRadius={7}
                >
                  {statusData.map((entry) => <Cell key={entry.name} fill={entry.color} />)}
                </Pie>
                <Tooltip contentStyle={tooltipStyle} />
              </PieChart>
            </ResponsiveContainer>
            <div className="donut-center">
              <strong>{allJobs.length}</strong>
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
              <p>Revenue by cleaning type</p>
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
                      <stop offset="0%" stopColor="#0f766e" />
                      <stop offset="100%" stopColor="#5eead4" />
                    </linearGradient>
                  </defs>
                  <CartesianGrid horizontal={false} stroke="#edf2f1" />
                  <XAxis
                    type="number"
                    axisLine={false}
                    tickLine={false}
                    tick={{ fill: '#6b817d', fontSize: 10 }}
                    tickFormatter={(value: number | string) => compactMoney(Number(value))}
                  />
                  <YAxis
                    type="category"
                    dataKey="name"
                    width={122}
                    axisLine={false}
                    tickLine={false}
                    tick={{ fill: '#34544f', fontSize: 11 }}
                  />
                  <Tooltip
                    formatter={(value) => money(Number(value))}
                    contentStyle={tooltipStyle}
                  />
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
                    {item.type === 'income' ? (
                      <ArrowUpRight size={17} />
                    ) : item.type === 'payroll' ? (
                      <ClipboardCheck size={17} />
                    ) : (
                      <ArrowDownRight size={17} />
                    )}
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
              <h3>Google Form responses</h3>
              <p>Latest submissions from your spreadsheet</p>
            </div>
            <button className="button button-ghost button-sm" type="button" onClick={() => void sheets.refresh()}>
              <RefreshCw size={15} className={sheets.loading ? 'spin' : ''} />
              Refresh
            </button>
          </div>

          {sheets.errors.responses && (
            <div className="alert alert-warning">{sheets.errors.responses}</div>
          )}

          {sheets.responses.length === 0 ? (
            <div className="mini-empty">No form responses loaded yet.</div>
          ) : (
            <div className="response-list">
              {sheets.responses.slice(0, 4).map((response) => (
                <div className="response-row" key={response.rowId}>
                  <div className="activity-icon activity-income"><Sparkles size={16} /></div>
                  <div className="activity-info">
                    <strong>{response.name || 'Form respondent'}</strong>
                    <span>
                      {response.serviceName}
                      {response.propertyType ? ` - ${response.propertyType}` : ''}
                    </span>
                  </div>
                  <span className={`status-badge status-${response.status}`}>{response.status}</span>
                  <strong className="response-amount">{money(response.amount)}</strong>
                </div>
              ))}
            </div>
          )}

          <div className="response-footer">
            <span>{sheets.headers.length} columns detected in your sheet</span>
            <Link to="/jobs" className="text-link">Manage requests</Link>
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
            <div><span>Paid jobs</span><strong>{statusData[3].value}</strong></div>
            <div><span>Residential</span><strong>{summary.residential}</strong></div>
            <div><span>Business</span><strong>{summary.business}</strong></div>
          </div>
          <div className="quick-actions">
            <Link to="/jobs" className="button button-primary button-sm">
              <Briefcase size={15} /> Record a job
            </Link>
            <Link to="/expenses" className="button button-secondary button-sm">
              <Sparkles size={15} /> Add an expense
            </Link>
            <Link to="/settings" className="button button-ghost button-sm">
              Sheet setup
            </Link>
          </div>
        </section>
      </div>
    </div>
  )
}
