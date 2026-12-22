export type JobStatus = 'pending' | 'completed' | 'rejected' | 'paid'
export type PayFrequency = 'weekly' | 'monthly' | 'per_job'
export type RecordSource = 'manual' | 'sheet'
export type PropertyType = 'residential' | 'office' | 'commercial'
export type DiscountType = 'none' | 'percent' | 'fixed'

export interface Client {
  id: string
  full_name: string
  phone: string | null
  email: string | null
  address: string | null
  cleaning_type: string | null
  property_type: string | null
  property_size: string | null
  notes: string | null
  client_date: string
  source: RecordSource
  google_row_id: string | null
  created_at: string
}

export interface Service {
  id: string
  client_id: string | null
  name: string
  description: string | null
  price: number
  duration: string | null
  cleaning_type: string | null
  property_type: string | null
  property_size: string | null
  service_date: string
  source: RecordSource
  google_row_id: string | null
  created_at: string
}

export interface Job {
  id: string
  client_id: string | null
  client_name: string
  service_id: string | null
  service_name: string
  base_amount: number
  discount_type: DiscountType
  discount_value: number
  discount_amount: number
  amount: number
  job_date: string
  status: JobStatus
  cleaning_type: string | null
  property_type: string | null
  property_size: string | null
  notes: string | null
  google_row_id: string | null
  created_at: string
}

export type JobPaymentMethod = 'Cash' | 'Bank transfer' | 'POS' | 'Online' | 'Other'

export interface JobPayment {
  id: string
  job_id: string
  amount: number
  payment_date: string
  payment_method: JobPaymentMethod
  notes: string | null
  created_at: string
}

export interface Expense {
  id: string
  client_id: string | null
  category: string
  amount: number
  expense_date: string
  notes: string | null
  created_at: string
}

export interface StaffMember {
  id: string
  full_name: string
  role: string | null
  phone: string | null
  email: string | null
  employment_type: string | null
  salary_amount: number
  pay_frequency: PayFrequency
  start_date: string
  active: boolean
  created_at: string
}

export interface SalaryPayment {
  id: string
  staff_id: string
  amount: number
  payment_date: string
  period_label: string | null
  notes: string | null
  created_at: string
}

export interface SheetClient {
  name: string
  phone: string
  email: string
  address: string
  cleaningType: string
  propertyType: string
  notes: string
  rowId: string
}

export interface SheetService {
  name: string
  price: number
  description: string
  duration: string
  cleaningType: string
  propertyType: string
  rowId: string
}

export interface SheetResponse {
  rowId: string
  date: string
  name: string
  phone: string
  email: string
  address: string
  cleaningType: string
  propertyType: string
  serviceName: string
  amount: number
  status: JobStatus
  notes: string
}

export interface SheetData {
  clients: SheetClient[]
  services: SheetService[]
  responses: SheetResponse[]
  headers: string[]
  errors: { responses?: string }
  loadedAt: string | null
}
