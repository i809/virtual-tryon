import { createContext, useContext, useState, useCallback } from 'react'

const TryOnContext = createContext()

export const TryOnProvider = ({ children }) => {
  const [isOpen, setIsOpen] = useState(false)
  const [product, setProduct] = useState(null)
  const [isMinimized, setIsMinimized] = useState(false)

  // Generation state for minimized widget
  const [generationStatus, setGenerationStatus] = useState('idle')
  const [generatedImageUrl, setGeneratedImageUrl] = useState(null)
  const [generatedVideoUrl, setGeneratedVideoUrl] = useState(null)
  const [generationProgress, setGenerationProgress] = useState(0)
  const [generationText, setGenerationText] = useState('')

  const openTryOn = useCallback((productData) => {
    setProduct(productData)
    setIsOpen(true)
    setIsMinimized(false)
    setGenerationStatus('idle')
    setGeneratedImageUrl(null)
    setGeneratedVideoUrl(null)
    setGenerationProgress(0)
    setGenerationText('')
  }, [])

  const closeTryOn = useCallback(() => {
    setIsOpen(false)
    setProduct(null)
    setIsMinimized(false)
    setGenerationStatus('idle')
    setGeneratedImageUrl(null)
    setGeneratedVideoUrl(null)
  }, [])

  const minimize = useCallback(() => setIsMinimized(true), [])
  const restore = useCallback(() => setIsMinimized(false), [])

  const updateGeneration = useCallback((status, data = {}) => {
    setGenerationStatus(status)
    if (data.imageUrl !== undefined) setGeneratedImageUrl(data.imageUrl)
    if (data.videoUrl !== undefined) setGeneratedVideoUrl(data.videoUrl)
    if (data.progress !== undefined) setGenerationProgress(data.progress)
    if (data.text !== undefined) setGenerationText(data.text)
  }, [])

  return (
    <TryOnContext.Provider value={{
      isOpen, product, isMinimized,
      openTryOn, closeTryOn, minimize, restore,
      generationStatus, generatedImageUrl, generatedVideoUrl,
      generationProgress, generationText, updateGeneration
    }}>
      {children}
    </TryOnContext.Provider>
  )
}

export const useTryOn = () => useContext(TryOnContext)