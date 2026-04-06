import mongoose from 'mongoose'

const userSchema = new mongoose.Schema({
  name: { type: String, required: true },
  email: { type: String, required: true, unique: true },
  password: { type: String, required: true },
  cartData: { type: Object, default: {} },
  shopify_customer_id: { type: String, default: null },
  tryon_images_used: { type: Number, default: 0 },
  tryon_videos_used: { type: Number, default: 0 },
  tryon_period_start: { type: Date, default: Date.now }
}, { minimize: false })

const userModel = mongoose.models.user || mongoose.model('user', userSchema)

export default userModel
