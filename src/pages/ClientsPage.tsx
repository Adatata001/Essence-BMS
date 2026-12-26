import { useMemo, useState } from 'react'
import type { FormEvent } from 'react'
import { Download, Mail, MapPin, Pencil, Phone, Plus, Search, Trash2, Users } from 'lucide-react'
import { useCollection } from '../lib/useCollection'
import { supabase } from '../lib/supabase'
import { dateLabel, initials, todayInput } from '../lib/format'
import { csvFilename, downloadCsv } from '../lib/csv'
import { CLEANING_OPTIONS, PROPERTY_OPTIONS, normalizePropertyType, propertyLabel } from '../lib/cleaning'
import { fixedResidentialPrice, normalizeResidentialSize, RESIDENTIAL_SIZES } from '../lib/pricing'
import { useResidentialPricing } from '../context/PricingContext'
import { PageHeader } from '../components/PageHeader'
import { Modal } from '../components/Modal'
import { EmptyState } from '../components/EmptyState'
import { Loader } from '../components/Loader'
import { SourceBadge } from '../components/SourceBadge'
import { clientServiceDate } from '../lib/serviceDates'
import type { Client, Job, PropertyType, RecordSource, Service } from '../lib/types'

interface ClientRow {
  id: string
  full_name: string
  phone: string
  email: string
  address: string
  clientDate: string
  cleaningType: string
  propertyType: string
  propertySize: string
  notes: string
  source: RecordSource
}

interface ClientForm {
  full_name: string
  phone: string
  email: string
  address: string
  clientDate: string
  cleaningType: string
  propertyType: '' | PropertyType
  propertySize: string
  notes: string
}

const emptyForm: ClientForm = {
  full_name: '',
  phone: '',
  email: '',
  address: '',
  clientDate: todayInput(),
  cleaningType: 'Standard Cleaning',
  propertyType: 'residential',
  propertySize: '',
  notes: '',
}

