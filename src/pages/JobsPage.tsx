import { useMemo, useState } from 'react'
import type { FormEvent } from 'react'
import {
  Briefcase,
  CheckCircle2,
  CreditCard,
  Download,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  XCircle,
} from 'lucide-react'
import { useCollection } from '../lib/useCollection'
import { supabase } from '../lib/supabase'
import { dateLabel, money, todayInput } from '../lib/format'
import { csvFilename, downloadCsv } from '../lib/csv'
import { CLEANING_OPTIONS, PROPERTY_OPTIONS, normalizePropertyType, propertyLabel } from '../lib/cleaning'
import { fixedResidentialPrice, normalizeResidentialSize, RESIDENTIAL_SIZES } from '../lib/pricing'
import { useResidentialPricing } from '../context/PricingContext'
import { calculateDiscount } from '../lib/discount'
import { PageHeader } from '../components/PageHeader'
import { Modal } from '../components/Modal'
import { EmptyState } from '../components/EmptyState'
import { Loader } from '../components/Loader'
import { SourceBadge } from '../components/SourceBadge'
import type { Client, DiscountType, Job, JobPayment, JobPaymentMethod, JobStatus, PropertyType, Service } from '../lib/types'

interface JobForm {
  clientChoice: string
  clientName: string
  serviceChoice: string
  serviceName: string
  amount: string
  discountType: DiscountType
  discountValue: string
  jobDate: string
  status: JobStatus
  cleaningType: string
  propertyType: '' | PropertyType
  propertySize: string
  notes: string
}

type PaymentAmountMode = 'amount' | 'percent'

interface PaymentForm {
  mode: PaymentAmountMode
  value: string
  paymentDate: string
  method: JobPaymentMethod
  notes: string
}

const emptyForm: JobForm = {
  clientChoice: '',
  clientName: '',
  serviceChoice: '',
  serviceName: '',
  amount: '',
  discountType: 'none',
  discountValue: '',
  jobDate: todayInput(),
  status: 'pending',
  cleaningType: 'Standard Cleaning',
  propertyType: 'residential',
  propertySize: '',
  notes: '',
}

const emptyPaymentForm: PaymentForm = {
  mode: 'amount',
  value: '',
  paymentDate: todayInput(),
  method: 'Bank transfer',
  notes: '',
}

const paymentMethods: JobPaymentMethod[] = ['Bank transfer', 'Cash', 'POS', 'Online', 'Other']

