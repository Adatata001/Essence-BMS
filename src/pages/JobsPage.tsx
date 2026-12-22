import { useMemo, useState } from 'react'
import type { FormEvent } from 'react'
import {
  Briefcase,
  CheckCircle2,
  Download,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  Wallet,
  XCircle,
} from 'lucide-react'
import { useCollection } from '../lib/useCollection'
import { supabase } from '../lib/supabase'
import { dateLabel, money, todayInput } from '../lib/format'
import { csvFilename, downloadCsv } from '../lib/csv'
import { CLEANING_OPTIONS, PROPERTY_OPTIONS, normalizePropertyType, propertyLabel } from '../lib/cleaning'
import { fixedResidentialPrice, normalizeResidentialSize, RESIDENTIAL_SIZES } from '../lib/pricing'
import { calculateDiscount } from '../lib/discount'
import { PageHeader } from '../components/PageHeader'
import { Modal } from '../components/Modal'
import { EmptyState } from '../components/EmptyState'
import { Loader } from '../components/Loader'
import { SourceBadge } from '../components/SourceBadge'
import type { Client, DiscountType, Job, JobStatus, PropertyType, Service } from '../lib/types'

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

export function JobsPage() {
  const jobs = useCollection<Job>('jobs', 'job_date')
  const clients = useCollection<Client>('clients', 'full_name', true)
  const services = useCollection<Service>('services', 'name', true)

  const [query, setQuery] = useState('')
  const [statusFilter, setStatusFilter] = useState<'all' | JobStatus>('all')
  const [form, setForm] = useState<JobForm>(emptyForm)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [modalOpen, setModalOpen] = useState(false)
  const [saving, setSaving] = useState(false)
  const [actionError, setActionError] = useState('')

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
    const fixedPrice = fixedResidentialPrice(form.cleaningType, form.propertyType, form.propertySize)
    const price = calculateDiscount(fixedPrice ?? (Number(form.amount) || 0), form.discountType, Number(form.discountValue) || 0)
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
    const { error } = await supabase.from('jobs').update({ status }).eq('id', job.id)
    if (error) setActionError(error.message)
    else await jobs.refresh()
  }

  const exportCsv = () => {
    downloadCsv(csvFilename('essence-jobs'), [
      ['Date', 'Client', 'Service', 'Cleaning Type', 'Property Size', 'Property Type', 'Base Amount', 'Discount Type', 'Discount Value', 'Discount Amount', 'Amount Charged', 'Status', 'Notes', 'Source'],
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
        job.status,
        job.notes ?? '',
        job.google_row_id ? 'sheet' : 'manual',
      ]),
    ])
  }

  const revenue = jobs.items
    .filter((job) => job.status === 'paid' || job.status === 'completed')
    .reduce((total, job) => total + Number(job.amount), 0)
  const pending = jobs.items
    .filter((job) => job.status === 'pending')
    .reduce((total, job) => total + Number(job.amount), 0)
  const rejected = jobs.items.filter((job) => job.status === 'rejected').length
  const fixedPrice = fixedResidentialPrice(form.cleaningType, form.propertyType, form.propertySize)
  const priceBreakdown = calculateDiscount(fixedPrice ?? (Number(form.amount) || 0), form.discountType, Number(form.discountValue) || 0)

  return (
    <div className="page-stack">
      <PageHeader
        title="Jobs"
        description="Track requests, mark them completed, rejected, or paid."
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
        <div><span>Completed revenue</span><strong>{money(revenue)}</strong></div>
        <div><span>Pending payment</span><strong>{money(pending)}</strong></div>
        <div><span>Rejected requests</span><strong>{rejected}</strong></div>
        <div><span>Total records</span><strong>{jobs.items.length}</strong></div>
      </div>

      {(jobs.error || actionError) && <div className="alert alert-error">{actionError || jobs.error}</div>}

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

        {jobs.loading ? (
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
                  <th>Date</th>
                  <th>Client</th>
                  <th>Service</th>
                  <th>Cleaning / property</th>
                  <th>Discount</th>
                  <th>Amount charged</th>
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
                    <td><span className={`status-badge status-${job.status}`}>{job.status}</span></td>
                    <td>
                      <div className="row-actions">
                        <button className="icon-button icon-button-success" type="button" aria-label="Mark completed" title="Mark completed" disabled={job.status === 'completed'} onClick={() => void setStatus(job, 'completed')}>
                          <CheckCircle2 size={16} />
                        </button>
                        <button className="icon-button icon-button-danger" type="button" aria-label="Reject request" title="Reject request" disabled={job.status === 'rejected'} onClick={() => void setStatus(job, 'rejected')}>
                          <XCircle size={16} />
                        </button>
                        <button className="icon-button icon-button-primary" type="button" aria-label="Mark paid" title="Mark paid" disabled={job.status === 'paid'} onClick={() => void setStatus(job, 'paid')}>
                          <Wallet size={16} />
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
                      ? String(fixedResidentialPrice(selected.cleaningType || form.cleaningType, selected.propertyType, selected.propertySize) ?? '')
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
                        ? String(fixedResidentialPrice(selected.cleaningType || form.cleaningType, selected.propertyType, selected.propertySize) ?? '')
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
                const price = fixedResidentialPrice(cleaningType, form.propertyType, form.propertySize)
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
                const price = fixedResidentialPrice(form.cleaningType, propertyType, propertySize)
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
                  const price = fixedResidentialPrice(form.cleaningType, form.propertyType, propertySize)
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
              <span>Date</span>
              <input type="date" value={form.jobDate} onChange={(event) => setForm({ ...form, jobDate: event.target.value })} required />
            </label>
            <label className="field">
              <span>Status</span>
              <select value={form.status} onChange={(event) => setForm({ ...form, status: event.target.value as JobStatus })}>
                <option value="pending">Pending</option>
                <option value="completed">Completed</option>
                <option value="rejected">Rejected</option>
                <option value="paid">Paid</option>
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
    </div>
  )
}