export function ClientsPage() {
  const { prices } = useResidentialPricing()
  const clients = useCollection<Client>('clients', 'client_date')
  const jobs = useCollection<Job>('jobs', 'job_date')
  const services = useCollection<Service>('services', 'service_date')
  const [query, setQuery] = useState('')
  const [form, setForm] = useState<ClientForm>(emptyForm)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [modalOpen, setModalOpen] = useState(false)
  const [saving, setSaving] = useState(false)
  const [actionError, setActionError] = useState('')

  const rows = useMemo<ClientRow[]>(
    () =>
      clients.items.map((client) => ({
        id: client.id,
        full_name: client.full_name,
        phone: client.phone ?? '',
        email: client.email ?? '',
        address: client.address ?? '',
        clientDate: clientServiceDate(client, services.items, jobs.items),
        cleaningType: client.cleaning_type ?? '',
        propertyType: client.property_type ?? '',
        propertySize: client.property_size ?? '',
        notes: client.notes ?? '',
        source: client.source,
      })).sort((first, second) => second.clientDate.localeCompare(first.clientDate)),
    [clients.items, jobs.items, services.items],
  )

  const filtered = useMemo(() => {
    const search = query.trim().toLowerCase()
    if (!search) return rows
    return rows.filter((client) =>
      [client.full_name, client.phone, client.email, client.address, client.cleaningType, propertyLabel(client.propertyType), client.propertySize]
        .join(' ')
        .toLowerCase()
        .includes(search),
    )
  }, [query, rows])

  const openAdd = () => {
    setForm(emptyForm)
    setEditingId(null)
    setActionError('')
    setModalOpen(true)
  }

  const openEdit = (client: ClientRow) => {
    setForm({
      full_name: client.full_name,
      phone: client.phone,
      email: client.email,
      address: client.address,
      clientDate: client.clientDate,
      cleaningType: client.cleaningType || 'Standard Cleaning',
      propertyType: normalizePropertyType(client.propertyType),
      propertySize: normalizeResidentialSize(client.propertySize),
      notes: client.notes,
    })
    setEditingId(client.id)
    setActionError('')
    setModalOpen(true)
  }

  const save = async (event: FormEvent) => {
    event.preventDefault()
    setSaving(true)
    setActionError('')

    const payload = {
      full_name: form.full_name.trim(),
      phone: form.phone.trim() || null,
      email: form.email.trim() || null,
      address: form.address.trim() || null,
      client_date: form.clientDate,
      cleaning_type: form.cleaningType || null,
      property_type: form.propertyType || null,
      property_size: form.propertyType === 'residential' ? form.propertySize || null : null,
      notes: form.notes.trim() || null,
    }

    if (editingId) {
      const { error } = await supabase.from('clients').update(payload).eq('id', editingId)
      setSaving(false)
      if (error) {
        setActionError(error.message)
        return
      }
    } else {
      const { data: createdClient, error: clientError } = await supabase
        .from('clients')
        .insert(payload)
        .select('id')
        .single()
      if (clientError || !createdClient) {
        setSaving(false)
        setActionError(clientError?.message ?? 'The client could not be created.')
        return
      }

      const servicePrice = fixedResidentialPrice(form.cleaningType, form.propertyType, form.propertySize, prices) ?? 0
      const { data: createdService, error: serviceError } = await supabase
        .from('services')
        .insert({
          client_id: createdClient.id,
          name: form.cleaningType || 'Cleaning service',
          description: form.notes.trim() || null,
          price: servicePrice,
          cleaning_type: form.cleaningType || null,
          property_type: form.propertyType || null,
          property_size: form.propertyType === 'residential' ? form.propertySize || null : null,
          service_date: form.clientDate,
          source: 'manual',
        })
        .select('id')
        .single()

      if (serviceError || !createdService) {
        await supabase.from('clients').delete().eq('id', createdClient.id)
        setSaving(false)
        setActionError(`Could not create the linked service and job: ${serviceError?.message ?? 'Service record was not returned.'}`)
        return
      }

      const { error: jobError } = await supabase.from('jobs').insert({
        client_id: createdClient.id,
        client_name: payload.full_name,
        service_id: createdService.id,
        service_name: form.cleaningType || 'Cleaning service',
        base_amount: servicePrice,
        discount_type: 'none',
        discount_value: 0,
        discount_amount: 0,
        amount: servicePrice,
        job_date: form.clientDate,
        status: 'pending',
        cleaning_type: form.cleaningType || null,
        property_type: form.propertyType || null,
        property_size: form.propertyType === 'residential' ? form.propertySize || null : null,
        notes: form.notes.trim() || null,
      })

      if (jobError) {
        const { error: serviceCleanupError } = await supabase.from('services').delete().eq('id', createdService.id)
        const { error: clientCleanupError } = await supabase.from('clients').delete().eq('id', createdClient.id)
        setSaving(false)
        const cleanupError = serviceCleanupError ?? clientCleanupError
        setActionError(`Could not create the linked job: ${jobError.message}${cleanupError ? ` Cleanup also failed: ${cleanupError.message}` : ''}`)
        return
      }
    }

    setSaving(false)
    setModalOpen(false)
    await Promise.all([clients.refresh(), services.refresh(), jobs.refresh()])
  }

  const remove = async (id: string) => {
    if (!window.confirm('Delete this client record?')) return
    const { error } = await supabase.from('clients').delete().eq('id', id)
    if (error) {
      setActionError(error.message)
      return
    }
    await clients.refresh()
  }

  const exportCsv = () => {
    downloadCsv(csvFilename('essence-clients'), [
      ['Service date', 'Name', 'Phone', 'Email', 'Address', 'Cleaning Type', 'Property Type', 'Property Size', 'Notes', 'Source'],
      ...filtered.map((client) => [
        client.clientDate,
        client.full_name,
        client.phone,
        client.email,
        client.address,
        client.cleaningType,
        propertyLabel(client.propertyType),
        client.propertySize,
        client.notes,
        client.source,
      ]),
    ])
  }

  return (
    <div className="page-stack">
      <PageHeader
        title="Clients"
        description="Clients are ordered by their latest service date or completed job date."
        action={
          <>
            <button className="button button-export" type="button" onClick={exportCsv}>
              <Download size={16} /> Export CSV
            </button>
            <button className="button button-primary" type="button" onClick={openAdd}>
              <Plus size={16} /> Add client
            </button>
          </>
        }
      />

      {(clients.error || actionError) && <div className="alert alert-warning">{actionError || clients.error}</div>}

      <section className="card">
        <div className="table-toolbar">
          <div className="search-box">
            <Search size={17} />
            <input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search by name, phone, email or address"
            />
          </div>
          <span className="count-chip">{filtered.length} clients</span>
        </div>

        {clients.loading ? (
          <Loader label="Loading clients" />
        ) : filtered.length === 0 ? (
          <EmptyState
            icon={<Users size={24} />}
            title="No clients found"
            description="Check and sync form responses from Settings, or add a client manually."
            action={
              <button className="button button-primary button-sm" type="button" onClick={openAdd}>
                <Plus size={15} /> Add client
              </button>
            }
          />
        ) : (
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Service date</th>
                  <th>Client</th>
                  <th>Contact</th>
                  <th>Address</th>
                  <th>Cleaning / property</th>
                  <th>Source</th>
                  <th className="table-actions-head">Actions</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((client) => (
                  <tr key={client.id}>
                    <td>{dateLabel(client.clientDate)}</td>
                    <td>
                      <div className="person-cell">
                        <span className="avatar">{initials(client.full_name)}</span>
                        <div>
                          <strong>{client.full_name}</strong>
                          <span>{client.notes || 'No notes'}</span>
                        </div>
                      </div>
                    </td>
                    <td>
                      <div className="contact-cell">
                        {client.phone && <span><Phone size={13} /> {client.phone}</span>}
                        {client.email && <span><Mail size={13} /> {client.email}</span>}
                      </div>
                    </td>
                    <td>
                      <div className="address-cell">
                        <MapPin size={14} />
                        {client.address || '—'}
                      </div>
                    </td>
                    <td>
                      <div className="cleaning-cell">
                        <span>{client.cleaningType || '—'}</span>
                        {propertyLabel(client.propertyType) && (
                          <span className={`property-badge property-${normalizePropertyType(client.propertyType) || 'residential'}`}>
                            {propertyLabel(client.propertyType)}
                          </span>
                        )}
                      </div>
                      {client.propertySize && <span className="property-size-label">{client.propertySize}</span>}
                    </td>
                    <td><SourceBadge source={client.source} /></td>
                    <td>
                      <div className="row-actions">
                        <button className="icon-button" type="button" aria-label="Edit client" onClick={() => openEdit(client)}>
                          <Pencil size={16} />
                        </button>
                        <button className="icon-button icon-button-danger" type="button" aria-label="Delete client" onClick={() => void remove(client.id)}>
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
        <Modal
          title={editingId ? 'Edit client' : 'Add client'}
          description={editingId
            ? 'Update the client details.'
            : 'A linked service and pending job will be created automatically. You can edit both from their pages.'}
          onClose={() => setModalOpen(false)}
          wide
        >
          <form className="form-grid" onSubmit={(event) => void save(event)}>
            <label className="field">
              <span>Full name</span>
              <input value={form.full_name} onChange={(event) => setForm({ ...form, full_name: event.target.value })} required />
            </label>
            <label className="field">
              <span>Phone number</span>
              <input value={form.phone} onChange={(event) => setForm({ ...form, phone: event.target.value })} required />
            </label>
            <label className="field">
              <span>Date service was rendered</span>
              <input type="date" value={form.clientDate} onChange={(event) => setForm({ ...form, clientDate: event.target.value })} required />
            </label>
            <label className="field field-full">
              <span>Address</span>
              <input value={form.address} onChange={(event) => setForm({ ...form, address: event.target.value })} required />
            </label>
            <label className="field">
              <span>Email</span>
              <input type="email" value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} />
            </label>
            <label className="field">
              <span>Cleaning type</span>
              <select value={form.cleaningType} onChange={(event) => setForm({ ...form, cleaningType: event.target.value })}>
                {CLEANING_OPTIONS.map((option) => <option value={option} key={option}>{option}</option>)}
              </select>
            </label>
            <label className="field">
              <span>Property type</span>
              <select
                value={form.propertyType}
                onChange={(event) => setForm({ ...form, propertyType: event.target.value as '' | PropertyType, propertySize: '' })}
                required
              >
                <option value="">Select one</option>
                {PROPERTY_OPTIONS.map((option) => (
                  <option value={option.value} key={option.value}>{option.label}</option>
                ))}
              </select>
            </label>
            {form.propertyType === 'residential' && (
              <label className="field">
                <span>Residential size</span>
                <select value={form.propertySize} onChange={(event) => setForm({ ...form, propertySize: event.target.value })}>
                  <option value="">Select property size</option>
                  {RESIDENTIAL_SIZES.map((size) => <option value={size} key={size}>{size}</option>)}
                </select>
              </label>
            )}
            <label className="field field-full">
              <span>Notes</span>
              <input value={form.notes} onChange={(event) => setForm({ ...form, notes: event.target.value })} placeholder="Optional details" />
            </label>
            {actionError && <div className="alert alert-error field-full">{actionError}</div>}
            <div className="form-actions field-full">
              <button className="button button-secondary" type="button" onClick={() => setModalOpen(false)}>Cancel</button>
              <button className="button button-primary" type="submit" disabled={saving}>
                {saving ? 'Saving...' : editingId ? 'Save changes' : 'Add client, service and job'}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  )
}
