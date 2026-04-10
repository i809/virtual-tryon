import { useTryOn } from '../context/TryOnContext'

const MinimizedWidget = () => {
  const { restore, closeTryOn } = useTryOn()

  return (
    <div
      className="fixed bottom-6 right-6 z-50 bg-white shadow-2xl rounded-full flex items-center gap-3 px-5 py-3 cursor-pointer hover:shadow-lg transition-all border border-gray-200 animate-[slideUp_0.3s_ease-out]"
      onClick={restore}
    >
      <div className="w-2 h-2 rounded-full bg-black animate-pulse" />
      <div className="flex flex-col">
        <span className="text-xs font-medium text-gray-800">Try-on in progress</span>
        <span className="text-[10px] text-gray-400">Tap to view</span>
      </div>
      <button
        onClick={(e) => { e.stopPropagation(); closeTryOn() }}
        className="text-gray-300 hover:text-gray-600 text-sm ml-2"
      >
        &#x2715;
      </button>
    </div>
  )
}

export default MinimizedWidget
