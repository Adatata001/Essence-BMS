import { useMemo, useState } from 'react'
import type { FormEvent } from 'react'
import { Clock3, Pencil, Plus, Search, Sparkles, Trash2 } from 'lucide-react'
import { useCollection } from '../lib/useCollection'
import { useSheets } from '../context/SheetContext'
import { supabase } from '../lib/supabase'
import { money } from '../lib/format'
import { PageHeader } from '../components/PageHeader'
import { Modal } from '../components/Modal'
import { EmptyState } from '../components/EmptyState'
import { Loader } from '../components/Loader'
import { SourceBadge } from '../components/SourceBadge'
import type { PropertyType, RecordSource, Service } from '../lib/types'

interface ServiceRow {
  id: string
  name: string
  description: string
  price: number
  duration: string
  cleaningType: string
  propertyType: string
  source: RecordSource
}

interface ServiceForm {
  name: string
  description: string
  price: string
  duration: string
  cleaningType: string
  propertyType: '' | PropertyType
}

const emptyForm: ServiceForm = {
  name: '',
  description: '',
  price: '',
  duration: '',
  cleaningType: 'Standard Cleaning',
  propertyType: 'residential',
}

const cleaningOptions = [
  'Standard Cleaning',
  'Residential Cleaning',
  'Business Cleaning',
  'Deep Cleaning',
  'Move-out Cleaning',
  'Other',
]

