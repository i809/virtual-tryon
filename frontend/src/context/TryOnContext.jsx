import { createContext, useContext, useState } from 'react'

const TryOnContext = createContext()

export const TryOnProvider = ({ children }) => {
  const [isOpen, setIsOpen] = useState(false)
  const [product, setProduct] = useState(null)
  const [isMinimized, setIsMinimized] = useState(false)

  const openTryOn = (productData) => {
    setProduct(productData)
    setIsOpen(true)
    setIsMinimized(false)
  }

  const closeTryOn = () => {
    setIsOpen(false)
    setProduct(null)
    setIsMinimized(false)
  }

  const minimize = () => setIsMinimized(true)
  const restore = () => setIsMinimized(false)

  return (
    <TryOnContext.Provider value={{ isOpen, product, isMinimized, openTryOn, closeTryOn, minimize, restore }}>
      {children}
    </TryOnContext.Provider>
  )
}

export const useTryOn = () => useContext(TryOnContext)
