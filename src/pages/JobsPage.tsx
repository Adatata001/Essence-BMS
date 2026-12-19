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
import { useSheets } from '../context/SheetContext'
import { supabase } from '../lib/supabase'
import { dateLabel, money, todayInput } from '../lib/format'
import { PageHeader } from '../components/PageHeader'
import { Modal } from '../components/Modal'
import { EmptyState } from '../components/EmptyState'
import { Loader } from '../components/Loader'
import { SourceBadge } from '../components/SourceBadge'
import type {
  Client,
  Job,
  JobStatus,
  PropertyType,
  RecordSource,
  Service,
  SheetResponse,
} from '../lib/types'

interface JobRow {
  id: string
  client_name: string
  service_name: string
  amount: number
  job_date: string
  status: JobStatus
  cleaningType: string
  propertyType: string
  notes: string
  source: RecordSource
}

interface JobForm {
  clientChoice: string
  clientName: string
  serviceChoice: string
  serviceName: string
  amount: string
  jobDate: string
  status: JobStatus
  cleaningType: string
  propertyType: '' | PropertyType
  notes: string
}

const emptyForm: JobForm = {
  clientChoice: '',
  clientName: '',
  serviceChoice: '',
  serviceName: '',
  amount: '',
  jobDate: todayInput(),
  status: 'pending',
  cleaningType: 'Standard Cleaning',
  propertyType: 'residential',
  notes: '',
}

const cleaningOptions = [
  'Standard Cleaning',
  'Residential Cleaning',
  'Business Cleaning',
  'Deep Cleaning',
  'Move-out Cleaning',
  'Other',
]

