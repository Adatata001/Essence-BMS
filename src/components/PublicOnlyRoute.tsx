import { Navigate } from 'react-router-dom'
import type { ReactNode } from 'react'
import { useAuth } from '../context/AuthContext'
import { Loader } from './Loader'

export function PublicOnlyRoute({ children }: { children: ReactNode }) {
  const { user, isAdmin, loading } = useAuth()

  if (loading) return <Loader fullPage label="Loading" />

  if (user && isAdmin) return <Navigate to="/dashboard" replace />

  return children
}
