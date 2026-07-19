import { createContext, useContext, useState, useEffect } from 'react'
import axios from 'axios'
import { toast } from 'react-toastify'

const BACKEND_URL = import.meta.env.VITE_BACKEND_URL || ''
axios.defaults.baseURL = BACKEND_URL

// Retry a request on transient network failures (e.g. cold backend start).
// Non-network errors (validation, auth) are thrown immediately so the UI can show the real message.
const withRetry = async (fn, attempts = 2, baseDelay = 800) => {
  let lastErr
  for (let i = 0; i < attempts; i++) {
    try {
      return await fn()
    } catch (e) {
      lastErr = e
      const isNetwork = !e?.response || e?.code === 'ERR_NETWORK' || e?.message === 'Network Error'
      if (!isNetwork) throw e
      if (i < attempts - 1) await new Promise((r) => setTimeout(r, baseDelay * (i + 1)))
    }
  }
  throw lastErr
}

// Surface the real failure reason instead of a generic "Connection error".
const describeError = (err) => {
  if (err?.response?.data?.message) return err.response.data.message
  if (err?.code === 'ERR_NETWORK' || err?.message === 'Network Error' || err?.message?.includes('fetch')) {
    return 'Cannot reach the server (network blocked or offline). Check your connection or that the API host is reachable.'
  }
  return err?.message || 'Connection error. Please try again.'
}

const AuthContext = createContext()

export const useAuth = () => useContext(AuthContext)

const AuthProvider = ({ children }) => {
  const [token, setToken] = useState(localStorage.getItem('token') || null)
  const [user, setUser] = useState(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    // Self-wake: warm the backend on app load so the first real request isn't blocked by a cold start.
    axios.get('/').catch(() => {})
  }, [])

  useEffect(() => {
    if (token) {
      fetchProfile()
    } else {
      setLoading(false)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token])

  const fetchProfile = async () => {
    try {
      const res = await axios.get('/api/user/profile', {
        headers: { token }
      })
      if (res.data.success) {
        setUser(res.data.user)
      } else {
        setUser(null)
      }
    } catch {
      setUser(null)
    } finally {
      setLoading(false)
    }
  }

  const login = async (email, password) => {
    try {
      const res = await withRetry(() => axios.post('/api/user/login', { email, password }))
      if (res.data.success) {
        setToken(res.data.token)
        setUser(res.data.user)
        localStorage.setItem('token', res.data.token)
        toast.success('Logged in successfully')
        return true
      }
      toast.error(res.data.message)
      return false
    } catch (err) {
      toast.error(describeError(err))
      return false
    }
  }

  const register = async (name, email, password) => {
    try {
      const res = await withRetry(() => axios.post('/api/user/register', { name, email, password }))
      if (res.data.success) {
        setToken(res.data.token)
        setUser(res.data.user)
        localStorage.setItem('token', res.data.token)
        toast.success('Account created successfully')
        return true
      }
      toast.error(res.data.message)
      return false
    } catch (err) {
      toast.error(describeError(err))
      return false
    }
  }

  const logout = () => {
    setToken(null)
    setUser(null)
    localStorage.removeItem('token')
    toast.info('Logged out')
  }

  return (
    <AuthContext.Provider value={{ user, token, loading, login, register, logout, isAuthenticated: !!token }}>
      {children}
    </AuthContext.Provider>
  )
}

export default AuthProvider
