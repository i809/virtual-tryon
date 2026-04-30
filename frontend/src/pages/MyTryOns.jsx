import { useState, useEffect, useRef } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { toast } from 'react-toastify'
import { toProxyUrl } from '../utils/urlUtils'

const BACKEND_URL = import.meta.env.VITE_BACKEND_URL || ''

const isValidVideoUrl = (url) => {
  if (!url) return false
  try {
    const parsed = new URL(url)
    return parsed.protocol === 'http:' || parsed.protocol === 'https:'
  } catch {
    return false
  }
}

const SkeletonCard = () => (
  <div className="bg-gray-50 rounded overflow-hidden border border-gray-100 animate-pulse">
    <div className="aspect-[3/4] bg-gray-200 relative overflow-hidden">
      <div className="absolute inset-0 -translate-x-full animate-[shimmer_1.5s_infinite] bg-gradient-to-r from-gray-200 via-gray-100 to-gray-200" />
    </div>
    <div className="p-4 space-y-3">
      <div className="h-4 bg-gray-200 rounded w-3/4" />
      <div className="h-3 bg-gray-200 rounded w-1/2" />
      <div className="flex justify-between">
        <div className="h-4 bg-gray-200 rounded w-8" />
        <div className="h-4 bg-gray-200 rounded w-16" />
      </div>
    </div>
  </div>
)

const ImageSkeleton = () => (
  <div className="w-full h-full flex items-center justify-center bg-gray-100 min-h-[400px]">
    <div className="relative w-full max-w-md">
      <div className="aspect-[3/4] bg-gray-200 rounded-lg relative overflow-hidden">
        <div className="absolute inset-0 -translate-x-full animate-[shimmer_1.5s_infinite] bg-gradient-to-r from-gray-200 via-gray-100 to-gray-200" />
      </div>
    </div>
  </div>
)

const VideoSkeleton = ({ progress = 0 }) => (
  <div className="w-full h-full flex items-center justify-center bg-black min-h-[300px]">
    <div className="flex flex-col items-center">
      <div className="w-20 h-20 rounded-full bg-gray-800 flex items-center justify-center mb-4">
        <div className="w-12 h-12 rounded-full bg-gray-700 flex items-center justify-center">
          <svg className="w-6 h-6 text-gray-400 animate-pulse" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M14.752 11.168l-3.197-2.132A1 1 0 0010 9.87v4.263a1 1 0 001.555.832l3.197-2.132a1 1 0 000-1.664z" />
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
          </svg>
        </div>
      </div>
      <p className="text-gray-400 text-sm tracking-wide mb-2">Generating Video</p>
      <div className="w-32 bg-gray-800 rounded-full h-1 overflow-hidden">
        <div 
          className="h-full bg-gray-400 transition-all duration-500"
          style={{ width: `${progress}%` }}
        />
      </div>
      <p className="mt-2 text-gray-500 text-xs">{progress}%</p>
    </div>
  </div>
)

