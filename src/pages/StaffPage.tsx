import { useMemo, useState } from 'react'
import type { FormEvent } from 'react'
import { BadgeCheck, Download, Pencil, Plus, Trash2, UserCog, Wallet } from 'lucide-react'
import { useCollection } from '../lib/useCollection'
import { supabase } from '../lib/supabase'
import { dateLabel, money, todayInput } from '../lib/format'
import { csvFilename, downloadCsv } from '../lib/csv'
import { PageHeader } from '../components/PageHeader'
import { Modal } from '../components/Modal'
import { EmptyState } from '../components/EmptyState'
import { Loader } from '../components/Loader'
import type { PayFrequency, SalaryPayment, StaffMember } from '../lib/types'

interface StaffForm {
  fullName: string
  role: string
  phone: string
  email: string
  employmentType: string
  salaryAmount: string
  payFrequency: PayFrequency
  startDate: string
  active: boolean
}

interface PaymentForm {
  staffId: string
  amount: string
  paymentDate: string
  periodLabel: string
  notes: string
}

const emptyStaff: StaffForm = {
  fullName: '',
  role: '',
  phone: '',
  email: '',
  employmentType: '',
  salaryAmount: '',
  payFrequency: 'monthly',
  startDate: todayInput(),
  active: true,
}

const emptyPayment: PaymentForm = {
  staffId: '',
  amount: '',
  paymentDate: todayInput(),
  periodLabel: '',
  notes: '',
}

