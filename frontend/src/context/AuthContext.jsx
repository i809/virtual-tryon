import { createContext, useContext, useState, useEffect } from 'react'
import axios from 'axios'
import { toast } from 'react-toastify'

const BACKEND_URL = import.meta.env.VITE_BACKEND_URL || ''
axios.defaults.baseURL = BACKEND_URL

const AuthContext = createContext()

export const useAuth = () => useContext(AuthContext)

const AuthProvider = ({ children }) => {
  const [token, setToken] = useState(localStorage.getItem('token') || null)
  const [user, setUser] = useState(null)
  const [loading, setLoading] = useState(true)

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
      const res = await axios.post('/api/user/login', { email, password })
      if (res.data.success) {
        setToken(res.data.token)
        setUser(res.data.user)
        localStorage.setItem('token', res.data.token)
        toast.success('Logged in successfully')
        return true
      }
      toast.error(res.data.message)
      return false
    } catch {
      toast.error('Connection error. Please try again.')
      return false
    }
  }

  const register = async (name, email, password) => {
    try {
      const res = await axios.post('/api/user/register', { name, email, password })
      if (res.data.success) {
        setToken(res.data.token)
        setUser(res.data.user)
        localStorage.setItem('token', res.data.token)
        toast.success('Account created successfully')
        return true
      }
      toast.error(res.data.message)
      return false
    } catch {
      toast.error('Connection error. Please try again.')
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
