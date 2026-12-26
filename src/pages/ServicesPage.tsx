import { useMemo, useState } from 'react'
import type { FormEvent } from 'react'
import { Clock3, Download, Pencil, Plus, Search, Sparkles, Trash2 } from 'lucide-react'
import { useCollection } from '../lib/useCollection'
import { supabase } from '../lib/supabase'
import { dateLabel, money, todayInput } from '../lib/format'
import { csvFilename, downloadCsv } from '../lib/csv'
import { CLEANING_OPTIONS, PROPERTY_OPTIONS, normalizePropertyType, propertyLabel } from '../lib/cleaning'
import { fixedResidentialPrice, normalizeResidentialSize, RESIDENTIAL_SIZES } from '../lib/pricing'
import { PageHeader } from '../components/PageHeader'
import { Modal } from '../components/Modal'
import { EmptyState } from '../components/EmptyState'
import { Loader } from '../components/Loader'
import { SourceBadge } from '../components/SourceBadge'
import { renderedServiceDate } from '../lib/serviceDates'
import { useResidentialPricing } from '../context/PricingContext'
import type { Client, Job, PropertyType, Service } from '../lib/types'

interface ServiceForm {
  clientId: string
  name: string
  description: string
  price: string
  duration: string
  cleaningType: string
  propertyType: '' | PropertyType
  propertySize: string
  serviceDate: string
}

const emptyForm: ServiceForm = {
  clientId: '',
  name: '',
  description: '',
  price: '',
  duration: '',
  cleaningType: 'Standard Cleaning',
  propertyType: 'residential',
  propertySize: '',
  serviceDate: todayInput(),
}

