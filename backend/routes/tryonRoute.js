import express from 'express'
import upload from '../middleware/multer.js'
import tryonAuth from '../middleware/tryonAuth.js'
import {
  uploadPhotos,
  calculateFit,
  startImageJob,
  getImageStatus,
  startVideoJob,
  getVideoStatus,
  getTryOnHistory
} from '../controllers/tryonController.js'

const router = express.Router()

router.post('/upload', tryonAuth, upload.fields([
  { name: 'face_photo', maxCount: 1 },
  { name: 'body_photo', maxCount: 1 }
]), uploadPhotos)

router.post('/fit', tryonAuth, calculateFit)
router.post('/start-image', tryonAuth, startImageJob)
router.get('/image/status', tryonAuth, getImageStatus)
router.post('/start-video', tryonAuth, startVideoJob)
router.get('/video/status', tryonAuth, getVideoStatus)
router.get('/history', tryonAuth, getTryOnHistory)

export default router
