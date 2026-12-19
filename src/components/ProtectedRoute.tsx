import { Navigate, Outlet } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { Loader } from './Loader'

export function ProtectedRoute() {
  const { user, isAdmin, loading } = useAuth()

  if (loading) return <Loader fullPage label="Checking your session" />

  if (!user || !isAdmin) return <Navigate to="/login" replace />

  return <Outlet />
}
