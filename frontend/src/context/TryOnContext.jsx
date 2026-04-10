import { createContext, useContext, useState, useCallback } from 'react'

const TryOnContext = createContext()

export const TryOnProvider = ({ children }) => {
  const [isOpen, setIsOpen] = useState(false)
  const [product, setProduct] = useState(null)
  const [isMinimized, setIsMinimized] = useState(false)

  const openTryOn = useCallback((productData) => {
    setProduct(productData)
    setIsOpen(true)
    setIsMinimized(false)
  }, [])

  const closeTryOn = useCallback(() => {
    setIsOpen(false)
    setProduct(null)
    setIsMinimized(false)
  }, [])

  const minimize = useCallback(() => setIsMinimized(true), [])
  const restore = useCallback(() => setIsMinimized(false), [])

  return (
    <TryOnContext.Provider value={{ isOpen, product, isMinimized, openTryOn, closeTryOn, minimize, restore }}>
      {children}
    </TryOnContext.Provider>
  )
}

export const useTryOn = () => useContext(TryOnContext)