export function StaffPage() {
  const staff = useCollection<StaffMember>('staff', 'full_name', true)
  const payments = useCollection<SalaryPayment>('salary_payments', 'payment_date')
  const [staffForm, setStaffForm] = useState<StaffForm>(emptyStaff)
  const [paymentForm, setPaymentForm] = useState<PaymentForm>(emptyPayment)
  const [editingStaffId, setEditingStaffId] = useState<string | null>(null)
  const [editingPaymentId, setEditingPaymentId] = useState<string | null>(null)
  const [staffModalOpen, setStaffModalOpen] = useState(false)
  const [paymentModalOpen, setPaymentModalOpen] = useState(false)
  const [saving, setSaving] = useState(false)
  const [actionError, setActionError] = useState('')

  const staffNames = useMemo(
    () => new Map(staff.items.map((member) => [member.id, member.full_name])),
    [staff.items],
  )

  const payrollSummary = useMemo(() => {
    const paid = payments.items.reduce((sum, item) => sum + Number(item.amount), 0)
    const monthlyEstimate = staff.items
      .filter((member) => member.active)
      .reduce((sum, member) => {
        const amount = Number(member.salary_amount)
        if (member.pay_frequency === 'weekly') return sum + amount * 4
        if (member.pay_frequency === 'per_job') return sum
        return sum + amount
      }, 0)
    return { paid, monthlyEstimate }
  }, [payments.items, staff.items])

  const openAddStaff = () => {
    setStaffForm(emptyStaff)
    setEditingStaffId(null)
    setActionError('')
    setStaffModalOpen(true)
  }

  const openEditStaff = (member: StaffMember) => {
    setStaffForm({
      fullName: member.full_name,
      role: member.role ?? '',
      phone: member.phone ?? '',
      email: member.email ?? '',
      employmentType: member.employment_type ?? '',
      salaryAmount: String(member.salary_amount),
      payFrequency: member.pay_frequency,
      startDate: member.start_date,
      active: member.active,
    })
    setEditingStaffId(member.id)
    setActionError('')
    setStaffModalOpen(true)
  }

  const saveStaff = async (event: FormEvent) => {
    event.preventDefault()
    setSaving(true)
    setActionError('')

    const payload = {
      full_name: staffForm.fullName.trim(),
      role: staffForm.role.trim() || null,
      phone: staffForm.phone.trim() || null,
      email: staffForm.email.trim() || null,
      employment_type: staffForm.employmentType.trim() || null,
      salary_amount: Number(staffForm.salaryAmount) || 0,
      pay_frequency: staffForm.payFrequency,
      start_date: staffForm.startDate,
      active: staffForm.active,
    }

    const result = editingStaffId
      ? await supabase.from('staff').update(payload).eq('id', editingStaffId)
      : await supabase.from('staff').insert(payload)

    setSaving(false)
    if (result.error) {
      setActionError(result.error.message)
      return
    }

    setStaffModalOpen(false)
    await staff.refresh()
  }

  const removeStaff = async (id: string) => {
    if (!window.confirm('Delete this staff member and their payment records?')) return
    const { error } = await supabase.from('staff').delete().eq('id', id)
    if (error) {
      setActionError(error.message)
      return
    }
    await staff.refresh()
    await payments.refresh()
  }

  const openAddPayment = (member?: StaffMember) => {
    setPaymentForm({
      ...emptyPayment,
      staffId: member?.id ?? staff.items[0]?.id ?? '',
      amount: member ? String(member.salary_amount) : '',
    })
    setEditingPaymentId(null)
    setActionError('')
    setPaymentModalOpen(true)
  }

  const openEditPayment = (payment: SalaryPayment) => {
    setPaymentForm({
      staffId: payment.staff_id,
      amount: String(payment.amount),
      paymentDate: payment.payment_date,
      periodLabel: payment.period_label ?? '',
      notes: payment.notes ?? '',
    })
    setEditingPaymentId(payment.id)
    setActionError('')
    setPaymentModalOpen(true)
  }

  const savePayment = async (event: FormEvent) => {
    event.preventDefault()
    setSaving(true)
    setActionError('')

    const payload = {
      staff_id: paymentForm.staffId,
      amount: Number(paymentForm.amount) || 0,
      payment_date: paymentForm.paymentDate,
      period_label: paymentForm.periodLabel.trim() || null,
      notes: paymentForm.notes.trim() || null,
    }

    const result = editingPaymentId
      ? await supabase.from('salary_payments').update(payload).eq('id', editingPaymentId)
      : await supabase.from('salary_payments').insert(payload)

    setSaving(false)
    if (result.error) {
      setActionError(result.error.message)
      return
    }

    setPaymentModalOpen(false)
    await payments.refresh()
  }

  const removePayment = async (id: string) => {
    if (!window.confirm('Delete this salary payment record?')) return
    const { error } = await supabase.from('salary_payments').delete().eq('id', id)
    if (error) {
      setActionError(error.message)
      return
    }
    await payments.refresh()
  }

  return (
    <div className="page-stack">
      <PageHeader
        title="Staff"
        description="Manage team details, pay frequency and every salary payment."
        action={
          <div className="button-group">
            <button className="button button-secondary" type="button" onClick={() => {
              downloadCsv(csvFilename('essence-staff'), [
                ['Name','Role','Phone','Email','Employment Type','Salary Amount','Pay Frequency','Start Date','Active'],
                ...staff.items.map((m) => [m.full_name, m.role ?? '', m.phone ?? '', m.email ?? '', m.employment_type ?? '', Number(m.salary_amount), m.pay_frequency, m.start_date, m.active ? 'Yes' : 'No'])
              ])
            }}>
              <Download size={16} /> Export staff CSV
            </button>
            <button className="button button-secondary" type="button" onClick={() => {
              downloadCsv(csvFilename('essence-salary-payments'), [
                ['Payment Date','Staff','Amount','Period','Notes'],
                ...payments.items.map((p) => [p.payment_date, staffNames.get(p.staff_id) ?? 'Staff member', Number(p.amount), p.period_label ?? '', p.notes ?? ''])
              ])
            }}>
              <Download size={16} /> Export payments CSV
            </button>
            <button className="button button-secondary" type="button" onClick={() => openAddPayment()}>
              <Wallet size={16} /> Pay salary
            </button>
            <button className="button button-primary" type="button" onClick={openAddStaff}>
              <Plus size={16} /> Add staff
            </button>
          </div>
        }
      />

      <div className="inline-summary">
        <div><span>Team members</span><strong>{staff.items.length}</strong></div>
        <div><span>Active staff</span><strong>{staff.items.filter((member) => member.active).length}</strong></div>
        <div><span>Estimated monthly salary</span><strong>{money(payrollSummary.monthlyEstimate)}</strong></div>
        <div><span>Salaries paid to date</span><strong>{money(payrollSummary.paid)}</strong></div>
      </div>

      {(staff.error || payments.error || actionError) && (
        <div className="alert alert-error">{actionError || staff.error || payments.error}</div>
      )}

      <section className="card">
        <div className="card-header">
          <div>
            <h3>Team members</h3>
            <p>Weekly, monthly or per job payment structures</p>
          </div>
        </div>

        {staff.loading ? (
          <Loader label="Loading staff" />
        ) : staff.items.length === 0 ? (
          <EmptyState
            icon={<UserCog size={24} />}
            title="No staff added"
            description="Add team members and record salary payments as they happen."
            action={
              <button className="button button-primary button-sm" type="button" onClick={openAddStaff}>
                <Plus size={15} /> Add staff
              </button>
            }
          />
        ) : (
          <div className="staff-grid">
            {staff.items.map((member) => (
              <article className="staff-card" key={member.id}>
                <div className="staff-card-head">
                  <div className="staff-avatar">
                    {member.full_name
                      .split(' ')
                      .slice(0, 2)
                      .map((part) => part[0]?.toUpperCase())
                      .join('')}
                  </div>
                  <div>
                    <h4>{member.full_name}</h4>
                    <p>{member.role || member.employment_type || 'Team member'}</p>
                  </div>
                  <span className={`active-dot ${member.active ? 'active' : ''}`} />
                </div>
                <div className="staff-details">
                  <div><span>Salary</span><strong>{money(member.salary_amount)}</strong></div>
                  <div><span>Frequency</span><strong className="capitalize">{member.pay_frequency.replace('_', ' ')}</strong></div>
                  <div><span>Phone</span><strong>{member.phone || '—'}</strong></div>
                  <div><span>Started</span><strong>{dateLabel(member.start_date)}</strong></div>
                </div>
                <div className="staff-actions">
                  <button className="button button-secondary button-sm" type="button" onClick={() => openAddPayment(member)}>
                    <Wallet size={14} /> Pay
                  </button>
                  <button
                    className="icon-button"
                    type="button"
                    aria-label="Edit staff member"
                    onClick={() => openEditStaff(member)}
                  >
                    <Pencil size={15} />
                  </button>
                  <button
                    className="icon-button icon-button-danger"
                    type="button"
                    aria-label="Delete staff member"
                    onClick={() => void removeStaff(member.id)}
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      <section className="card">
        <div className="card-header">
          <div>
            <h3>Salary payment history</h3>
            <p>Date, amount and period for every payment made</p>
          </div>
        </div>

        {payments.loading ? (
          <Loader label="Loading salary payments" />
        ) : payments.items.length === 0 ? (
          <EmptyState
            icon={<BadgeCheck size={24} />}
            title="No salary payments yet"
            description="Record a payment to include it in profit and loss."
          />
        ) : (
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Staff</th>
                  <th>Period</th>
                  <th>Amount</th>
                  <th className="table-actions-head">Actions</th>
                </tr>
              </thead>
              <tbody>
                {payments.items.map((payment) => (
                  <tr key={payment.id}>
                    <td>{dateLabel(payment.payment_date)}</td>
                    <td><strong>{staffNames.get(payment.staff_id) ?? 'Staff member'}</strong></td>
                    <td className="muted">{payment.period_label || payment.notes || '—'}</td>
                    <td><strong>{money(payment.amount)}</strong></td>
                    <td>
                      <div className="row-actions">
                        <button
                          className="icon-button"
                          type="button"
                          aria-label="Edit salary payment"
                          onClick={() => openEditPayment(payment)}
                        >
                          <Pencil size={16} />
                        </button>
                        <button
                          className="icon-button icon-button-danger"
                          type="button"
                          aria-label="Delete salary payment"
                          onClick={() => void removePayment(payment.id)}
                        >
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

      {staffModalOpen && (
        <Modal
          title={editingStaffId ? 'Edit staff member' : 'Add staff member'}
          description="Set how this person is paid so payroll stays predictable."
          onClose={() => setStaffModalOpen(false)}
          wide
        >
          <form className="form-grid" onSubmit={(event) => void saveStaff(event)}>
            <label className="field">
              <span>Full name</span>
              <input
                value={staffForm.fullName}
                onChange={(event) => setStaffForm({ ...staffForm, fullName: event.target.value })}
                required
              />
            </label>
            <label className="field">
              <span>Role</span>
              <input
                value={staffForm.role}
                onChange={(event) => setStaffForm({ ...staffForm, role: event.target.value })}
                placeholder="e.g. Cleaner"
              />
            </label>
            <label className="field">
              <span>Phone</span>
              <input
                value={staffForm.phone}
                onChange={(event) => setStaffForm({ ...staffForm, phone: event.target.value })}
              />
            </label>
            <label className="field">
              <span>Email</span>
              <input
                type="email"
                value={staffForm.email}
                onChange={(event) => setStaffForm({ ...staffForm, email: event.target.value })}
              />
            </label>
            <label className="field">
              <span>Employment type</span>
              <input
                value={staffForm.employmentType}
                onChange={(event) => setStaffForm({ ...staffForm, employmentType: event.target.value })}
                placeholder="e.g. Part-time"
              />
            </label>
            <label className="field">
              <span>Salary amount</span>
              <input
                type="number"
                min="0"
                step="0.01"
                value={staffForm.salaryAmount}
                onChange={(event) => setStaffForm({ ...staffForm, salaryAmount: event.target.value })}
                required
              />
            </label>
            <label className="field">
              <span>Pay frequency</span>
              <select
                value={staffForm.payFrequency}
                onChange={(event) =>
                  setStaffForm({ ...staffForm, payFrequency: event.target.value as PayFrequency })
                }
              >
                <option value="weekly">Weekly</option>
                <option value="monthly">Monthly</option>
                <option value="per_job">Per job</option>
              </select>
            </label>
            <label className="field">
              <span>Start date</span>
              <input
                type="date"
                value={staffForm.startDate}
                onChange={(event) => setStaffForm({ ...staffForm, startDate: event.target.value })}
                required
              />
            </label>
            <label className="checkbox field-full">
              <input
                type="checkbox"
                checked={staffForm.active}
                onChange={(event) => setStaffForm({ ...staffForm, active: event.target.checked })}
              />
              <span>Active staff member</span>
            </label>
            {actionError && <div className="alert alert-error field-full">{actionError}</div>}
            <div className="form-actions field-full">
              <button className="button button-secondary" type="button" onClick={() => setStaffModalOpen(false)}>
                Cancel
              </button>
              <button className="button button-primary" type="submit" disabled={saving}>
                {saving ? 'Saving...' : editingStaffId ? 'Save changes' : 'Add staff'}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {paymentModalOpen && (
        <Modal
          title={editingPaymentId ? 'Edit salary payment' : 'Record salary payment'}
          description="This amount is deducted from profit in your dashboard."
          onClose={() => setPaymentModalOpen(false)}
        >
          <form className="form-grid" onSubmit={(event) => void savePayment(event)}>
            <label className="field field-full">
              <span>Staff member</span>
              <select
                value={paymentForm.staffId}
                onChange={(event) => setPaymentForm({ ...paymentForm, staffId: event.target.value })}
                required
              >
                <option value="">Select staff</option>
                {staff.items.map((member) => (
                  <option value={member.id} key={member.id}>{member.full_name}</option>
                ))}
              </select>
            </label>
            <label className="field">
              <span>Amount paid</span>
              <input
                type="number"
                min="0"
                step="0.01"
                value={paymentForm.amount}
                onChange={(event) => setPaymentForm({ ...paymentForm, amount: event.target.value })}
                required
              />
            </label>
            <label className="field">
              <span>Payment date</span>
              <input
                type="date"
                value={paymentForm.paymentDate}
                onChange={(event) => setPaymentForm({ ...paymentForm, paymentDate: event.target.value })}
                required
              />
            </label>
            <label className="field field-full">
              <span>Period</span>
              <input
                value={paymentForm.periodLabel}
                onChange={(event) => setPaymentForm({ ...paymentForm, periodLabel: event.target.value })}
                placeholder="e.g. Week 3, December"
              />
            </label>
            <label className="field field-full">
              <span>Notes</span>
              <textarea
                rows={2}
                value={paymentForm.notes}
                onChange={(event) => setPaymentForm({ ...paymentForm, notes: event.target.value })}
              />
            </label>
            {actionError && <div className="alert alert-error field-full">{actionError}</div>}
            <div className="form-actions field-full">
              <button className="button button-secondary" type="button" onClick={() => setPaymentModalOpen(false)}>
                Cancel
              </button>
              <button className="button button-primary" type="submit" disabled={saving}>
                {saving ? 'Saving...' : editingPaymentId ? 'Save changes' : 'Record payment'}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  )
}
