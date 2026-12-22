import { useMemo, useState } from 'react'
import type { FormEvent } from 'react'
import { CreditCard, Download, Pencil, Plus, Search, Trash2 } from 'lucide-react'
import { useCollection } from '../lib/useCollection'
import { supabase } from '../lib/supabase'
import { dateLabel, money, todayInput } from '../lib/format'
import { csvFilename, downloadCsv } from '../lib/csv'
import { PageHeader } from '../components/PageHeader'
import { Modal } from '../components/Modal'
import { EmptyState } from '../components/EmptyState'
import { Loader } from '../components/Loader'
import type { Client, Expense } from '../lib/types'

interface ExpenseForm {
  clientId: string
  category: string
  amount: string
  expenseDate: string
  notes: string
}

const emptyForm: ExpenseForm = {
  clientId: '',
  category: 'Transport',
  amount: '',
  expenseDate: todayInput(),
  notes: '',
}

const categories = ['Transport', 'Feeding', 'Equipment', 'Supplies', 'Fuel', 'Airtime', 'Other']

export function ExpensesPage() {
  const expenses = useCollection<Expense>('expenses', 'expense_date')
  const clients = useCollection<Client>('clients', 'full_name', true)
  const [query, setQuery] = useState('')
  const [form, setForm] = useState<ExpenseForm>(emptyForm)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [modalOpen, setModalOpen] = useState(false)
  const [saving, setSaving] = useState(false)
  const [actionError, setActionError] = useState('')

  const filtered = useMemo(() => {
    const search = query.trim().toLowerCase()
    return expenses.items.filter((item) =>
      !search || `${item.category} ${item.notes ?? ''} ${clients.items.find((client) => client.id === item.client_id)?.full_name ?? ''}`.toLowerCase().includes(search),
    )
  }, [clients.items, expenses.items, query])

  const total = expenses.items.reduce((sum, item) => sum + Number(item.amount), 0)
  const thisMonth = new Date().toISOString().slice(0, 7)
  const monthlyTotal = expenses.items
    .filter((item) => item.expense_date?.startsWith(thisMonth))
    .reduce((sum, item) => sum + Number(item.amount), 0)

  const openAdd = () => {
    setForm(emptyForm)
    setEditingId(null)
    setActionError('')
    setModalOpen(true)
  }

  const openEdit = (item: Expense) => {
    setForm({
      clientId: item.client_id ?? '',
      category: item.category,
      amount: String(item.amount),
      expenseDate: item.expense_date,
      notes: item.notes ?? '',
    })
    setEditingId(item.id)
    setActionError('')
    setModalOpen(true)
  }

  const save = async (event: FormEvent) => {
    event.preventDefault()
    setSaving(true)
    setActionError('')

    const payload = {
      client_id: form.clientId || null,
      category: form.category.trim() || 'Other',
      amount: Number(form.amount) || 0,
      expense_date: form.expenseDate,
      notes: form.notes.trim() || null,
    }

    const result = editingId
      ? await supabase.from('expenses').update(payload).eq('id', editingId)
      : await supabase.from('expenses').insert(payload)

    setSaving(false)
    if (result.error) {
      setActionError(result.error.message)
      return
    }

    setModalOpen(false)
    await expenses.refresh()
  }

  const remove = async (id: string) => {
    if (!window.confirm('Delete this expense?')) return
    const { error } = await supabase.from('expenses').delete().eq('id', id)
    if (error) {
      setActionError(error.message)
      return
    }
    await expenses.refresh()
  }

  const exportCsv = () => {
    downloadCsv(csvFilename('essence-expenses'), [
      ['Date', 'Client', 'Category', 'Amount', 'Notes'],
      ...filtered.map((item) => [item.expense_date, clients.items.find((client) => client.id === item.client_id)?.full_name ?? '', item.category, Number(item.amount), item.notes ?? '']),
    ])
  }

  return (
    <div className="page-stack">
      <PageHeader
        title="Expenses"
        description="Track transport, feeding, equipment and other running costs."
        action={
          <>
            <button className="button button-export" type="button" onClick={exportCsv}>
              <Download size={16} /> Export CSV
            </button>
            <button className="button button-primary" type="button" onClick={openAdd}>
              <Plus size={16} /> Add expense
            </button>
          </>
        }
      />

      <div className="inline-summary">
        <div><span>All-time expenses</span><strong>{money(total)}</strong></div>
        <div><span>This month</span><strong>{money(monthlyTotal)}</strong></div>
        <div><span>Records</span><strong>{expenses.items.length}</strong></div>
      </div>

      {(expenses.error || actionError) && (
        <div className="alert alert-error">{actionError || expenses.error}</div>
      )}

      <section className="card">
        <div className="table-toolbar">
          <div className="search-box">
            <Search size={17} />
            <input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search client, category or note"
            />
          </div>
          <span className="count-chip">{filtered.length} records</span>
        </div>

        {expenses.loading ? (
          <Loader label="Loading expenses" />
        ) : filtered.length === 0 ? (
          <EmptyState
            icon={<CreditCard size={24} />}
            title="No expenses recorded"
            description="Add transport, feeding, equipment and other costs to see true profit."
            action={
              <button className="button button-primary button-sm" type="button" onClick={openAdd}>
                <Plus size={15} /> Add expense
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
                  <th>Category</th>
                  <th>Note</th>
                  <th>Amount</th>
                  <th className="table-actions-head">Actions</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((item) => (
                  <tr key={item.id}>
                    <td>{dateLabel(item.expense_date)}</td>
                    <td>{clients.items.find((client) => client.id === item.client_id)?.full_name ?? <span className="muted-value">General</span>}</td>
                    <td><span className="category-badge">{item.category}</span></td>
                    <td className="muted">{item.notes || '—'}</td>
                    <td><strong className="negative">-{money(item.amount)}</strong></td>
                    <td>
                      <div className="row-actions">
                        <button className="icon-button" type="button" aria-label="Edit expense" onClick={() => openEdit(item)}>
                          <Pencil size={16} />
                        </button>
                        <button className="icon-button icon-button-danger" type="button" aria-label="Delete expense" onClick={() => void remove(item.id)}>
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
          title={editingId ? 'Edit expense' : 'Add expense'}
          description="Record transport, feeding, equipment and other operating costs."
          onClose={() => setModalOpen(false)}
        >
          <form className="form-grid" onSubmit={(event) => void save(event)}>
            <label className="field field-full">
              <span>Client</span>
              <select value={form.clientId} onChange={(event) => setForm({ ...form, clientId: event.target.value })}>
                <option value="">General business expense</option>
                {clients.items.map((client) => <option value={client.id} key={client.id}>{client.full_name}</option>)}
              </select>
            </label>
            <label className="field field-full">
              <span>Category</span>
              <select
                value={form.category}
                onChange={(event) => setForm({ ...form, category: event.target.value })}
                required
              >
                {categories.map((category) => <option value={category} key={category}>{category}</option>)}
              </select>
            </label>
            <label className="field">
              <span>Amount</span>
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
                value={form.expenseDate}
                onChange={(event) => setForm({ ...form, expenseDate: event.target.value })}
                required
              />
            </label>
            <label className="field field-full">
              <span>Note</span>
              <textarea
                rows={3}
                value={form.notes}
                onChange={(event) => setForm({ ...form, notes: event.target.value })}
                placeholder="e.g. Transport to Ikeja job"
              />
            </label>
            {actionError && <div className="alert alert-error field-full">{actionError}</div>}
            <div className="form-actions field-full">
              <button className="button button-secondary" type="button" onClick={() => setModalOpen(false)}>
                Cancel
              </button>
              <button className="button button-primary" type="submit" disabled={saving}>
                {saving ? 'Saving...' : editingId ? 'Save changes' : 'Add expense'}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  )
}
