import { useContext, useEffect, useState } from 'react'
import { ShopContext } from '../context/ShopContext'
import { assets } from '../assets/assets';
import Title from '../components/Title';
import ProductItem from '../components/ProductItem';

const Women = () => {
  const { womenProducts, search, showSearch } = useContext(ShopContext);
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
    let productsCopy = womenProducts.slice();

    if (showSearch && search) {
      productsCopy = productsCopy.filter(item =>
        item.name.toLowerCase().includes(search.toLowerCase())
      )
    }

    if (category.length > 0) {
      productsCopy = productsCopy.filter(item => category.includes(item.category));
    }

    setFilterProducts(productsCopy)
  }, [category, search, showSearch, womenProducts])

  return (
    <div className='flex flex-col sm:flex-row gap-1 sm:gap-10 pt-10 border-t'>

      <div className='min-w-60'>
        <p onClick={() => setShowFilter(!showFilter)} className='my-2 text-xl flex items-center cursor-pointer gap-2 tracking-wide'>
          FILTERS
          <img className={`h-3 sm:hidden ${showFilter ? 'rotate-90' : ''}`} src={assets.dropdown_icon} alt="" />
        </p>
        <div className={`border border-gray-300 pl-5 py-3 mt-6 ${showFilter ? '' : 'hidden'} sm:block`}>
          <p className='mb-3 text-sm font-medium tracking-widest uppercase'>CATEGORIES</p>
          <div className='flex flex-col gap-2 text-sm font-light text-gray-700'>
            <label className='flex gap-2 cursor-pointer'>
              <input className='w-3' type="checkbox" value={'Tops'} onChange={toggleCategory} /> Tops
            </label>
            <label className='flex gap-2 cursor-pointer'>
              <input className='w-3' type="checkbox" value={'Bottoms'} onChange={toggleCategory} /> Bottoms
            </label>
            <label className='flex gap-2 cursor-pointer'>
              <input className='w-3' type="checkbox" value={'Dresses'} onChange={toggleCategory} /> Dresses
            </label>
          </div>
        </div>
      </div>

      <div className='flex-1'>
        <div className='flex justify-between items-center mb-6'>
          <Title text1={'WOMEN'} text2={'COLLECTION'} />
          <p className='text-xs text-gray-400'>{filterProducts.length} pieces</p>
        </div>

        <div className='grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4 gap-y-8'>
          {filterProducts.map((item, index) => (
            <ProductItem key={index} name={item.name} id={item._id} image={item.image} />
          ))}
        </div>
      </div>

    </div>
  )
}

export default Women