export function ServicesPage() {
  const services = useCollection<Service>('services', 'name', true)
  const sheets = useSheets()
  const [query, setQuery] = useState('')
  const [form, setForm] = useState<ServiceForm>(emptyForm)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [modalOpen, setModalOpen] = useState(false)
  const [saving, setSaving] = useState(false)
  const [actionError, setActionError] = useState('')

  const rows = useMemo<ServiceRow[]>(() => {
    const manual: ServiceRow[] = services.items.map((service) => ({
      id: service.id,
      name: service.name,
      description: service.description ?? '',
      price: Number(service.price),
      duration: service.duration ?? '',
      cleaningType: service.cleaning_type ?? '',
      propertyType: service.property_type ?? '',
      source: 'manual',
    }))

    const fromSheet: ServiceRow[] = sheets.services
      .filter((service) => service.name)
      .map((service) => ({
        id: `sheet-${service.rowId}`,
        name: service.name,
        description: service.description,
        price: Number(service.price),
        duration: service.duration,
        cleaningType: service.cleaningType,
        propertyType: service.propertyType,
        source: 'sheet',
      }))

    return [...manual, ...fromSheet]
  }, [services.items, sheets.services])

  const filtered = useMemo(() => {
    const search = query.trim().toLowerCase()
    if (!search) return rows
    return rows.filter((service) =>
      `${service.name} ${service.description} ${service.cleaningType}`.toLowerCase().includes(search),
    )
  }, [query, rows])

  const openAdd = () => {
    setForm(emptyForm)
    setEditingId(null)
    setActionError('')
    setModalOpen(true)
  }

  const openEdit = (service: ServiceRow) => {
    const property = service.propertyType.toLowerCase()
    setForm({
      name: service.name,
      description: service.description,
      price: String(service.price),
      duration: service.duration,
      cleaningType: service.cleaningType || 'Other',
      propertyType: property === 'business' ? 'business' : property === 'residential' ? 'residential' : '',
    })
    setEditingId(service.id)
    setActionError('')
    setModalOpen(true)
  }

  const save = async (event: FormEvent) => {
    event.preventDefault()
    setSaving(true)
    setActionError('')

    const payload = {
      name: form.name.trim(),
      description: form.description.trim() || null,
      price: Number(form.price) || 0,
      duration: form.duration.trim() || null,
      cleaning_type: form.cleaningType || null,
      property_type: form.propertyType || null,
    }

    const result = editingId
      ? await supabase.from('services').update(payload).eq('id', editingId)
      : await supabase.from('services').insert(payload)

    setSaving(false)
    if (result.error) {
      setActionError(result.error.message)
      return
    }

    setModalOpen(false)
    await services.refresh()
  }

  const remove = async (id: string) => {
    if (!window.confirm('Delete this service?')) return
    const { error } = await supabase.from('services').delete().eq('id', id)
    if (error) {
      setActionError(error.message)
      return
    }
    await services.refresh()
  }

  return (
    <div className="page-stack">
      <PageHeader
        title="Services"
        description="Service catalogue built from form responses and manual entries."
        action={
          <button className="button button-primary" type="button" onClick={openAdd}>
            <Plus size={16} /> Add service
          </button>
        }
      />

      {(sheets.errors.responses || services.error || actionError) && (
        <div className="alert alert-warning">
          {actionError || services.error || sheets.errors.responses}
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
              placeholder="Search services"
            />
          </div>
          <span className="count-chip">{filtered.length} services</span>
        </div>

        {services.loading ? (
          <Loader label="Loading services" />
        ) : filtered.length === 0 ? (
          <EmptyState
            icon={<Sparkles size={24} />}
            title="No services found"
            description="Add a service manually or connect your Google Form response sheet."
            action={
              <button className="button button-primary button-sm" type="button" onClick={openAdd}>
                <Plus size={15} /> Add service
              </button>
            }
          />
        ) : (
          <div className="service-grid">
            {filtered.map((service) => (
              <article className="service-card" key={service.id}>
                <div className="service-card-top">
                  <span className="service-icon"><Sparkles size={19} /></span>
                  <SourceBadge source={service.source} />
                </div>
                <h3>{service.name}</h3>
                <p>{service.description || 'No description provided.'}</p>
                <div className="service-badges">
                  {service.cleaningType && <span className="category-badge">{service.cleaningType}</span>}
                  {service.propertyType && (
                    <span className={`property-badge property-${service.propertyType.toLowerCase()}`}>
                      {service.propertyType}
                    </span>
                  )}
                </div>
                <div className="service-meta">
                  <strong>{money(service.price)}</strong>
                  {service.duration && (
                    <span><Clock3 size={14} /> {service.duration}</span>
                  )}
                </div>
                {service.source === 'manual' ? (
                  <div className="service-actions">
                    <button className="button button-secondary button-sm" type="button" onClick={() => openEdit(service)}>
                      <Pencil size={14} /> Edit
                    </button>
                    <button
                      className="icon-button icon-button-danger"
                      type="button"
                      aria-label="Delete service"
                      onClick={() => void remove(service.id)}
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                ) : (
                  <p className="read-only-note">Managed in Google Forms</p>
                )}
              </article>
            ))}
          </div>
        )}
      </section>

      {modalOpen && (
        <Modal
          title={editingId ? 'Edit service' : 'Add service'}
          description="Set the standard price used when recording jobs."
          onClose={() => setModalOpen(false)}
          wide
        >
          <form className="form-grid" onSubmit={(event) => void save(event)}>
            <label className="field field-full">
              <span>Service name</span>
              <input
                value={form.name}
                onChange={(event) => setForm({ ...form, name: event.target.value })}
                required
              />
            </label>
            <label className="field">
              <span>Price</span>
              <input
                type="number"
                min="0"
                step="0.01"
                value={form.price}
                onChange={(event) => setForm({ ...form, price: event.target.value })}
                required
              />
            </label>
            <label className="field">
              <span>Duration</span>
              <input
                value={form.duration}
                onChange={(event) => setForm({ ...form, duration: event.target.value })}
                placeholder="e.g. 2 hours"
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
            <label className="field field-full">
              <span>Description</span>
              <textarea
                rows={3}
                value={form.description}
                onChange={(event) => setForm({ ...form, description: event.target.value })}
              />
            </label>
            {actionError && <div className="alert alert-error field-full">{actionError}</div>}
            <div className="form-actions field-full">
              <button className="button button-secondary" type="button" onClick={() => setModalOpen(false)}>
                Cancel
              </button>
              <button className="button button-primary" type="submit" disabled={saving}>
                {saving ? 'Saving...' : editingId ? 'Save changes' : 'Add service'}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  )
}
