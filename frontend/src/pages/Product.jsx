import { useContext, useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { ShopContext } from "../context/ShopContext";
import { useAuth } from "../context/AuthContext";
import RelatedProducts from "../components/RelatedProducts";
import VirtualTryOn from "../components/VirtualTryOn";
import AuthModal from "../components/AuthModal";

const Product = () => {
  const { productId } = useParams();
  const { products } = useContext(ShopContext);
  const { isAuthenticated } = useAuth();
  const [productData, setProductData] = useState(null);
  const [image, setImage] = useState("");
  const [showTryOnModal, setShowTryOnModal] = useState(false);
  const [showAuthModal, setShowAuthModal] = useState(false);

  useEffect(() => {
    const found = products.find((item) => item._id === productId);
    if (found) {
      setProductData(found);
      setImage(found.image[0]);
    }
  }, [productId, products]);

  if (!productData) {
    return <div className="opacity-0 h-screen"></div>;
  }

  const handleTryOn = () => {
    if (isAuthenticated) {
      setShowTryOnModal(true);
    } else {
      setShowAuthModal(true);
    }
  };

  return (
    <div className="border-t pt-10 transition-opacity ease-in duration-500 opacity-100">
      {/*----------- Product Data-------------- */}
      <div className="flex gap-12 sm:gap-16 flex-col sm:flex-row">
        {/*---------- Product Images------------- */}
        <div className="flex-1 flex flex-col-reverse gap-3 sm:flex-row">
          <div className="flex sm:flex-col overflow-x-auto sm:overflow-y-scroll justify-between sm:justify-normal sm:w-[18.7%] w-full">
            {productData.image.map((img, index) => (
              <img
                onClick={() => setImage(img)}
                src={img}
                key={index}
                className={`w-[48%] sm:w-full sm:mb-3 flex-shrink-0 cursor-pointer object-cover ${img === image ? 'border-2 border-gray-800' : 'border border-gray-200'}`}
                alt=""
              />
            ))}
          </div>
          <div className="w-full sm:w-[80%] bg-gray-50">
            <img className="w-full h-auto object-cover" src={image} alt={productData.name} />
          </div>
        </div>

        {/* -------- Product Info ---------- */}
        <div className="flex-1">
          <h1 className="font-medium text-2xl mt-2 tracking-wide">{productData.name}</h1>
          <p className="mt-1 text-xs tracking-widest uppercase text-gray-400">{productData.category}</p>

          <p className="mt-6 text-gray-500 leading-relaxed text-sm">
            {productData.description}
          </p>

          <div className="mt-10">
            <button
              onClick={handleTryOn}
              className="w-full bg-black text-white px-8 py-4 text-sm hover:bg-gray-800 transition-all duration-300 font-medium shadow-lg hover:shadow-xl tracking-widest uppercase"
            >
              Try It On
            </button>
          </div>

          <hr className="mt-10 border-gray-200" />
          <div className="text-sm text-gray-400 mt-5 flex flex-col gap-2">
            <p>Unisex fit — designed for everyone</p>
            <p>Premium cotton, breathable and soft</p>
            <p>Machine washable at 30 degrees</p>
          </div>
        </div>
      </div>

      {/* --------- Description & Review Section ------------- */}
      <div className="mt-20">
        <div className="flex">
          <b className="border px-5 py-3 text-sm tracking-wide uppercase">Details</b>
          <p className="border px-5 py-3 text-sm text-gray-500 tracking-wide uppercase">Composition</p>
        </div>
        <div className="flex flex-col gap-4 border px-6 py-6 text-sm text-gray-500 leading-relaxed">
          <p>{productData.description}</p>
          <p>
            This garment is crafted from premium natural fibers, selected for their
            breathability, softness, and longevity. Each piece is designed to improve
            with wear — developing a unique character that is entirely your own.
          </p>
        </div>
      </div>

      {/* --------- display related products ---------- */}
      <RelatedProducts category={productData.category} />

      {/* --------- Virtual Try-On Modal ---------- */}
      {showTryOnModal && (
        <VirtualTryOn
          product={productData}
          onClose={() => setShowTryOnModal(false)}
        />
      )}

      {/* --------- Auth Modal ---------- */}
      {showAuthModal && (
        <AuthModal onClose={() => setShowAuthModal(false)} />
      )}
    </div>
  );
};

export default Product;