export function JobsPage() {
  const { prices } = useResidentialPricing()
  const jobs = useCollection<Job>('jobs', 'job_date')
  const clients = useCollection<Client>('clients', 'full_name', true)
  const services = useCollection<Service>('services', 'name', true)
  const payments = useCollection<JobPayment>('job_payments', 'payment_date')

  const [query, setQuery] = useState('')
  const [statusFilter, setStatusFilter] = useState<'all' | JobStatus>('all')
  const [form, setForm] = useState<JobForm>(emptyForm)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [modalOpen, setModalOpen] = useState(false)
  const [saving, setSaving] = useState(false)
  const [actionError, setActionError] = useState('')
  const [paymentJob, setPaymentJob] = useState<Job | null>(null)
  const [paymentForm, setPaymentForm] = useState<PaymentForm>(emptyPaymentForm)
  const [paymentSaving, setPaymentSaving] = useState(false)
  const [paymentError, setPaymentError] = useState('')

  const paidByJob = useMemo(() => {
    const totals = new Map<string, number>()
    payments.items.forEach((payment) => {
      totals.set(payment.job_id, (totals.get(payment.job_id) ?? 0) + Number(payment.amount))
    })
    return totals
  }, [payments.items])

  const amountPaid = (job: Job) => Math.min(Number(job.amount), paidByJob.get(job.id) ?? 0)
  const balanceDue = (job: Job) => Math.max(0, Number(job.amount) - amountPaid(job))

  const clientOptions = useMemo(
    () =>
      clients.items.map((client) => ({
        id: client.id,
        name: client.full_name,
        cleaningType: client.cleaning_type ?? '',
        propertyType: normalizePropertyType(client.property_type ?? ''),
        propertySize: normalizeResidentialSize(client.property_size),
      })),
    [clients.items],
  )

  const serviceOptions = useMemo(
    () =>
      services.items.map((service) => ({
        id: service.id,
        clientId: service.client_id,
        clientName: clients.items.find((client) => client.id === service.client_id)?.full_name ?? '',
        name: service.name,
        price: Number(service.price),
        cleaningType: service.cleaning_type ?? '',
        propertyType: normalizePropertyType(service.property_type ?? ''),
        propertySize: normalizeResidentialSize(service.property_size),
      })),
    [clients.items, services.items],
  )

  const visibleServiceOptions = useMemo(
    () => form.clientChoice
      ? serviceOptions.filter((service) => !service.clientId || service.clientId === form.clientChoice)
      : serviceOptions,
    [form.clientChoice, serviceOptions],
  )

  const filtered = useMemo(() => {
    const search = query.trim().toLowerCase()
    return jobs.items.filter((job) => {
      const matchesStatus = statusFilter === 'all' || job.status === statusFilter
      const matchesSearch =
        !search ||
        `${job.client_name} ${job.service_name} ${job.cleaning_type ?? ''} ${propertyLabel(job.property_type)} ${job.notes ?? ''}`
          .toLowerCase()
          .includes(search)
      return matchesStatus && matchesSearch
    })
  }, [jobs.items, query, statusFilter])

  const openAdd = () => {
    setForm(emptyForm)
    setEditingId(null)
    setActionError('')
    setModalOpen(true)
  }

  const openEdit = (job: Job) => {
    const matchingClient = clientOptions.find((client) => client.id === job.client_id)
      ?? clientOptions.find((client) => client.name === job.client_name)
    const matchingService = serviceOptions.find((service) => service.name === job.service_name)
    setForm({
      clientChoice: matchingClient?.id ?? '',
      clientName: job.client_name,
      serviceChoice: matchingService?.id ?? '',
      serviceName: job.service_name,
      amount: String(job.base_amount ?? (Number(job.amount) + Number(job.discount_amount ?? 0))),
      discountType: job.discount_type ?? 'none',
      discountValue: job.discount_type === 'none' ? '' : String(job.discount_value ?? 0),
      jobDate: job.job_date,
      status: job.status,
      cleaningType: job.cleaning_type || matchingService?.cleaningType || 'Standard Cleaning',
      propertyType: normalizePropertyType(job.property_type ?? '') || matchingService?.propertyType || '',
      propertySize: normalizeResidentialSize(job.property_size) || matchingService?.propertySize || '',
      notes: job.notes ?? '',
    })
    setEditingId(job.id)
    setActionError('')
    setModalOpen(true)
  }

  const save = async (event: FormEvent) => {
    event.preventDefault()
    setSaving(true)
    setActionError('')
    const fixedPrice = fixedResidentialPrice(form.cleaningType, form.propertyType, form.propertySize, prices)
    const price = calculateDiscount(fixedPrice ?? (Number(form.amount) || 0), form.discountType, Number(form.discountValue) || 0)
    const existingPayments = editingId ? paidByJob.get(editingId) ?? 0 : 0
    if (existingPayments > price.amount + 0.009) {
      setActionError(`The final amount cannot be less than the ${money(existingPayments)} already paid. Remove or correct payments first.`)
      setSaving(false)
      return
    }
    const payload = {
      client_id: form.clientChoice || null,
      client_name: form.clientName.trim() || 'Walk-in client',
      service_id: form.serviceChoice || null,
      service_name: form.serviceName.trim() || 'Service',
      base_amount: price.baseAmount,
      discount_type: form.discountType,
      discount_value: form.discountType === 'none' ? 0 : price.discountValue,
      discount_amount: price.discountAmount,
      amount: price.amount,
      job_date: form.jobDate,
      status: form.status,
      cleaning_type: form.cleaningType || null,
      property_type: form.propertyType || null,
      property_size: form.propertyType === 'residential' ? form.propertySize || null : null,
      notes: form.notes.trim() || null,
    }
    const result = editingId
      ? await supabase.from('jobs').update(payload).eq('id', editingId)
      : await supabase.from('jobs').insert(payload)
    setSaving(false)
    if (result.error) {
      setActionError(result.error.message)
      return
    }
    setModalOpen(false)
    await jobs.refresh()
  }

  const remove = async (id: string) => {
    if (!window.confirm('Delete this job record?')) return
    const { error } = await supabase.from('jobs').delete().eq('id', id)
    if (error) setActionError(error.message)
    else await jobs.refresh()
  }

  const setStatus = async (job: Job, status: JobStatus) => {
    const { data, error } = await supabase.from('jobs').update({ status }).eq('id', job.id).select('id,status').single()
    if (error) {
      setActionError(error.message)
      return
    }
    if (data.status !== status) {
      setActionError('The job status did not save. Refresh the page and try again.')
      return
    }
    await jobs.refresh()
  }

  const openPayment = (job: Job) => {
    setPaymentJob(job)
    setPaymentForm(emptyPaymentForm)
    setPaymentError('')
  }

  const savePayment = async (event: FormEvent) => {
    event.preventDefault()
    if (!paymentJob) return
    setPaymentSaving(true)
    setPaymentError('')

    const value = Number(paymentForm.value) || 0
    const amount = paymentForm.mode === 'percent'
      ? Math.round(Number(paymentJob.amount) * value) / 100
      : Math.round(value * 100) / 100
    const remaining = balanceDue(paymentJob)
    if (amount <= 0) {
      setPaymentError('Enter a payment amount greater than zero.')
      setPaymentSaving(false)
      return
    }
    if (amount > remaining + 0.009) {
      setPaymentError(`This payment exceeds the ${money(remaining)} balance. Enter a smaller amount or set the remaining balance.`)
      setPaymentSaving(false)
      return
    }

    const { error } = await supabase.from('job_payments').insert({
      job_id: paymentJob.id,
      amount,
      payment_date: paymentForm.paymentDate,
      payment_method: paymentForm.method,
      notes: paymentForm.notes.trim() || null,
    })
    setPaymentSaving(false)
    if (error) {
      setPaymentError(error.message)
      return
    }
    setPaymentJob(null)
    await payments.refresh()
  }

  const removePayment = async (payment: JobPayment) => {
    if (!window.confirm(`Delete the ${money(payment.amount)} payment recorded on ${dateLabel(payment.payment_date)}?`)) return
    const { error } = await supabase.from('job_payments').delete().eq('id', payment.id)
    if (error) setPaymentError(error.message)
    else await payments.refresh()
  }

  const exportCsv = () => {
    downloadCsv(csvFilename('essence-jobs'), [
      ['Service date', 'Client', 'Service', 'Cleaning Type', 'Property Size', 'Property Type', 'Base Amount', 'Discount Type', 'Discount Value', 'Discount Amount', 'Amount Charged', 'Amount Paid', 'Balance Due', 'Status', 'Notes', 'Source'],
      ...filtered.map((job) => [
        job.job_date,
        job.client_name,
        job.service_name,
        job.cleaning_type ?? '',
        job.property_size ?? '',
        propertyLabel(job.property_type ?? ''),
        Number(job.base_amount ?? job.amount),
        job.discount_type === 'percent' ? 'percent' : job.discount_type === 'fixed' ? 'fixed' : '',
        Number(job.discount_value ?? 0),
        Number(job.discount_amount ?? 0),
        Number(job.amount),
        amountPaid(job),
        balanceDue(job),
        job.status,
        job.notes ?? '',
        job.google_row_id ? 'sheet' : 'manual',
      ]),
    ])
  }

  const received = payments.items.reduce((total, payment) => total + Number(payment.amount), 0)
  const outstanding = jobs.items
    .filter((job) => job.status !== 'rejected')
    .reduce((total, job) => total + balanceDue(job), 0)
  const partPaid = jobs.items.filter((job) => amountPaid(job) > 0 && balanceDue(job) > 0).length
  const rejected = jobs.items.filter((job) => job.status === 'rejected').length
  const fixedPrice = fixedResidentialPrice(form.cleaningType, form.propertyType, form.propertySize, prices)
  const priceBreakdown = calculateDiscount(fixedPrice ?? (Number(form.amount) || 0), form.discountType, Number(form.discountValue) || 0)
  const enteredPaymentValue = Number(paymentForm.value) || 0
  const paymentPreview = paymentJob
    ? paymentForm.mode === 'percent'
      ? Math.round(Number(paymentJob.amount) * enteredPaymentValue) / 100
      : Math.round(enteredPaymentValue * 100) / 100
    : 0
  const paymentBalance = paymentJob ? balanceDue(paymentJob) : 0
  const paymentBalanceAfter = Math.max(0, paymentBalance - paymentPreview)
  const paymentHistory = paymentJob
    ? payments.items.filter((payment) => payment.job_id === paymentJob.id)
    : []

  return (
    <div className="page-stack">
      <PageHeader
        title="Jobs"
        description="Track requests, completion, and each client payment against the job balance."
        action={
          <>
            <button className="button button-export" type="button" onClick={exportCsv}>
              <Download size={16} /> Export CSV
            </button>
            <button className="button button-primary" type="button" onClick={openAdd}>
              <Plus size={16} /> Record job
            </button>
          </>
        }
      />

      <div className="inline-summary">
        <div><span>Payments received</span><strong>{money(received)}</strong></div>
        <div><span>Outstanding balance</span><strong>{money(outstanding)}</strong></div>
        <div><span>Part-paid jobs</span><strong>{partPaid}</strong></div>
        <div><span>Rejected requests</span><strong>{rejected}</strong></div>
        <div><span>Total jobs</span><strong>{jobs.items.length}</strong></div>
      </div>

      {(jobs.error || payments.error || actionError) && <div className="alert alert-error">{actionError || jobs.error || payments.error}</div>}

      <section className="card">
        <div className="table-toolbar">
          <div className="search-box">
            <Search size={17} />
            <input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search client, service or cleaning type" />
          </div>
          <select className="select" value={statusFilter} onChange={(event) => setStatusFilter(event.target.value as 'all' | JobStatus)}>
            <option value="all">All statuses</option>
            <option value="pending">Pending</option>
            <option value="completed">Completed</option>
            <option value="rejected">Rejected</option>
            <option value="paid">Paid</option>
          </select>
        </div>

        {jobs.loading || payments.loading ? (
          <Loader label="Loading jobs" />
        ) : filtered.length === 0 ? (
          <EmptyState
            icon={<Briefcase size={24} />}
            title="No jobs found"
            description="Sync new form submissions from Settings, or record a job manually."
            action={<button className="button button-primary button-sm" type="button" onClick={openAdd}><Plus size={15} /> Record job</button>}
          />
        ) : (
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Service date</th>
                  <th>Client</th>
                  <th>Service</th>
                  <th>Cleaning / property</th>
                  <th>Discount</th>
                  <th>Amount due</th>
                  <th>Payments</th>
                  <th>Status</th>
                  <th className="table-actions-head">Actions</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((job) => (
                  <tr key={job.id}>
                    <td>{dateLabel(job.job_date)}</td>
                    <td>
                      <div className="stacked-cell">
                        <strong>{job.client_name}</strong>
                        <SourceBadge source={job.google_row_id ? 'sheet' : 'manual'} />
                      </div>
                    </td>
                    <td>
                      <div className="stacked-cell">
                        <strong>{job.service_name}</strong>
                        {job.notes && <span>{job.notes}</span>}
                      </div>
                    </td>
                    <td>
                      <div className="cleaning-cell">
                        <span>{job.cleaning_type || '—'}</span>
                        {propertyLabel(job.property_type ?? '') && (
                          <span className={`property-badge property-${normalizePropertyType(job.property_type ?? '') || 'residential'}`}>
                            {propertyLabel(job.property_type ?? '')}
                          </span>
                        )}
                        {job.property_size && <span className="property-size-label">{job.property_size}</span>}
                      </div>
                    </td>
                    <td>
                      {Number(job.discount_amount ?? 0) > 0 ? (
                        <div className="discount-cell">
                          <strong>-{money(Number(job.discount_amount))}</strong>
                          <span>{job.discount_type === 'percent' ? `${Number(job.discount_value)}%` : 'Fixed'}</span>
                        </div>
                      ) : <span className="muted-value">No discount</span>}
                    </td>
                    <td><strong>{money(job.amount)}</strong></td>
                    <td>
                      <div className="job-payment-cell">
                        <span>Paid {money(amountPaid(job))}</span>
                        <strong className={balanceDue(job) > 0 ? 'payment-balance-due' : 'payment-balance-clear'}>
                          Balance {money(balanceDue(job))}
                        </strong>
                      </div>
                    </td>
                    <td>
                      <div className="job-status-cell">
                        <span className={`status-badge status-${job.status}`}>{job.status}</span>
                        <span className={`payment-state ${Number(job.amount) > 0 && balanceDue(job) === 0 ? 'payment-state-paid' : amountPaid(job) > 0 ? 'payment-state-partial' : 'payment-state-unpaid'}`}>
                          {Number(job.amount) <= 0 ? 'Set price' : balanceDue(job) === 0 ? 'Paid in full' : amountPaid(job) > 0 ? 'Part paid' : 'Unpaid'}
                        </span>
                      </div>
                    </td>
                    <td>
                      <div className="row-actions">
                        <button className="icon-button icon-button-primary" type="button" aria-label={balanceDue(job) > 0 ? 'Record payment' : 'View payment history'} title={balanceDue(job) > 0 ? 'Record payment' : 'View payment history'} onClick={() => openPayment(job)}>
                          <CreditCard size={16} />
                        </button>
                        <button className="icon-button icon-button-success" type="button" aria-label="Mark completed" title="Mark completed" disabled={job.status === 'completed'} onClick={() => void setStatus(job, 'completed')}>
                          <CheckCircle2 size={16} />
                        </button>
                        <button className="icon-button icon-button-danger" type="button" aria-label="Reject request" title="Reject request" disabled={job.status === 'rejected'} onClick={() => void setStatus(job, 'rejected')}>
                          <XCircle size={16} />
                        </button>
                        <button className="icon-button" type="button" aria-label="Reset to pending" title="Reset to pending" disabled={job.status === 'pending'} onClick={() => void setStatus(job, 'pending')}>
                          <RotateCcw size={16} />
                        </button>
                        <button className="icon-button" type="button" aria-label="Edit job" onClick={() => openEdit(job)}>
                          <Pencil size={16} />
                        </button>
                        <button className="icon-button icon-button-danger" type="button" aria-label="Delete job" onClick={() => void remove(job.id)}>
                          <Trash2 size={16} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {modalOpen && (
        <Modal title={editingId ? 'Edit job' : 'Record a job'} description="Residential jobs use your fixed price list. Office work stays custom quoted." onClose={() => setModalOpen(false)} wide>
          <form className="form-grid" onSubmit={(event) => void save(event)}>
            <label className="field">
              <span>Existing client</span>
              <select
                value={form.clientChoice}
                onChange={(event) => {
                  const selected = clientOptions.find((client) => client.id === event.target.value)
                  setForm({
                    ...form,
                    clientChoice: event.target.value,
                    clientName: selected?.name ?? '',
                    serviceChoice: serviceOptions.find((service) => service.id === form.serviceChoice && (!service.clientId || service.clientId === event.target.value))?.id ?? '',
                    cleaningType: selected?.cleaningType || form.cleaningType,
                    propertyType: selected?.propertyType || form.propertyType,
                    propertySize: selected?.propertySize || form.propertySize,
                    amount: selected?.propertyType === 'residential'
                      ? String(fixedResidentialPrice(selected.cleaningType || form.cleaningType, selected.propertyType, selected.propertySize, prices) ?? '')
                      : form.amount,
                  })
                }}
              >
                <option value="">Walk-in / unlinked client</option>
                {clientOptions.map((client) => <option value={client.id} key={client.id}>{client.name}</option>)}
              </select>
            </label>
            <label className="field">
              <span>Full name</span>
              <input value={form.clientName} onChange={(event) => setForm({ ...form, clientName: event.target.value })} required />
            </label>
            <label className="field">
              <span>Existing service</span>
              <select
                value={form.serviceChoice}
                onChange={(event) => {
                  const selected = serviceOptions.find((service) => service.id === event.target.value)
                  setForm({
                    ...form,
                    serviceChoice: event.target.value,
                    clientChoice: selected?.clientId ?? form.clientChoice,
                    clientName: selected?.clientName || form.clientName,
                    serviceName: selected?.name ?? '',
                    cleaningType: selected?.cleaningType || form.cleaningType,
                    propertyType: selected?.propertyType || form.propertyType,
                    propertySize: selected?.propertySize || form.propertySize,
                    amount: selected
                      ? selected.propertyType === 'residential'
                        ? String(fixedResidentialPrice(selected.cleaningType || form.cleaningType, selected.propertyType, selected.propertySize, prices) ?? '')
                        : String(selected.price)
                      : form.amount,
                  })
                }}
              >
                <option value="">Type a new service</option>
                {visibleServiceOptions.map((service) => (
                  <option value={service.id} key={service.id}>
                    {service.name}{service.clientName ? ` · ${service.clientName}` : ''}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              <span>Service rendered</span>
              <input value={form.serviceName} onChange={(event) => setForm({ ...form, serviceName: event.target.value })} required />
            </label>
            <label className="field">
              <span>Cleaning type</span>
              <select value={form.cleaningType} onChange={(event) => {
                const cleaningType = event.target.value
                const price = fixedResidentialPrice(cleaningType, form.propertyType, form.propertySize, prices)
                setForm({ ...form, cleaningType, amount: price === null ? form.amount : String(price) })
              }}>
                {CLEANING_OPTIONS.map((option) => <option value={option} key={option}>{option}</option>)}
              </select>
            </label>
            <label className="field">
              <span>Property type</span>
              <select value={form.propertyType} onChange={(event) => {
                const propertyType = event.target.value as '' | PropertyType
                const propertySize = propertyType === 'residential' ? form.propertySize : ''
                const price = fixedResidentialPrice(form.cleaningType, propertyType, propertySize, prices)
                setForm({ ...form, propertyType, propertySize, amount: price === null ? '' : String(price) })
              }} required>
                <option value="">Select one</option>
                {PROPERTY_OPTIONS.map((option) => <option value={option.value} key={option.value}>{option.label}</option>)}
              </select>
            </label>
            {form.propertyType === 'residential' && (
              <label className="field">
                <span>Property size</span>
                <select value={form.propertySize} onChange={(event) => {
                  const propertySize = event.target.value
                  const price = fixedResidentialPrice(form.cleaningType, form.propertyType, propertySize, prices)
                  setForm({ ...form, propertySize, amount: price === null ? '' : String(price) })
                }} required>
                  <option value="">Select property size</option>
                  {RESIDENTIAL_SIZES.map((size) => <option value={size} key={size}>{size}</option>)}
                </select>
              </label>
            )}
            <label className="field">
              <span>{form.propertyType === 'residential' ? 'Fixed base price' : 'Custom base quote'}</span>
              <input type="number" min="0" step="0.01" value={fixedPrice ?? form.amount} onChange={(event) => setForm({ ...form, amount: event.target.value })} readOnly={form.propertyType === 'residential'} required />
              {form.propertyType !== 'residential' && <small className="field-hint">Office pricing is set after assessing the space.</small>}
            </label>
            <label className="field">
              <span>Discount type</span>
              <select value={form.discountType} onChange={(event) => setForm({ ...form, discountType: event.target.value as DiscountType, discountValue: event.target.value === 'none' ? '' : form.discountValue })}>
                <option value="none">No discount</option>
                <option value="percent">Percentage</option>
                <option value="fixed">Fixed amount</option>
              </select>
            </label>
            {form.discountType !== 'none' && (
              <label className="field">
                <span>{form.discountType === 'percent' ? 'Discount (%)' : 'Discount amount'}</span>
                <input
                  type="number"
                  min="0"
                  max={form.discountType === 'percent' ? '100' : undefined}
                  step={form.discountType === 'percent' ? '0.1' : '1'}
                  value={form.discountValue}
                  onChange={(event) => setForm({ ...form, discountValue: event.target.value })}
                  required
                />
              </label>
            )}
            <div className="discount-summary field-full">
              <div><span>Base price</span><strong>{money(priceBreakdown.baseAmount)}</strong></div>
              <div><span>Discount</span><strong>-{money(priceBreakdown.discountAmount)}</strong></div>
              <div><span>Final amount</span><strong>{money(priceBreakdown.amount)}</strong></div>
            </div>
            <label className="field">
              <span>Date service was rendered</span>
              <input type="date" value={form.jobDate} onChange={(event) => setForm({ ...form, jobDate: event.target.value })} required />
            </label>
            <label className="field">
              <span>Status</span>
              <select value={form.status} onChange={(event) => setForm({ ...form, status: event.target.value as JobStatus })}>
                <option value="pending">Pending</option>
                <option value="completed">Completed</option>
                <option value="rejected">Rejected</option>
                {editingId && form.status === 'paid' && <option value="paid">Paid (existing job status)</option>}
              </select>
            </label>
            <label className="field">
              <span>Notes</span>
              <input value={form.notes} onChange={(event) => setForm({ ...form, notes: event.target.value })} placeholder="Optional details" />
            </label>
            {actionError && <div className="alert alert-error field-full">{actionError}</div>}
            <div className="form-actions field-full">
              <button className="button button-secondary" type="button" onClick={() => setModalOpen(false)}>Cancel</button>
              <button className="button button-primary" type="submit" disabled={saving}>{saving ? 'Saving...' : editingId ? 'Save changes' : 'Record job'}</button>
            </div>
          </form>
        </Modal>
      )}

      {paymentJob && (
        <Modal
          title={`Client payments · ${paymentJob.client_name}`}
          description={`${paymentJob.service_name} · Job total ${money(paymentJob.amount)}`}
          onClose={() => setPaymentJob(null)}
          wide
        >
          <div className="payment-summary-grid">
            <div><span>Job total</span><strong>{money(paymentJob.amount)}</strong></div>
            <div><span>Paid so far</span><strong>{money(amountPaid(paymentJob))}</strong></div>
            <div><span>Balance due</span><strong>{money(paymentBalance)}</strong></div>
          </div>

          <form className="form-grid payment-entry-form" onSubmit={(event) => void savePayment(event)}>
            <label className="field">
              <span>Payment entry</span>
              <select
                value={paymentForm.mode}
                onChange={(event) => setPaymentForm({ ...paymentForm, mode: event.target.value as PaymentAmountMode, value: '' })}
                disabled={paymentBalance <= 0}
              >
                <option value="amount">Amount</option>
                <option value="percent">Percent of job total</option>
              </select>
            </label>
            <label className="field">
              <span>{paymentForm.mode === 'percent' ? 'Percent paid' : 'Amount received'}</span>
              <input
                type="number"
                min="0.01"
                max={paymentForm.mode === 'percent' && Number(paymentJob.amount) > 0
                  ? Math.min(100, paymentBalance / Number(paymentJob.amount) * 100)
                  : paymentBalance}
                step="0.01"
                value={paymentForm.value}
                onChange={(event) => setPaymentForm({ ...paymentForm, value: event.target.value })}
                disabled={paymentBalance <= 0}
                required
              />
              {paymentForm.mode === 'percent' && <small className="field-hint">Percentage is calculated from the original job total.</small>}
            </label>
            <div className="payment-entry-preview field-full">
              <span>This payment: <strong>{money(paymentPreview)}</strong></span>
              <span>Balance after payment: <strong>{money(paymentBalanceAfter)}</strong></span>
              {paymentPreview > paymentBalance + 0.009 && <small>The payment is higher than the remaining balance.</small>}
              {paymentBalance > 0 && (
                <button
                  className="button button-secondary button-sm"
                  type="button"
                  onClick={() => setPaymentForm({ ...paymentForm, mode: 'amount', value: paymentBalance.toFixed(2) })}
                >
                  Set to full remaining balance
                </button>
              )}
            </div>
            <label className="field">
              <span>Payment date</span>
              <input type="date" value={paymentForm.paymentDate} onChange={(event) => setPaymentForm({ ...paymentForm, paymentDate: event.target.value })} required />
            </label>
            <label className="field">
              <span>Payment method</span>
              <select value={paymentForm.method} onChange={(event) => setPaymentForm({ ...paymentForm, method: event.target.value as JobPaymentMethod })}>
                {paymentMethods.map((method) => <option value={method} key={method}>{method}</option>)}
              </select>
            </label>
            <label className="field field-full">
              <span>Notes</span>
              <input value={paymentForm.notes} onChange={(event) => setPaymentForm({ ...paymentForm, notes: event.target.value })} placeholder="Optional receipt or payment details" />
            </label>
            {paymentError && <div className="alert alert-error field-full">{paymentError}</div>}
            <div className="form-actions field-full">
              <button className="button button-secondary" type="button" onClick={() => setPaymentJob(null)}>Close</button>
              <button className="button button-primary" type="submit" disabled={paymentSaving || paymentBalance <= 0}>
                {paymentSaving ? 'Saving payment...' : 'Record payment'}
              </button>
            </div>
          </form>

          <section className="payment-history">
            <div className="card-header">
              <div><h3>Payment history</h3><p>Each payment remains recorded separately.</p></div>
            </div>
            {paymentHistory.length === 0 ? (
              <div className="mini-empty">No payments recorded for this job yet.</div>
            ) : (
              <div className="payment-history-list">
                {paymentHistory.map((payment) => (
                  <div className="payment-history-row" key={payment.id}>
                    <div>
                      <strong>{money(payment.amount)}</strong>
                      <span>{dateLabel(payment.payment_date)} · {payment.payment_method}</span>
                      {payment.notes && <small>{payment.notes}</small>}
                    </div>
                    <button className="icon-button icon-button-danger" type="button" aria-label="Delete payment" onClick={() => void removePayment(payment)}>
                      <Trash2 size={15} />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>
        </Modal>
      )}
    </div>
  )
}
