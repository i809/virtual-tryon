import { useContext, useState } from 'react'
import { Link } from 'react-router-dom'
import { ShopContext } from '../context/ShopContext'
import { useAuth } from '../context/AuthContext'
import VirtualTryOn from './VirtualTryOn'
import AuthModal from './AuthModal'

const ProductItem = ({ id, image, name }) => {
  const { products } = useContext(ShopContext)
  const { isAuthenticated } = useAuth()
  const [showTryOnModal, setShowTryOnModal] = useState(false)
  const [showAuthModal, setShowAuthModal] = useState(false)

  const productData = products.find((p) => p._id === id)

  const handleTryOn = (e) => {
    e.preventDefault()
    e.stopPropagation()
    if (isAuthenticated) {
      setShowTryOnModal(true)
    } else {
      setShowAuthModal(true)
    }
  }

  return (
    <div className="text-gray-700 cursor-pointer group flex flex-col">
      <Link onClick={() => scrollTo(0, 0)} to={`/product/${id}`}>
        <div className="overflow-hidden bg-gray-50">
          <img
            className="group-hover:scale-105 transition ease-in-out duration-500 w-full aspect-[3/4] object-cover"
            src={image[0]}
            alt={name}
          />
        </div>
        <p className="pt-4 pb-1 text-sm tracking-wide uppercase font-medium h-14 line-clamp-2">{name}</p>
      </Link>

      <button
        onClick={handleTryOn}
        className="w-full mt-auto bg-black text-white py-2.5 px-3 text-xs tracking-widest uppercase font-medium rounded hover:bg-gray-800 transition-all duration-300 shadow-md hover:shadow-lg"
      >
        Try It On
      </button>

      {showTryOnModal && productData && (
        <VirtualTryOn
          product={productData}
          onClose={() => setShowTryOnModal(false)}
        />
      )}

      {showAuthModal && (
        <AuthModal onClose={() => setShowAuthModal(false)} />
      )}
    </div>
  )
}

export default ProductItem
