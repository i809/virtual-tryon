import { useContext, useState } from 'react'
import { Link, NavLink, useNavigate } from 'react-router-dom'
import { ShopContext } from '../context/ShopContext'
import { useAuth } from '../context/AuthContext'
import AuthModal from './AuthModal'

const Navbar = () => {
  const [visible, setVisible] = useState(false)
  const [showAuthModal, setShowAuthModal] = useState(false)
  const [showUserMenu, setShowUserMenu] = useState(false)
  const { setShowSearch } = useContext(ShopContext)
  const { user, isAuthenticated, logout } = useAuth()
  const navigate = useNavigate()

  return (
    <div className='flex items-center justify-between py-5 font-medium relative'>
      <Link to='/'><img src='/images/brand-logo.png' className='w-36' alt="Merfee" /></Link>

      <ul className='hidden sm:flex gap-8 text-sm text-gray-700 tracking-widest uppercase'>
        <NavLink to='/' className='flex flex-col items-center gap-1'>
          <p>Home</p>
          <hr className='w-2/4 border-none h-[1.5px] bg-gray-700 hidden' />
        </NavLink>
        <NavLink to='/collection' className='flex flex-col items-center gap-1'>
          <p>Collection</p>
          <hr className='w-2/4 border-none h-[1.5px] bg-gray-700 hidden' />
        </NavLink>
        <NavLink to='/women' className='flex flex-col items-center gap-1'>
          <p>Women</p>
          <hr className='w-2/4 border-none h-[1.5px] bg-gray-700 hidden' />
        </NavLink>
        {isAuthenticated && (
          <NavLink to='/my-tryons' className='flex flex-col items-center gap-1'>
            <p>My Try-Ons</p>
            <hr className='w-2/4 border-none h-[1.5px] bg-gray-700 hidden' />
          </NavLink>
        )}
      </ul>

      <div className='flex items-center gap-6'>
        <svg onClick={() => { setShowSearch(true); navigate('/collection') }} className='w-5 h-5 cursor-pointer text-gray-700' fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
        </svg>

        {isAuthenticated ? (
          <div className='relative'>
            <button
              onClick={() => setShowUserMenu(!showUserMenu)}
              className='w-5 h-5 flex items-center justify-center text-gray-700 hover:text-gray-900 transition'
            >
              <svg fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
              </svg>
            </button>

            {showUserMenu && (
              <div className='absolute right-0 top-8 bg-white border border-gray-200 rounded shadow-lg py-2 w-48 z-50'>
                <p className='px-4 py-2 text-xs text-gray-500 border-b truncate'>{user?.email}</p>
                <button
                  onClick={() => { navigate('/my-tryons'); setShowUserMenu(false) }}
                  className='w-full text-left px-4 py-2 text-sm text-gray-700 hover:bg-gray-50'
                >
                  My Try-Ons
                </button>
                <button
                  onClick={() => { logout(); setShowUserMenu(false) }}
                  className='w-full text-left px-4 py-2 text-sm text-gray-700 hover:bg-gray-50'
                >
                  Logout
                </button>
              </div>
            )}
          </div>
        ) : (
          <button
            onClick={() => setShowAuthModal(true)}
            className='text-sm tracking-widest uppercase text-gray-700 hover:text-gray-900 transition'
          >
            Login
          </button>
        )}

        <svg onClick={() => setVisible(true)} className='w-5 h-5 cursor-pointer sm:hidden text-gray-700' fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h16" />
        </svg>
      </div>

      {/* Sidebar menu for small screens */}
      <div className={`absolute top-0 right-0 bottom-0 overflow-hidden bg-white transition-all z-50 ${visible ? 'w-full' : 'w-0'}`}>
        <div className='flex flex-col text-gray-600'>
          <div onClick={() => setVisible(false)} className='flex items-center gap-4 p-3 cursor-pointer'>
            <svg className='h-4 rotate-180' fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
            </svg>
            <p>Back</p>
          </div>
          <NavLink onClick={() => setVisible(false)} className='py-3 pl-6 border tracking-widest' to='/'>HOME</NavLink>
          <NavLink onClick={() => setVisible(false)} className='py-3 pl-6 border tracking-widest' to='/collection'>COLLECTION</NavLink>
          <NavLink onClick={() => setVisible(false)} className='py-3 pl-6 border tracking-widest' to='/women'>WOMEN</NavLink>
          {isAuthenticated && (
            <NavLink onClick={() => setVisible(false)} className='py-3 pl-6 border tracking-widest' to='/my-tryons'>MY TRY-ONS</NavLink>
          )}
          {isAuthenticated ? (
            <button onClick={() => { logout(); setVisible(false) }} className='py-3 pl-6 border tracking-widest text-left text-gray-600'>LOGOUT</button>
          ) : (
            <button onClick={() => { setShowAuthModal(true); setVisible(false) }} className='py-3 pl-6 border tracking-widest text-left text-gray-600'>LOGIN</button>
          )}
        </div>
      </div>

      {showAuthModal && (
        <AuthModal onClose={() => setShowAuthModal(false)} />
      )}
    </div>
  )
}

export default Navbar
