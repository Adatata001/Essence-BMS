import { useMemo, useState } from 'react'
import type { FormEvent } from 'react'
import { Download, Mail, MapPin, Pencil, Phone, Plus, Search, Trash2, Users } from 'lucide-react'
import { useCollection } from '../lib/useCollection'
import { useSheets } from '../context/SheetContext'
import { supabase } from '../lib/supabase'
import { initials } from '../lib/format'
import { PageHeader } from '../components/PageHeader'
import { Modal } from '../components/Modal'
import { EmptyState } from '../components/EmptyState'
import { Loader } from '../components/Loader'
import { SourceBadge } from '../components/SourceBadge'
import type { Client, PropertyType, RecordSource } from '../lib/types'

interface ClientRow {
  id: string
  full_name: string
  phone: string
  email: string
  address: string
  cleaningType: string
  propertyType: string
  notes: string
  source: RecordSource
  created_at: string
}

interface ClientForm {
  full_name: string
  phone: string
  email: string
  address: string
  cleaningType: string
  propertyType: '' | PropertyType
  notes: string
}

const emptyForm: ClientForm = {
  full_name: '',
  phone: '',
  email: '',
  address: '',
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

export function ClientsPage() {
  const clients = useCollection<Client>('clients', 'created_at')
  const sheets = useSheets()
  const [query, setQuery] = useState('')
  const [form, setForm] = useState<ClientForm>(emptyForm)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [modalOpen, setModalOpen] = useState(false)
  const [saving, setSaving] = useState(false)
  const [actionError, setActionError] = useState('')

  const rows = useMemo<ClientRow[]>(() => {
    const manual: ClientRow[] = clients.items.map((client) => ({
      id: client.id,
      full_name: client.full_name,
      phone: client.phone ?? '',
      email: client.email ?? '',
      address: client.address ?? '',
      cleaningType: client.cleaning_type ?? '',
      propertyType: client.property_type ?? '',
      notes: client.notes ?? '',
      source: 'manual',
      created_at: client.created_at,
    }))

    const fromSheet: ClientRow[] = sheets.clients
      .filter((client) => client.name)
      .map((client) => ({
        id: `sheet-${client.rowId}`,
        full_name: client.name,
        phone: client.phone,
        email: client.email,
        address: client.address,
        cleaningType: client.cleaningType,
        propertyType: client.propertyType,
        notes: client.notes,
        source: 'sheet',
        created_at: '',
      }))

    return [...manual, ...fromSheet]
  }, [clients.items, sheets.clients])

  const filtered = useMemo(() => {
    const search = query.trim().toLowerCase()
    if (!search) return rows
    return rows.filter((client) =>
      [client.full_name, client.phone, client.email, client.address, client.cleaningType]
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
    const property = client.propertyType.toLowerCase()
    setForm({
      full_name: client.full_name,
      phone: client.phone,
      email: client.email,
      address: client.address,
      cleaningType: client.cleaningType || 'Other',
      propertyType: property === 'business' ? 'business' : property === 'residential' ? 'residential' : '',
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
      cleaning_type: form.cleaningType || null,
      property_type: form.propertyType || null,
      notes: form.notes.trim() || null,
    }

    const result = editingId
      ? await supabase.from('clients').update(payload).eq('id', editingId)
      : await supabase.from('clients').insert(payload)

    setSaving(false)
    if (result.error) {
      setActionError(result.error.message)
      return
    }

    setModalOpen(false)
    await clients.refresh()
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
    const header = ['Name', 'Phone', 'Email', 'Address', 'Cleaning Type', 'Property Type', 'Notes', 'Source']
    const escape = (value: string) => `"${value.replace(/"/g, '""')}"`
    const lines = filtered.map((client) =>
      [
        client.full_name,
        client.phone,
        client.email,
        client.address,
        client.cleaningType,
        client.propertyType,
        client.notes,
        client.source,
      ]
        .map(escape)
        .join(','),
    )
    const blob = new Blob([[header.join(','), ...lines].join('\n')], { type: 'text/csv' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = 'essence-clients.csv'
    link.click()
    URL.revokeObjectURL(url)
  }

  return (
    <div className="page-stack">
      <PageHeader
        title="Clients"
        description="Form responses and manual records in one customer list."
        action={
          <>
            <button className="button button-secondary" type="button" onClick={exportCsv}>
              <Download size={16} /> Export
            </button>
            <button className="button button-primary" type="button" onClick={openAdd}>
              <Plus size={16} /> Add client
            </button>
          </>
        }
      />

      {(sheets.errors.responses || clients.error || actionError) && (
        <div className="alert alert-warning">
          {actionError || clients.error || sheets.errors.responses}
        </div>
      )}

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
            description="Add a client manually or connect your Google Form response sheet."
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
                  <th>Client</th>
                  <th>Contact</th>
                  <th>Address</th>
                  <th>Cleaning</th>
                  <th>Source</th>
                  <th className="table-actions-head">Actions</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((client) => (
                  <tr key={client.id}>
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
                        {client.propertyType && (
                          <span className={`property-badge property-${client.propertyType.toLowerCase()}`}>
                            {client.propertyType}
                          </span>
                        )}
                      </div>
                    </td>
                    <td><SourceBadge source={client.source} /></td>
                    <td>
                      {client.source === 'manual' ? (
                        <div className="row-actions">
                          <button
                            className="icon-button"
                            type="button"
                            aria-label="Edit client"
                            onClick={() => openEdit(client)}
                          >
                            <Pencil size={16} />
                          </button>
                          <button
                            className="icon-button icon-button-danger"
                            type="button"
                            aria-label="Delete client"
                            onClick={() => void remove(client.id)}
                          >
                            <Trash2 size={16} />
                          </button>
                        </div>
                      ) : (
                        <span className="muted">Read only</span>
                      )}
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
          description="Use this for customers who did not submit the Google Form."
          onClose={() => setModalOpen(false)}
          wide
        >
          <form className="form-grid" onSubmit={(event) => void save(event)}>
            <label className="field">
              <span>Full name</span>
              <input
                value={form.full_name}
                onChange={(event) => setForm({ ...form, full_name: event.target.value })}
                required
              />
            </label>
            <label className="field">
              <span>Phone number</span>
              <input
                value={form.phone}
                onChange={(event) => setForm({ ...form, phone: event.target.value })}
                required
              />
            </label>
            <label className="field field-full">
              <span>Address</span>
              <input
                value={form.address}
                onChange={(event) => setForm({ ...form, address: event.target.value })}
                required
              />
            </label>
            <label className="field">
              <span>Email</span>
              <input
                type="email"
                value={form.email}
                onChange={(event) => setForm({ ...form, email: event.target.value })}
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
                {saving ? 'Saving...' : editingId ? 'Save changes' : 'Add client'}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  )
}
