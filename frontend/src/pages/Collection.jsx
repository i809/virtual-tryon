import { useContext, useEffect, useState } from 'react'
import { ShopContext } from '../context/ShopContext'
import { assets } from '../assets/assets';
import Title from '../components/Title';
import ProductItem from '../components/ProductItem';

const Collection = () => {
  const { products, search, showSearch } = useContext(ShopContext);
  const [showFilter, setShowFilter] = useState(false);
  const [filterProducts, setFilterProducts] = useState([]);
  const [category, setCategory] = useState([]);

  const toggleCategory = (e) => {
    if (category.includes(e.target.value)) {
      setCategory(prev => prev.filter(item => item !== e.target.value))
    } else {
      setCategory(prev => [...prev, e.target.value])
    }
  }

  useEffect(() => {
    let productsCopy = products.slice();

    if (showSearch && search) {
      productsCopy = productsCopy.filter(item =>
        item.name.toLowerCase().includes(search.toLowerCase())
      )
    }

    if (category.length > 0) {
      productsCopy = productsCopy.filter(item => category.includes(item.category));
    }

    setFilterProducts(productsCopy)
  }, [category, search, showSearch, products])

  return (
    <div className='flex flex-col sm:flex-row gap-1 sm:gap-10 pt-10 border-t'>

      {/* Filter Options */}
      <div className='min-w-60'>
        <p onClick={() => setShowFilter(!showFilter)} className='my-2 text-xl flex items-center cursor-pointer gap-2 tracking-wide'>
          FILTERS
          <img className={`h-3 sm:hidden ${showFilter ? 'rotate-90' : ''}`} src={assets.dropdown_icon} alt="" />
        </p>
        {/* Category Filter */}
        <div className={`border border-gray-300 pl-5 py-3 mt-6 ${showFilter ? '' : 'hidden'} sm:block`}>
          <p className='mb-3 text-sm font-medium tracking-widest uppercase'>CATEGORIES</p>
          <div className='flex flex-col gap-2 text-sm font-light text-gray-700'>
            <label className='flex gap-2 cursor-pointer'>
              <input className='w-3' type="checkbox" value={'Trousers'} onChange={toggleCategory} /> Trousers
            </label>
            <label className='flex gap-2 cursor-pointer'>
              <input className='w-3' type="checkbox" value={'Shirts'} onChange={toggleCategory} /> Shirts
            </label>
            <label className='flex gap-2 cursor-pointer'>
              <input className='w-3' type="checkbox" value={'T-Shirts'} onChange={toggleCategory} /> T-Shirts
            </label>
            <label className='flex gap-2 cursor-pointer'>
              <input className='w-3' type="checkbox" value={'Overshirts'} onChange={toggleCategory} /> Overshirts
            </label>
          </div>
        </div>
      </div>

      {/* Right Side */}
      <div className='flex-1'>
        <div className='flex justify-between items-center mb-6'>
          <Title text1={'ALL'} text2={'COLLECTIONS'} />
          <p className='text-xs text-gray-400'>{filterProducts.length} pieces</p>
        </div>

        {/* Map Products */}
        <div className='grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4 gap-y-8'>
          {filterProducts.map((item, index) => (
            <ProductItem key={index} name={item.name} id={item._id} image={item.image} />
          ))}
        </div>
      </div>

    </div>
  )
}

export default Collection