const MyTryOns = () => {
  const { token, isAuthenticated } = useAuth()
  const navigate = useNavigate()
  const [tryons, setTryons] = useState([])
  const [loading, setLoading] = useState(true)
  const [selectedTryOn, setSelectedTryOn] = useState(null)
  const [generatingVideo, setGeneratingVideo] = useState(null)
  const [generatingImage, setGeneratingImage] = useState(null)
  const [videoPlaying, setVideoPlaying] = useState(false)
  const [videoProgress, setVideoProgress] = useState(0)
  const scrollRef = useRef(null)
  const videoRef = useRef(null)
  const pollingRef = useRef(null)

  useEffect(() => {
    if (!isAuthenticated) {
      navigate('/')
      return
    }
    fetchHistory()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAuthenticated])

  useEffect(() => {
    const onFocus = () => {
      if (isAuthenticated && token) fetchHistory()
    }
    window.addEventListener('focus', onFocus)
    return () => window.removeEventListener('focus', onFocus)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAuthenticated, token])

  const hasPending = tryons.some(t => t.status && t.status !== 'image_ready' && t.status !== 'failed')

  useEffect(() => {
    if (!hasPending || !isAuthenticated) return
    const interval = setInterval(() => {
      fetchHistory()
    }, 10000)
    return () => clearInterval(interval)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasPending, isAuthenticated])

  useEffect(() => {
    return () => {
      if (pollingRef.current) clearInterval(pollingRef.current)
    }
  }, [])

  const fetchHistory = async () => {
    try {
      const res = await fetch(`${BACKEND_URL}/api/tryon/history`, {
        headers: { token }
      })
      const data = await res.json()
      if (data.success) {
        setTryons(data.history || [])
      }
    } catch (err) {
      console.error('Failed to fetch try-on history:', err)
    } finally {
      setLoading(false)
    }
  }

  const openDetail = (tryon) => {
    setSelectedTryOn(tryon)
    setVideoPlaying(false)
    setVideoProgress(0)
    if (pollingRef.current) clearInterval(pollingRef.current)
    setTimeout(() => {
      if (scrollRef.current) scrollRef.current.scrollLeft = 0
    }, 50)
  }

  const closeDetail = () => {
    setSelectedTryOn(null)
    setGeneratingVideo(null)
    setGeneratingImage(null)
    setVideoPlaying(false)
    setVideoProgress(0)
    if (pollingRef.current) clearInterval(pollingRef.current)
    if (videoRef.current) {
      videoRef.current.pause()
    }
  }

  const toggleVideo = () => {
    if (!videoRef.current || !selectedTryOn?.video_url) return
    if (!isValidVideoUrl(selectedTryOn.video_url)) {
      toast.error('Video URL is invalid')
      return
    }
    if (videoPlaying) {
      videoRef.current.pause()
    } else {
      videoRef.current.play().catch(err => {
        console.error('Video play error:', err)
        toast.error('Failed to play video. Please try regenerating.')
      })
    }
  }

  const handleGenerateVideo = async (tryon) => {
    setGeneratingVideo(tryon.job_id)
    setVideoProgress(0)
    try {
      const res = await fetch(`${BACKEND_URL}/api/tryon/start-video`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', token },
        body: JSON.stringify({
          image_job_id: tryon.job_id,
          product_id: tryon.product_id,
          fit_result: tryon.fit_result_raw || {}
        })
      })
      const data = await res.json()
      if (data.job_id) {
        toast.success('Video generation started')
        pollVideoStatus(tryon.job_id, data.job_id)
      } else {
        toast.error(data.message || 'Failed to start video')
        setGeneratingVideo(null)
      }
    } catch (err) {
      toast.error('Failed to start video generation')
      setGeneratingVideo(null)
    }
  }

  const pollVideoStatus = async (imageJobId, videoJobId) => {
    let attempts = 0
    pollingRef.current = setInterval(async () => {
      attempts++
      setVideoProgress(Math.min(20 + attempts * 5, 95))
      try {
        const res = await fetch(`${BACKEND_URL}/api/tryon/video/status?job_id=${videoJobId}`, {
          headers: { token }
        })
        const data = await res.json()
        console.log('[Video Poll]', data.status, 'url:', data.video_url)
        
        if (data.status === 'video_ready' && data.video_url) {
          // Validate URL before accepting it
          if (isValidVideoUrl(data.video_url)) {
            clearInterval(pollingRef.current)
            setGeneratingVideo(null)
            setVideoProgress(100)
            setSelectedTryOn(prev => prev ? { ...prev, video_url: data.video_url } : null)
            fetchHistory()
            toast.success('Video ready!')
          } else {
            clearInterval(pollingRef.current)
            setGeneratingVideo(null)
            setVideoProgress(0)
            toast.error('Video generated but URL is invalid. Please try again.')
            console.error('[Video Poll] Invalid video_url:', data.video_url)
          }
        } else if (data.status === 'video_ready' && !data.video_url) {
          // Status is ready but no URL yet - continue polling
          console.log('[Video Poll] video_ready but no URL yet, waiting...')
        } else if (data.status === 'failed') {
          clearInterval(pollingRef.current)
          setGeneratingVideo(null)
          setVideoProgress(0)
          toast.error('Video generation failed. Please try again.')
        } else if (attempts >= 120) {
          clearInterval(pollingRef.current)
          setGeneratingVideo(null)
          setVideoProgress(0)
          toast.error('Video generation timed out. Please try again.')
        }
      } catch (err) {
        console.error('Video poll error:', err)
        if (attempts >= 120) {
          clearInterval(pollingRef.current)
          setGeneratingVideo(null)
          setVideoProgress(0)
        }
      }
    }, 3000)
  }

  const handleGenerateImage = async (tryon) => {
    setGeneratingImage(tryon.job_id)
    try {
      const res = await fetch(`${BACKEND_URL}/api/tryon/start-image`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', token },
        body: JSON.stringify({
          session_id: tryon.session_id,
          product_id: tryon.product_id,
          companion_id: tryon.companion_id,
          face_url: tryon.face_url,
          body_url: tryon.body_url,
          fit_result: tryon.fit_result_raw || {}
        })
      })
      const data = await res.json()
      if (data.job_id) {
        toast.success('Image regeneration started')
        pollImageStatus(tryon.job_id, data.job_id)
      } else {
        toast.error(data.message || 'Failed to start image generation')
        setGeneratingImage(null)
      }
    } catch (err) {
      toast.error('Failed to start image generation')
      setGeneratingImage(null)
    }
  }

  const pollImageStatus = async (oldJobId, newJobId) => {
    let attempts = 0
    const poll = setInterval(async () => {
      attempts++
      try {
        const res = await fetch(`${BACKEND_URL}/api/tryon/image/status?job_id=${newJobId}`, {
          headers: { token }
        })
        const data = await res.json()
        
        if (data.status === 'image_ready' && data.image_url) {
          clearInterval(poll)
          setGeneratingImage(null)
          setSelectedTryOn(prev => prev ? { ...prev, image_url: data.image_url, job_id: newJobId } : null)
          fetchHistory()
          toast.success('Image ready!')
        } else if (data.status === 'failed') {
          clearInterval(poll)
          setGeneratingImage(null)
          toast.error('Image generation failed')
        } else if (attempts >= 120) {
          clearInterval(poll)
          setGeneratingImage(null)
          toast.error('Image generation timed out')
        }
      } catch (err) {
        console.error('Image poll error:', err)
        if (attempts >= 120) {
          clearInterval(poll)
          setGeneratingImage(null)
        }
      }
    }, 3000)
  }

  const formatDate = (dateStr) => {
    const d = new Date(dateStr)
    return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })
  }

  const handleImageError = (e) => {
    e.target.src = 'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"%3E%3Crect fill="%23f3f4f6" width="100" height="100"/%3E%3Ctext x="50" y="50" text-anchor="middle" dy=".3em" fill="%239ca3af" font-size="12"%3EImage unavailable%3C/text%3E%3C/svg%3E'
    e.target.className = 'w-full h-full object-contain p-4'
  }

  return (
    <div className="pt-10 border-t">
      <div className="flex items-center justify-between mb-8">
        <h1 className="text-2xl tracking-wide font-medium">My Try-Ons</h1>
        {!loading && tryons.length > 0 && (
          <span className="text-sm text-gray-400">{tryons.length} results</span>
        )}
      </div>

      {loading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
          {[1, 2, 3].map(i => <SkeletonCard key={i} />)}
        </div>
      ) : tryons.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-24 text-center">
          <svg className="w-16 h-16 text-gray-300 mb-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
          </svg>
          <h2 className="text-xl font-medium text-gray-600 mb-2">No try-ons yet</h2>
          <p className="text-sm text-gray-400 mb-6 max-w-sm">Try on any product to see your results here</p>
          <button
            onClick={() => navigate('/collection')}
            className="bg-black text-white px-8 py-3 text-sm tracking-widest uppercase hover:bg-gray-800 transition"
          >
            Browse Collection
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
          {tryons.map((tryon, idx) => {
            const isPending = tryon.status && tryon.status !== 'image_ready' && tryon.status !== 'failed'
            return (
              <div
                key={`${tryon.job_id}-${idx}`}
                onClick={() => !isPending && openDetail(tryon)}
                className={`group bg-gray-50 rounded overflow-hidden border transition ${isPending ? 'border-gray-200 cursor-default' : 'border-gray-100 hover:border-gray-300 cursor-pointer'}`}
              >
                <div className="relative aspect-[3/4] overflow-hidden bg-gray-100">
                  {isPending ? (
                    <div className="w-full h-full flex flex-col items-center justify-center bg-gray-50">
                      <div className="w-12 h-12 rounded-full border-2 border-gray-300 border-t-gray-800 animate-spin mb-4" />
                      <p className="text-xs tracking-[0.2em] uppercase text-gray-400">Generating</p>
                      <p className="text-[10px] text-gray-300 mt-1">{tryon.status === 'processing' ? 'Processing...' : 'Queued...'}</p>
                    </div>
                  ) : (
                    <>
                      <img
                        src={tryon.image_url}
                        alt={tryon.product_name}
                        className="w-full h-full object-contain p-2 group-hover:scale-105 transition duration-300"
                        onError={handleImageError}
                      />
                      {tryon.video_url && isValidVideoUrl(tryon.video_url) && (
                        <div className="absolute bottom-2 right-2 bg-black/70 text-white p-1.5 rounded-full">
                          <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 24 24">
                            <path d="M8 5v14l11-7z" />
                          </svg>
                        </div>
                      )}
                    </>
                  )}
                </div>
                <div className="p-4">
                  <p className="text-sm font-medium line-clamp-2">{tryon.product_name}</p>
                  {tryon.companion_name && (
                    <p className="text-xs text-gray-400 mt-1 line-clamp-1">+ {tryon.companion_name}</p>
                  )}
                  <div className="flex items-center justify-between mt-2">
                    {isPending ? (
                      <span className="text-[10px] tracking-[0.2em] uppercase text-gray-400 animate-pulse">In progress</span>
                    ) : (
                      <span className="text-xs text-gray-400 bg-gray-200 px-2 py-0.5 rounded">{tryon.size}</span>
                    )}
                    <span className="text-xs text-gray-400">{formatDate(tryon.created_at)}</span>
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      )}

      {/* Detail Modal */}
      {selectedTryOn && (
        <div
          className="fixed inset-0 bg-black/95 z-50 flex items-center justify-center"
          onClick={closeDetail}
        >
          <div
            className="bg-white w-full max-w-4xl max-h-[95vh] overflow-hidden rounded-sm flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Close button */}
            <div className="flex justify-end p-4 bg-white flex-shrink-0">
              <button onClick={closeDetail} className="text-gray-400 hover:text-gray-800 text-2xl">&times;</button>
            </div>

            {/* Horizontal Scroll: Image + Video */}
            <div
              ref={scrollRef}
              className="flex overflow-x-auto snap-x snap-mandatory scrollbar-hide flex-shrink-0"
              style={{ scrollbarWidth: 'none', msOverflowStyle: 'none' }}
            >
              {/* Image Slide */}
              <div className="min-w-full snap-center bg-gray-100 flex items-center justify-center min-h-[400px] max-h-[60vh]">
                {selectedTryOn.image_url ? (
                  <img
                    src={selectedTryOn.image_url}
                    alt={selectedTryOn.product_name}
                    className="max-w-full max-h-[60vh] object-contain"
                    onError={handleImageError}
                  />
                ) : generatingImage === selectedTryOn.job_id ? (
                  <ImageSkeleton />
                ) : (
                  <div className="text-center py-12 px-8">
                    <svg className="w-16 h-16 text-gray-300 mx-auto mb-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
                    </svg>
                    <p className="text-sm font-medium text-gray-600 mb-4">No image generated</p>
                    <button
                      onClick={() => handleGenerateImage(selectedTryOn)}
                      className="bg-black text-white px-6 py-2 text-xs tracking-widest uppercase hover:bg-gray-800 transition"
                    >
                      Generate Image
                    </button>
                  </div>
                )}
              </div>

              {/* Video Slide */}
              <div className="min-w-full snap-center flex items-center justify-center min-h-[400px] max-h-[60vh]">
                {selectedTryOn.video_url && isValidVideoUrl(selectedTryOn.video_url) ? (
                  <div className="relative w-full h-full flex items-center justify-center bg-black group">
                    <video
                      ref={videoRef}
                      src={toProxyUrl(selectedTryOn.video_url)}
                      className="max-w-full max-h-[60vh] object-contain"
                      loop
                      muted
                      playsInline
                      preload="auto"
                      onPlay={() => setVideoPlaying(true)}
                      onPause={() => setVideoPlaying(false)}
                      onEnded={() => setVideoPlaying(false)}
                      onClick={() => toggleVideo()}
                      onError={(e) => {
                        console.error('Video error:', e.target.error)
                        toast.error('Failed to load video')
                      }}
                    />
                    {/* Custom Play/Pause Overlay */}
                    <button
                      onClick={() => toggleVideo()}
                      className="absolute inset-0 flex items-center justify-center"
                    >
                      <div className={`w-16 h-16 rounded-full bg-black/50 backdrop-blur-sm flex items-center justify-center transition-opacity ${videoPlaying ? 'opacity-0 group-hover:opacity-100' : 'opacity-100'}`}>
                        {videoPlaying ? (
                          <svg className="w-8 h-8 text-white" fill="currentColor" viewBox="0 0 24 24">
                            <rect x="6" y="4" width="4" height="16" rx="1" />
                            <rect x="14" y="4" width="4" height="16" rx="1" />
                          </svg>
                        ) : (
                          <svg className="w-8 h-8 text-white ml-1" fill="currentColor" viewBox="0 0 24 24">
                            <path d="M8 5v14l11-7z" />
                          </svg>
                        )}
                      </div>
                    </button>
                  </div>
                ) : generatingVideo === selectedTryOn.job_id ? (
                  <VideoSkeleton progress={videoProgress} />
                ) : selectedTryOn.video_url ? (
                  <div className="text-center py-12 px-8">
                    <svg className="w-12 h-12 text-gray-300 mx-auto mb-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
                    </svg>
                    <p className="text-sm font-medium text-gray-600 mb-1">Video unavailable</p>
                    <p className="text-xs text-gray-400 mb-4">The video file could not be loaded</p>
                    <button
                      onClick={() => handleGenerateVideo(selectedTryOn)}
                      className="bg-black text-white px-6 py-2 text-xs tracking-widest uppercase hover:bg-gray-800 transition"
                    >
                      Regenerate Video
                    </button>
                  </div>
                ) : (
                  <div className="text-center py-12 px-8">
                    <svg className="w-16 h-16 text-gray-300 mx-auto mb-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M15 10l4.553-2.276A1 1 0 0121 8.618v6.764a1 1 0 01-1.447.894L15 14M5 18h8a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v8a2 2 0 002 2z" />
                    </svg>
                    <p className="text-sm font-medium text-gray-600 mb-1">No video generated</p>
                    <p className="text-xs text-gray-400 mb-6">Generate a video of this try-on</p>
                    <button
                      onClick={() => handleGenerateVideo(selectedTryOn)}
                      className="bg-black text-white px-8 py-3 text-xs tracking-widest uppercase hover:bg-gray-800 transition"
                    >
                      Generate Video
                    </button>
                  </div>
                )}
              </div>
            </div>

            {/* Scroll Indicators */}
            <div className="flex justify-center gap-2 py-3 bg-white flex-shrink-0">
              <div className="w-6 h-1 rounded-full bg-gray-800" />
              <div className={`w-6 h-1 rounded-full transition-colors ${selectedTryOn.video_url && isValidVideoUrl(selectedTryOn.video_url) ? 'bg-gray-400' : 'bg-gray-300'}`} />
            </div>

            {/* Product Info */}
            <div className="p-6 border-t flex-1 overflow-y-auto">
              <div className="space-y-4">
                <div className="p-4 bg-gray-50">
                  <p className="text-[10px] tracking-[0.3em] uppercase text-gray-400 mb-1">Main Garment</p>
                  <p className="text-sm font-medium">{selectedTryOn.product_name}</p>
                  <div className="flex flex-wrap gap-2 mt-2">
                    <span className="text-xs bg-gray-200 px-2 py-0.5 rounded">Size: {selectedTryOn.size}</span>
                    {selectedTryOn.fit_label && (
                      <span className="text-xs bg-gray-800 text-white px-2 py-0.5 rounded">{selectedTryOn.fit_label}</span>
                    )}
                    {selectedTryOn.comfort_score != null && (
                      <span className="text-xs bg-gray-200 px-2 py-0.5 rounded">Comfort: {selectedTryOn.comfort_score}%</span>
                    )}
                  </div>
                </div>

                {selectedTryOn.companion_name && (
                  <div className="p-4 bg-gray-50">
                    <p className="text-[10px] tracking-[0.3em] uppercase text-gray-400 mb-1">Paired With</p>
                    <p className="text-sm font-medium">{selectedTryOn.companion_name}</p>
                    <span className="text-xs bg-gray-200 px-2 py-0.5 rounded mt-2 inline-block">Size: {selectedTryOn.companion_size}</span>
                  </div>
                )}
              </div>

              {selectedTryOn.styling_tip && (
                <p className="text-sm text-gray-500 italic mt-4">&ldquo;{selectedTryOn.styling_tip}&rdquo;</p>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

export default MyTryOns
