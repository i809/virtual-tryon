import jwt from 'jsonwebtoken'

const tryonAuth = async (req, res, next) => {
  const { token } = req.headers
  if (!token) {
    return res.status(401).json({ success: false, message: 'Login required to use Virtual Try-On' })
  }
  try {
    const token_decode = jwt.verify(token, process.env.JWT_SECRET)
    req.body.userId = token_decode.id
    req.userId = token_decode.id
    next()
  } catch (error) {
    return res.status(401).json({ success: false, message: 'Invalid or expired token. Please login again.' })
  }
}

export default tryonAuth
