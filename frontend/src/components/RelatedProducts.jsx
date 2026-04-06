import React, { useContext, useEffect, useState } from 'react'
import { ShopContext } from '../context/ShopContext'
import Title from './Title';
import ProductItem from './ProductItem';

const RelatedProducts = ({ category }) => {
  const { products } = useContext(ShopContext);
  const [related, setRelated] = useState([]);

  useEffect(() => {
    if (products.length > 0) {
      let productsCopy = products.filter((item) => category === item.category);
      setRelated(productsCopy.slice(0, 5));
    }
  }, [products, category])

  if (related.length === 0) return null;

  return (
    <div className='my-24'>
      <div className='text-center py-2'>
        <Title text1={'RELATED'} text2={"PRODUCTS"} />
        <p className='w-3/4 m-auto text-xs text-gray-500 italic'>
          More from the collection
        </p>
      </div>

      <div className='grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4 gap-y-8'>
        {related.map((item, index) => (
          <ProductItem key={index} id={item._id} name={item.name} image={item.image} />
        ))}
      </div>
    </div>
  )
}

export default RelatedProducts
