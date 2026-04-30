import { useTryOn } from '../context/TryOnContext'

const MinimizedWidget = () => {
  const { restore, closeTryOn, generationStatus, generatedImageUrl, generationText } = useTryOn()

  const isCompleted = generationStatus === 'completed'
  const isFailed = generationStatus === 'failed'
  const isGenerating = generationStatus === 'generating'

  return (
    <div
      className="fixed bottom-6 right-6 z-50 bg-white shadow-2xl rounded-lg flex items-center gap-3 px-4 py-3 cursor-pointer hover:shadow-lg transition-all border border-gray-200 animate-[slideUp_0.3s_ease-out] max-w-xs"
      onClick={restore}
    >
      {/* Status indicator */}
      <div className="flex-shrink-0">
        {isCompleted ? (
          <div className="w-10 h-10 rounded-full bg-green-100 flex items-center justify-center">
            <svg className="w-5 h-5 text-green-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
            </svg>
          </div>
        ) : isFailed ? (
          <div className="w-10 h-10 rounded-full bg-red-100 flex items-center justify-center">
            <svg className="w-5 h-5 text-red-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </div>
        ) : (
          <div className="w-10 h-10 rounded-full bg-gray-100 flex items-center justify-center">
            <div className="w-5 h-5 border-2 border-gray-400 border-t-transparent rounded-full animate-spin" />
          </div>
        )}
      </div>

      {/* Content */}
      <div className="flex-1 min-w-0">
        <p className="text-xs font-medium text-gray-800 truncate">
          {isCompleted ? 'Your look is ready!' : isFailed ? 'Generation failed' : isGenerating ? 'Generating your look...' : 'Try-on in progress'}
        </p>
        {generationText && (
          <p className="text-[10px] text-gray-400 truncate">{generationText}</p>
        )}
      </div>

      {/* Thumbnail when completed */}
      {isCompleted && generatedImageUrl && (
        <div className="flex-shrink-0 w-10 h-10 rounded overflow-hidden bg-gray-100">
          <img src={generatedImageUrl} alt="Result" className="w-full h-full object-cover" />
        </div>
      )}

      {/* Close button */}
      <button
        onClick={(e) => { e.stopPropagation(); closeTryOn() }}
        className="flex-shrink-0 text-gray-300 hover:text-gray-600 text-sm ml-1 w-6 h-6 flex items-center justify-center rounded-full hover:bg-gray-100 transition"
      >
        &#x2715;
      </button>
    </div>
  )
}

export default MinimizedWidget
