import { Routes, Route } from 'react-router-dom'
import Home from './pages/Home'
import Collection from './pages/Collection'
import Women from './pages/Women'
import Product from './pages/Product'
import MyTryOns from './pages/MyTryOns'
import Navbar from './components/Navbar'
import Footer from './components/Footer'
import SearchBar from './components/SearchBar'
import ProtectedRoute from './components/ProtectedRoute'
import VirtualTryOn from './components/VirtualTryOn'
import MinimizedWidget from './components/MinimizedWidget'
import { TryOnProvider, useTryOn } from './context/TryOnContext'
import { ToastContainer } from 'react-toastify';
import 'react-toastify/dist/ReactToastify.css';

const TryOnPortal = () => {
  const { isOpen, product, isMinimized, closeTryOn, minimize } = useTryOn()

  if (!isOpen || !product) return null

  return (
    <>
      <VirtualTryOn
        product={product}
        onClose={closeTryOn}
        onMinimize={minimize}
        isMinimized={isMinimized}
      />
      {isMinimized && <MinimizedWidget />}
    </>
  )
}

const App = () => {
  return (
    <TryOnProvider>
      <div className='px-4 sm:px-[5vw] md:px-[7vw] lg:px-[9vw]'>
        <ToastContainer />
        <Navbar />
        <SearchBar />
        <Routes>
          <Route path='/' element={<Home />} />
          <Route path='/collection' element={<Collection />} />
          <Route path='/women' element={<Women />} />
          <Route path='/product/:productId' element={<Product />} />
          <Route path='/my-tryons' element={<ProtectedRoute><MyTryOns /></ProtectedRoute>} />
        </Routes>
        <Footer />
        <TryOnPortal />
      </div>
    </TryOnProvider>
  )
}

export default App