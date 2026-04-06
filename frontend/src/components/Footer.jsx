const Footer = () => {
  return (
    <div className='mt-40'>
      <hr />
      <div className='flex flex-col items-center py-10 text-center'>
        <img src='/images/brand-logo.png' className='mb-6 w-28' alt="Merfee" />
        <p className='text-xs text-gray-400 tracking-wider max-w-md px-4'>
          Merfee — crafted for those who understand that true style is never loud, only felt.
        </p>
        <p className='py-8 text-xs text-gray-400 tracking-widest'>
          &copy; {new Date().getFullYear()} MERFEE. All rights reserved.
        </p>
      </div>
    </div>
  )
}

export default Footer