export function JobsPage() {
  const jobs = useCollection<Job>('jobs', 'job_date')
  const clients = useCollection<Client>('clients', 'full_name', true)
  const services = useCollection<Service>('services', 'name', true)
  const sheets = useSheets()

  const [query, setQuery] = useState('')
  const [statusFilter, setStatusFilter] = useState<'all' | JobStatus>('all')
  const [form, setForm] = useState<JobForm>(emptyForm)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [modalOpen, setModalOpen] = useState(false)
  const [saving, setSaving] = useState(false)
  const [actionError, setActionError] = useState('')

  const clientOptions = useMemo(
    () => [
      ...clients.items.map((client) => ({
        id: client.id,
        name: client.full_name,
        cleaningType: client.cleaning_type ?? '',
        propertyType: client.property_type ?? '',
      })),
      ...sheets.clients
        .filter((client) => client.name)
        .map((client) => ({
          id: `sheet-${client.rowId}`,
          name: client.name,
          cleaningType: client.cleaningType,
          propertyType: client.propertyType,
        })),
    ],
    [clients.items, sheets.clients],
  )

  const serviceOptions = useMemo(
    () => [
      ...services.items.map((service) => ({
        id: service.id,
        name: service.name,
        price: Number(service.price),
        cleaningType: service.cleaning_type ?? '',
        propertyType: service.property_type ?? '',
      })),
      ...sheets.services
        .filter((service) => service.name)
        .map((service) => ({
          id: `sheet-${service.rowId}`,
          name: service.name,
          price: Number(service.price),
          cleaningType: service.cleaningType,
          propertyType: service.propertyType,
        })),
    ],
    [services.items, sheets.services],
  )

  const rows = useMemo<JobRow[]>(() => {
    const manual: JobRow[] = jobs.items.map((job) => ({
      id: job.id,
      client_name: job.client_name,
      service_name: job.service_name,
      amount: Number(job.amount),
      job_date: job.job_date,
      status: job.status,
      cleaningType: job.cleaning_type ?? '',
      propertyType: job.property_type ?? '',
      notes: job.notes ?? '',
      source: 'manual',
    }))

    const fromSheet: JobRow[] = sheets.responses
      .filter((response) => response.name || response.serviceName)
      .map((response) => ({
        id: `sheet-${response.rowId}`,
        client_name: response.name || 'Form respondent',
        service_name: response.serviceName || response.cleaningType || 'Cleaning Service',
        amount: Number(response.amount),
        job_date: response.date || todayInput(),
        status: response.status,
        cleaningType: response.cleaningType,
        propertyType: response.propertyType,
        notes: response.notes,
        source: 'sheet',
      }))

    return [...fromSheet, ...manual]
  }, [jobs.items, sheets.responses])

  const filtered = useMemo(() => {
    const search = query.trim().toLowerCase()
    return rows.filter((job) => {
      const matchesStatus = statusFilter === 'all' || job.status === statusFilter
      const matchesSearch =
        !search ||
        `${job.client_name} ${job.service_name} ${job.cleaningType} ${job.notes}`
          .toLowerCase()
          .includes(search)
      return matchesStatus && matchesSearch
    })
  }, [query, rows, statusFilter])

  const openAdd = () => {
    setForm(emptyForm)
    setEditingId(null)
    setActionError('')
    setModalOpen(true)
  }

  const openEdit = (job: Job) => {
    const matchingClient = clientOptions.find((client) => client.name === job.client_name)
    const matchingService = serviceOptions.find((service) => service.name === job.service_name)
    const property = (job.property_type ?? '').toLowerCase()
    setForm({
      clientChoice: matchingClient?.id ?? '',
      clientName: job.client_name,
      serviceChoice: matchingService?.id ?? '',
      serviceName: job.service_name,
      amount: String(job.amount),
      jobDate: job.job_date,
      status: job.status,
      cleaningType: job.cleaning_type || matchingService?.cleaningType || 'Standard Cleaning',
      propertyType:
        property === 'business' ? 'business' : property === 'residential' ? 'residential' : '',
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

    const payload = {
      client_id: form.clientChoice && !form.clientChoice.startsWith('sheet-') ? form.clientChoice : null,
      client_name: form.clientName.trim() || 'Walk-in client',
      service_id:
        form.serviceChoice && !form.serviceChoice.startsWith('sheet-') ? form.serviceChoice : null,
      service_name: form.serviceName.trim() || 'Service',
      amount: Number(form.amount) || 0,
      job_date: form.jobDate,
      status: form.status,
      cleaning_type: form.cleaningType || null,
      property_type: form.propertyType || null,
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
    if (error) {
      setActionError(error.message)
      return
    }
    await jobs.refresh()
  }

  const setStatus = async (job: Job, status: JobStatus) => {
    const { error } = await supabase.from('jobs').update({ status }).eq('id', job.id)
    if (error) setActionError(error.message)
    else await jobs.refresh()
  }

  const importResponse = async (response: SheetResponse) => {
    setActionError('')
    const duplicate = jobs.items.some(
      (job) =>
        job.client_name === response.name &&
        job.job_date === response.date &&
        job.service_name === response.serviceName,
    )
    if (duplicate) {
      setActionError('This form response has already been imported.')
      return
    }

    const { error } = await supabase.from('jobs').insert({
      client_name: response.name || 'Form respondent',
      service_name: response.serviceName || response.cleaningType || 'Cleaning Service',
      amount: response.amount,
      job_date: response.date || todayInput(),
      status: response.status,
      cleaning_type: response.cleaningType || null,
      property_type: response.propertyType.toLowerCase() || null,
      notes: response.notes || null,
    })
    if (error) setActionError(error.message)
    else await jobs.refresh()
  }

  const revenue = rows
    .filter((job) => job.status === 'paid' || job.status === 'completed')
    .reduce((total, job) => total + job.amount, 0)
  const pending = rows
    .filter((job) => job.status === 'pending')
    .reduce((total, job) => total + job.amount, 0)
  const rejected = rows.filter((job) => job.status === 'rejected').length

  return (
    <div className="page-stack">
      <PageHeader
        title="Jobs"
        description="Form submissions and manual jobs, with status tracking."
        action={
          <div className="button-group">
            <button className="button button-secondary" type="button" onClick={() => void sheets.refresh()}>
              <Download size={16} /> Sync form
            </button>
            <button className="button button-primary" type="button" onClick={openAdd}>
              <Plus size={16} /> Record job
            </button>
          </div>
        }
      />

      <div className="inline-summary">
        <div><span>Completed revenue</span><strong>{money(revenue)}</strong></div>
        <div><span>Pending payment</span><strong>{money(pending)}</strong></div>
        <div><span>Rejected requests</span><strong>{rejected}</strong></div>
        <div><span>Total records</span><strong>{rows.length}</strong></div>
      </div>

      {(jobs.error || sheets.errors.responses || actionError) && (
        <div className="alert alert-error">{actionError || jobs.error || sheets.errors.responses}</div>
      )}

      <section className="card">
        <div className="table-toolbar">
          <div className="search-box">
            <Search size={17} />
            <input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search client, service or cleaning type"
            />
          </div>
          <select
            className="select"
            value={statusFilter}
            onChange={(event) => setStatusFilter(event.target.value as 'all' | JobStatus)}
          >
            <option value="all">All statuses</option>
            <option value="pending">Pending</option>
            <option value="completed">Completed</option>
            <option value="rejected">Rejected</option>
            <option value="paid">Paid</option>
          </select>
        </div>

        {jobs.loading || sheets.loading ? (
          <Loader label="Loading jobs" />
        ) : filtered.length === 0 ? (
          <EmptyState
            icon={<Briefcase size={24} />}
            title="No jobs found"
            description="Sync your form responses or add a manual job."
            action={
              <button className="button button-primary button-sm" type="button" onClick={openAdd}>
                <Plus size={15} /> Record job
              </button>
            }
          />
        ) : (
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Client</th>
                  <th>Service</th>
                  <th>Cleaning</th>
                  <th>Amount</th>
                  <th>Status</th>
                  <th className="table-actions-head">Actions</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((job) => {
                  const manualJob = jobs.items.find((item) => item.id === job.id)
                  const sheetResponse = sheets.responses.find((item) => `sheet-${item.rowId}` === job.id)
                  return (
                    <tr key={job.id}>
                      <td>{dateLabel(job.job_date)}</td>
                      <td>
                        <div className="stacked-cell">
                          <strong>{job.client_name}</strong>
                          <SourceBadge source={job.source} />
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
                          <span>{job.cleaningType || '—'}</span>
                          {job.propertyType && (
                            <span className={`property-badge property-${job.propertyType.toLowerCase()}`}>
                              {job.propertyType}
                            </span>
                          )}
                        </div>
                      </td>
                      <td><strong>{money(job.amount)}</strong></td>
                      <td>
                        <span className={`status-badge status-${job.status}`}>{job.status}</span>
                      </td>
                      <td>
                        <div className="row-actions">
                          {manualJob && (
                            <>
                              <button
                                className="icon-button icon-button-success"
                                type="button"
                                aria-label="Mark completed"
                                title="Mark completed"
                                disabled={job.status === 'completed'}
                                onClick={() => void setStatus(manualJob, 'completed')}
                              >
                                <CheckCircle2 size={16} />
                              </button>
                              <button
                                className="icon-button icon-button-danger"
                                type="button"
                                aria-label="Reject request"
                                title="Reject request"
                                disabled={job.status === 'rejected'}
                                onClick={() => void setStatus(manualJob, 'rejected')}
                              >
                                <XCircle size={16} />
                              </button>
                              <button
                                className="icon-button icon-button-primary"
                                type="button"
                                aria-label="Mark paid"
                                title="Mark paid"
                                disabled={job.status === 'paid'}
                                onClick={() => void setStatus(manualJob, 'paid')}
                              >
                                <Wallet size={16} />
                              </button>
                              <button
                                className="icon-button"
                                type="button"
                                aria-label="Reset to pending"
                                title="Reset to pending"
                                disabled={job.status === 'pending'}
                                onClick={() => void setStatus(manualJob, 'pending')}
                              >
                                <RotateCcw size={16} />
                              </button>
                              <button
                                className="icon-button"
                                type="button"
                                aria-label="Edit job"
                                onClick={() => openEdit(manualJob)}
                              >
                                <Pencil size={16} />
                              </button>
                              <button
                                className="icon-button icon-button-danger"
                                type="button"
                                aria-label="Delete job"
                                onClick={() => void remove(manualJob.id)}
                              >
                                <Trash2 size={16} />
                              </button>
                            </>
                          )}
                          {sheetResponse && (
                            <button
                              className="button button-secondary button-sm"
                              type="button"
                              onClick={() => void importResponse(sheetResponse)}
                            >
                              Import
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {modalOpen && (
        <Modal
          title={editingId ? 'Edit job' : 'Record a job'}
          description="Choose an existing client and service, or type new ones for walk-ins."
          onClose={() => setModalOpen(false)}
          wide
        >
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
                    cleaningType: selected?.cleaningType || form.cleaningType,
                    propertyType:
                      selected?.propertyType.toLowerCase() === 'business'
                        ? 'business'
                        : selected?.propertyType.toLowerCase() === 'residential'
                          ? 'residential'
                          : form.propertyType,
                  })
                }}
              >
                <option value="">Type a new client</option>
                {clientOptions.map((client) => (
                  <option value={client.id} key={client.id}>{client.name}</option>
                ))}
              </select>
            </label>
            <label className="field">
              <span>Full name</span>
              <input
                value={form.clientName}
                onChange={(event) => setForm({ ...form, clientName: event.target.value })}
                placeholder="Client or walk-in name"
                required
              />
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
                    serviceName: selected?.name ?? '',
                    amount: selected ? String(selected.price) : form.amount,
                    cleaningType: selected?.cleaningType || form.cleaningType,
                    propertyType:
                      selected?.propertyType.toLowerCase() === 'business'
                        ? 'business'
                        : selected?.propertyType.toLowerCase() === 'residential'
                          ? 'residential'
                          : form.propertyType,
                  })
                }}
              >
                <option value="">Type a new service</option>
                {serviceOptions.map((service) => (
                  <option value={service.id} key={service.id}>{service.name}</option>
                ))}
              </select>
            </label>
            <label className="field">
              <span>Service rendered</span>
              <input
                value={form.serviceName}
                onChange={(event) => setForm({ ...form, serviceName: event.target.value })}
                placeholder="e.g. Deep cleaning"
                required
              />
            </label>

            <label className="field">
              <span>Cleaning type</span>
              <select
                value={form.cleaningType}
                onChange={(event) => setForm({ ...form, cleaningType: event.target.value })}
              >
                {cleaningOptions.map((option) => <option value={option} key={option}>{option}</option>)}
              </select>
            </label>
            <label className="field">
              <span>Property type</span>
              <select
                value={form.propertyType}
                onChange={(event) =>
                  setForm({ ...form, propertyType: event.target.value as '' | PropertyType })
                }
                required
              >
                <option value="">Select one</option>
                <option value="residential">Residential</option>
                <option value="business">Business</option>
              </select>
            </label>
            <label className="field">
              <span>Amount charged</span>
              <input
                type="number"
                min="0"
                step="0.01"
                value={form.amount}
                onChange={(event) => setForm({ ...form, amount: event.target.value })}
                required
              />
            </label>
            <label className="field">
              <span>Date</span>
              <input
                type="date"
                value={form.jobDate}
                onChange={(event) => setForm({ ...form, jobDate: event.target.value })}
                required
              />
            </label>
            <label className="field">
              <span>Status</span>
              <select
                value={form.status}
                onChange={(event) => setForm({ ...form, status: event.target.value as JobStatus })}
              >
                <option value="pending">Pending</option>
                <option value="completed">Completed</option>
                <option value="rejected">Rejected</option>
                <option value="paid">Paid</option>
              </select>
            </label>
            <label className="field">
              <span>Notes</span>
              <input
                value={form.notes}
                onChange={(event) => setForm({ ...form, notes: event.target.value })}
                placeholder="Optional details"
              />
            </label>
            {actionError && <div className="alert alert-error field-full">{actionError}</div>}
            <div className="form-actions field-full">
              <button className="button button-secondary" type="button" onClick={() => setModalOpen(false)}>
                Cancel
              </button>
              <button className="button button-primary" type="submit" disabled={saving}>
                {saving ? 'Saving...' : editingId ? 'Save changes' : 'Record job'}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  )
}