export function ServicesPage() {
  const { prices } = useResidentialPricing()
  const services = useCollection<Service>('services', 'service_date')
  const clients = useCollection<Client>('clients', 'full_name', true)
  const jobs = useCollection<Job>('jobs', 'job_date')
  const [query, setQuery] = useState('')
  const [form, setForm] = useState<ServiceForm>(emptyForm)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [modalOpen, setModalOpen] = useState(false)
  const [saving, setSaving] = useState(false)
  const [actionError, setActionError] = useState('')

  const renderedDateByService = useMemo(() => {
    return new Map(services.items.map((service) => [service.id, renderedServiceDate(service, jobs.items)]))
  }, [jobs.items, services.items])

  const filtered = useMemo(() => {
    const search = query.trim().toLowerCase()
    return services.items
      .filter((service) => !search ||
        `${service.name} ${service.description ?? ''} ${service.cleaning_type ?? ''} ${propertyLabel(service.property_type)} ${clients.items.find((client) => client.id === service.client_id)?.full_name ?? ''}`
          .toLowerCase()
          .includes(search))
      .sort((first, second) =>
        (renderedDateByService.get(second.id) ?? '').localeCompare(renderedDateByService.get(first.id) ?? ''),
      )
  }, [clients.items, query, renderedDateByService, services.items])

  const openAdd = () => {
    setForm(emptyForm)
    setEditingId(null)
    setActionError('')
    setModalOpen(true)
  }

  const openEdit = (service: Service) => {
    setForm({
      clientId: service.client_id ?? '',
      name: service.name,
      description: service.description ?? '',
      price: String(service.price),
      duration: service.duration ?? '',
      cleaningType: service.cleaning_type || 'Standard Cleaning',
      propertyType: normalizePropertyType(service.property_type ?? ''),
      propertySize: normalizeResidentialSize(service.property_size),
      serviceDate: renderedDateByService.get(service.id) ?? service.service_date,
    })
    setEditingId(service.id)
    setActionError('')
    setModalOpen(true)
  }

  const save = async (event: FormEvent) => {
    event.preventDefault()
    setSaving(true)
    setActionError('')
    const fixedPrice = fixedResidentialPrice(form.cleaningType, form.propertyType, form.propertySize, prices)
    const payload = {
      client_id: form.clientId || null,
      name: form.name.trim(),
      description: form.description.trim() || null,
      price: fixedPrice ?? (Number(form.price) || 0),
      duration: form.duration.trim() || null,
      cleaning_type: form.cleaningType || null,
      property_type: form.propertyType || null,
      property_size: form.propertyType === 'residential' ? form.propertySize || null : null,
      service_date: form.serviceDate,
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
    if (error) setActionError(error.message)
    else await services.refresh()
  }

  const exportCsv = () => {
    downloadCsv(csvFilename('essence-services'), [
      ['Date service was rendered', 'Client', 'Service', 'Cleaning Type', 'Property Type', 'Property Size', 'Price', 'Duration', 'Additional services', 'Source'],
      ...filtered.map((service) => [
        renderedDateByService.get(service.id) ?? service.service_date,
        clients.items.find((client) => client.id === service.client_id)?.full_name ?? '',
        service.name,
        service.cleaning_type ?? '',
        propertyLabel(service.property_type),
        service.property_size ?? '',
        Number(service.price),
        service.duration ?? '',
        service.description ?? '',
        service.source,
      ]),
    ])
  }

  return (
    <div className="page-stack">
      <PageHeader
        title="Services"
        description="Services are ordered by the date the cleaning was carried out."
        action={
          <>
            <button className="button button-export" type="button" onClick={exportCsv}>
              <Download size={16} /> Export CSV
            </button>
            <button className="button button-primary" type="button" onClick={openAdd}>
              <Plus size={16} /> Add service
            </button>
          </>
        }
      />

      {(services.error || jobs.error || actionError) && <div className="alert alert-warning">{actionError || services.error || jobs.error}</div>}

      <section className="card">
        <div className="table-toolbar">
          <div className="search-box">
            <Search size={17} />
            <input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search services" />
          </div>
          <span className="count-chip">{filtered.length} services</span>
        </div>

        {services.loading || jobs.loading ? (
          <Loader label="Loading services" />
        ) : filtered.length === 0 ? (
          <EmptyState
            icon={<Sparkles size={24} />}
            title="No services found"
            description="Add a service or sync new form responses from Settings."
            action={<button className="button button-primary button-sm" type="button" onClick={openAdd}><Plus size={15} /> Add service</button>}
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
                <div className="service-client-line">
                  <span>Client</span>
                  <strong>{clients.items.find((client) => client.id === service.client_id)?.full_name ?? 'General service'}</strong>
                  <span className="service-date">{dateLabel(renderedDateByService.get(service.id) ?? service.service_date)}</span>
                </div>
                <p>{service.description || 'No additional services recorded.'}</p>
                <div className="service-badges">
                  {service.cleaning_type && <span className="category-badge">{service.cleaning_type}</span>}
                  {propertyLabel(service.property_type ?? '') && (
                    <span className={`property-badge property-${normalizePropertyType(service.property_type ?? '') || 'residential'}`}>
                      {propertyLabel(service.property_type ?? '')}
                    </span>
                  )}
                  {service.property_size && <span className="category-badge">{service.property_size}</span>}
                </div>
                <div className="service-meta">
                  <strong>{money(service.price)}</strong>
                  {service.duration && <span><Clock3 size={14} /> {service.duration}</span>}
                </div>
                <div className="service-actions">
                  <button className="button button-secondary button-sm" type="button" onClick={() => openEdit(service)}>
                    <Pencil size={14} /> Edit
                  </button>
                  <button className="icon-button icon-button-danger" type="button" aria-label="Delete service" onClick={() => void remove(service.id)}>
                    <Trash2 size={15} />
                  </button>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      {modalOpen && (
        <Modal
          title={editingId ? 'Edit service' : 'Add service'}
          description="Residential prices follow your fixed list. Office prices are custom quotations."
          onClose={() => setModalOpen(false)}
          wide
        >
          <form className="form-grid" onSubmit={(event) => void save(event)}>
            <label className="field">
              <span>Client</span>
              <select value={form.clientId} onChange={(event) => setForm({ ...form, clientId: event.target.value })}>
                <option value="">General service / no client</option>
                {clients.items.map((client) => <option value={client.id} key={client.id}>{client.full_name}</option>)}
              </select>
            </label>
            <label className="field">
              <span>Date service was rendered</span>
              <input type="date" value={form.serviceDate} onChange={(event) => setForm({ ...form, serviceDate: event.target.value })} required />
            </label>
            <label className="field field-full">
              <span>Service name</span>
              <input value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} required />
            </label>
            <label className="field">
              <span>Price</span>
              <input type="number" min="0" step="0.01" value={fixedResidentialPrice(form.cleaningType, form.propertyType, form.propertySize, prices) ?? form.price} onChange={(event) => setForm({ ...form, price: event.target.value })} readOnly={form.propertyType === 'residential'} required />
            </label>
            <label className="field">
              <span>Duration</span>
              <input value={form.duration} onChange={(event) => setForm({ ...form, duration: event.target.value })} placeholder="e.g. 2 hours" />
            </label>
            <label className="field">
              <span>Cleaning type</span>
              <select value={form.cleaningType} onChange={(event) => setForm({ ...form, cleaningType: event.target.value, price: String(fixedResidentialPrice(event.target.value, form.propertyType, form.propertySize, prices) ?? form.price) })}>
                {CLEANING_OPTIONS.map((option) => <option value={option} key={option}>{option}</option>)}
              </select>
            </label>
            <label className="field">
              <span>Property type</span>
              <select value={form.propertyType} onChange={(event) => {
                const propertyType = event.target.value as '' | PropertyType
                setForm({ ...form, propertyType, propertySize: propertyType === 'residential' ? form.propertySize : '', price: propertyType === 'residential' ? String(fixedResidentialPrice(form.cleaningType, propertyType, form.propertySize, prices) ?? '') : '' })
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
                  setForm({ ...form, propertySize, price: price === null ? '' : String(price) })
                }} required>
                  <option value="">Select property size</option>
                  {RESIDENTIAL_SIZES.map((size) => <option value={size} key={size}>{size}</option>)}
                </select>
              </label>
            )}
            <label className="field field-full">
              <span>Additional services</span>
              <textarea rows={3} value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} />
            </label>
            {actionError && <div className="alert alert-error field-full">{actionError}</div>}
            <div className="form-actions field-full">
              <button className="button button-secondary" type="button" onClick={() => setModalOpen(false)}>Cancel</button>
              <button className="button button-primary" type="submit" disabled={saving}>{saving ? 'Saving...' : editingId ? 'Save changes' : 'Add service'}</button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  )
}
