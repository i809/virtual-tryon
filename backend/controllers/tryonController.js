import FormData from 'form-data'
import fetch from 'node-fetch'
import fs from 'fs'
import path from 'path'
import { query } from '../config/postgres.js'
import userModel from '../models/userModel.js'
import productModel from '../models/productModel.js'

const N8N = (process.env.N8N_BASE_URL || '').replace(/\/tryon\/?$/, '')
const N8N_TIMEOUT = 30000

const fetchWithTimeout = async (url, options, timeoutMs = N8N_TIMEOUT) => {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const res = await fetch(url, { ...options, signal: controller.signal })
    return res
  } finally {
    clearTimeout(timer)
  }
}

const safeJsonParse = async (res) => {
  const text = await res.text()
  if (!text || !text.trim()) {
    throw new Error('Empty response body from n8n')
  }
  try {
    return JSON.parse(text)
  } catch {
    throw new Error(`Invalid JSON from n8n: ${text.substring(0, 200)}`)
  }
}

// Simple in-memory cache for status queries
const statusCache = new Map()
const CACHE_TTL = 2000 // 2 seconds cache to reduce DB load during polling

const getCached = (key) => {
  const cached = statusCache.get(key)
  if (cached && Date.now() - cached.time < CACHE_TTL) return cached.data
  return null
}

const setCache = (key, data) => {
  statusCache.set(key, { data, time: Date.now() })
  if (statusCache.size > 1000) {
    const now = Date.now()
    for (const [k, v] of statusCache) {
      if (now - v.time > 30000) statusCache.delete(k)
    }
  }
}

const getUserCustomerId = async (userId) => {
  const user = await userModel.findById(userId)
  if (!user) return `merfee_${userId}`
  if (!user.shopify_customer_id) {
    user.shopify_customer_id = `merfee_${user._id.toString()}`
    await user.save()
  }
  return user.shopify_customer_id
}

const uploadPhotos = async (req, res) => {
  try {
    const shopifyCustomerId = await getUserCustomerId(req.userId)
    const formData = new FormData()
    if (req.files?.face_photo) {
      formData.append('face_photo', req.files.face_photo[0].buffer, {
        filename: req.files.face_photo[0].originalname,
        contentType: req.files.face_photo[0].mimetype
      })
    }
    if (req.files?.body_photo) {
      formData.append('body_photo', req.files.body_photo[0].buffer, {
        filename: req.files.body_photo[0].originalname,
        contentType: req.files.body_photo[0].mimetype
      })
    }
    formData.append('shopify_customer_id', shopifyCustomerId)
    formData.append('force_new', req.body.force_new || 'false')

    console.log('[uploadPhotos] Forwarding to n8n:', `${N8N}/tryon/upload`)
    const n8nRes = await fetchWithTimeout(`${N8N}/tryon/upload`, {
      method: 'POST',
      body: formData,
      headers: formData.getHeaders()
    })

    console.log('[uploadPhotos] n8n responded:', n8nRes.status)
    if (!n8nRes.ok) {
      const errorText = await n8nRes.text().catch(() => '')
      console.error('[uploadPhotos] n8n error body:', errorText.substring(0, 500))
      throw new Error(`n8n upload failed with status ${n8nRes.status}`)
    }
    const data = await safeJsonParse(n8nRes)
    res.json(data)
  } catch (error) {
    console.error('uploadPhotos error:', error.message)
    const msg = error.name === 'AbortError' ? 'n8n upload timed out' : 'Failed to upload photos to n8n: ' + error.message
    res.status(502).json({ success: false, message: msg })
  }
}

const calculateFit = async (req, res) => {
  try {
    const shopifyCustomerId = await getUserCustomerId(req.userId)
    const payload = { ...req.body, shopify_customer_id: shopifyCustomerId }

    console.log('[calculateFit] Forwarding to n8n:', `${N8N}/tryon/fit`)
    const n8nRes = await fetchWithTimeout(`${N8N}/tryon/fit`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    })

    console.log('[calculateFit] n8n responded:', n8nRes.status)
    if (!n8nRes.ok) {
      const errorText = await n8nRes.text().catch(() => '')
      console.error('[calculateFit] n8n error body:', errorText.substring(0, 500))
      throw new Error(`n8n fit failed with status ${n8nRes.status}`)
    }
    const data = await safeJsonParse(n8nRes)
    res.json(data)
  } catch (error) {
    console.error('calculateFit error:', error.message)
    const msg = error.name === 'AbortError' ? 'n8n fit calculation timed out' : 'Failed to calculate fit: ' + error.message
    res.status(502).json({ success: false, message: msg })
  }
}

const startImageJob = async (req, res) => {
  try {
    const shopifyCustomerId = await getUserCustomerId(req.userId)
    const payload = { ...req.body, shopify_customer_id: shopifyCustomerId }

    // MongoDB is the SOLE source for garment image URLs.
    // Query by product_id, then inject URLs based on the product's category:
    //   - women: single blurred_front_image_url (no companion)
    //   - unisex/other: front_image + back_image
    const productId = payload.product_id
    let product = null
    let lookupMethod = null
    const rawCollection = productModel.collection

    if (productId) {
      try {
        product = await rawCollection.findOne({ id: productId })
        if (product) lookupMethod = 'id_number'
      } catch (dbErr) {
        console.error('[startImageJob] MongoDB query error:', dbErr.message)
      }
      if (!product) {
        try {
          product = await rawCollection.findOne({ id: String(productId) })
          if (product) lookupMethod = 'id_string'
        } catch (dbErr) {
          console.error('[startImageJob] MongoDB query (string) error:', dbErr.message)
        }
      }
    }

    if (!product) {
      console.error('[startImageJob] FATAL: product not found in MongoDB. product_id:', productId)
      return res.status(422).json({
        success: false,
        message: `Product not found in MongoDB. product_id=${productId}`
      })
    }

    const productCategory = product.category || 'unisex'

    if (!payload.fit_result) payload.fit_result = {}
    if (!payload.fit_result.prompt_variables) payload.fit_result.prompt_variables = {}
    if (!payload.fit_result.main) payload.fit_result.main = {}
    payload.fit_result.prompt_variables.product_title = product.name

    if (productCategory === 'women') {
      if (!product.blurred_front_image_url) {
        console.error('[startImageJob] FATAL: women product has no blurred_front_image_url in MongoDB. product_id:', productId)
        return res.status(422).json({
          success: false,
          message: `Women product ${productId} has no blurred_front_image_url in MongoDB. Upload the blurred image to Cloudinary and update the product.`
        })
      }
      const url = product.blurred_front_image_url
      const isStale = /\/merfee\/blurred_women\/|\.jpg(\?|$)/.test(url)
      if (isStale) console.error('[startImageJob] WARNING: stale URL in MongoDB:', url)

      payload.fit_result.prompt_variables.main_front_image = url
      payload.fit_result.main.front_image = url

      // Strip companion — women have no companion garment
      delete payload.companion_id
      delete payload.blurred_garment_url
      delete payload.blurred_companion_url
      delete payload.fit_result.prompt_variables.companion_title
      delete payload.fit_result.prompt_variables.companion_fabric
      delete payload.fit_result.companion_name
      delete payload.fit_result.companion_size

      console.log('[startImageJob] WOMEN single URL from MongoDB:')
      console.log('[startImageJob]   PRODUCT:  ', product.name)
      console.log('[startImageJob]   SHOPIFY_ID:', productId)
      console.log('[startImageJob]   URL:      ', url)
      console.log('[startImageJob]   STALE:    ', isStale)
    } else {
      if (!product.front_image || !product.back_image) {
        console.error('[startImageJob] FATAL: non-women product missing front_image/back_image in MongoDB. product_id:', productId)
        return res.status(422).json({
          success: false,
          message: `Non-women product ${productId} missing front_image or back_image in MongoDB.`
        })
      }
      payload.fit_result.prompt_variables.front_image = product.front_image
      payload.fit_result.prompt_variables.back_image = product.back_image
      payload.fit_result.main.front_image = product.front_image
      payload.fit_result.main.back_image = product.back_image

      console.log('[startImageJob] NON-WOMEN front+back from MongoDB:')
      console.log('[startImageJob]   PRODUCT:  ', product.name)
      console.log('[startImageJob]   SHOPIFY_ID:', productId)
      console.log('[startImageJob]   FRONT:    ', product.front_image)
      console.log('[startImageJob]   BACK:     ', product.back_image)
    }

    console.log('[startImageJob]   LOOKUP:   ', lookupMethod)
    console.log('[startImageJob]   CATEGORY: ', productCategory)

    console.log('[startImageJob] Forwarding to n8n:', `${N8N}/tryon/start-image`)
    const n8nRes = await fetchWithTimeout(`${N8N}/tryon/start-image`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    })

    console.log('[startImageJob] n8n responded:', n8nRes.status)
    if (!n8nRes.ok) {
      const errorText = await n8nRes.text().catch(() => '')
      console.error('[startImageJob] n8n error body:', errorText.substring(0, 500))
      throw new Error(`n8n start-image failed with status ${n8nRes.status}`)
    }
    const data = await safeJsonParse(n8nRes)
    res.json(data)
  } catch (error) {
    console.error('startImageJob error:', error.message)
    const msg = error.name === 'AbortError' ? 'n8n image job start timed out' : 'Failed to start image job: ' + error.message
    res.status(502).json({ success: false, message: msg })
  }
}

const getImageStatus = async (req, res) => {
  try {
    const { job_id } = req.query

    if (!job_id || job_id === 'undefined' || job_id === 'null') {
      return res.json({ status: 'pending', image_url: null })
    }

    // Check cache first
    const cacheKey = `img_${job_id}`
    const cached = getCached(cacheKey)
    if (cached) {
      res.set('X-Cache', 'HIT')
      return res.json(cached)
    }

    // For completed/failed jobs, fetch directly from PostgreSQL
    const dbResult = await query(
      'SELECT job_id, status, image_url, fit_result, styling_tip, generate_eligible, block_reason FROM image_jobs WHERE job_id = $1',
      [job_id]
    )
    const row = dbResult.rows[0]

    if (row && (row.status === 'image_ready' || row.status === 'failed')) {
      const fitResult = typeof row.fit_result === 'string' ? JSON.parse(row.fit_result) : row.fit_result
      const data = {
        job_id: row.job_id,
        status: row.status || 'pending',
        image_url: row.image_url || null,
        fit_result: fitResult,
        styling_tip: row.styling_tip || null,
        generate_eligible: row.generate_eligible ?? true,
        block_reason: row.block_reason || null
      }
      setCache(cacheKey, data)
      res.set('X-Cache', 'MISS')
      res.set('X-Source', 'DB')
      return res.json(data)
    }

    // Job is still pending/processing - poll WF6
    try {
      console.log('[getImageStatus] Polling WF6:', `${N8N}/tryon/image/status?job_id=${job_id}`)
      const n8nRes = await fetchWithTimeout(`${N8N}/tryon/image/status?job_id=${job_id}`)
      const data = await n8nRes.json()
      console.log('[getImageStatus] WF6 response:', JSON.stringify(data))
      
      // If WF6 returns completed status, update cache
      if (data.status === 'image_ready' || data.status === 'failed') {
        setCache(cacheKey, data)
      }
      
      res.set('X-Cache', 'MISS')
      res.set('X-Source', 'WF6')
      return res.json(data)
    } catch (n8nError) {
      // If n8n call fails but we have DB data, use it
      if (row) {
        const fitResult = typeof row.fit_result === 'string' ? JSON.parse(row.fit_result) : row.fit_result
        const data = {
          job_id: row.job_id,
          status: row.status || 'pending',
          image_url: row.image_url || null,
          fit_result: fitResult,
          styling_tip: row.styling_tip || null,
          generate_eligible: row.generate_eligible ?? true,
          block_reason: row.block_reason || null
        }
        setCache(cacheKey, data)
        res.set('X-Cache', 'MISS')
        res.set('X-Source', 'DB-Fallback')
        return res.json(data)
      }
      throw n8nError
    }
  } catch (error) {
    console.error('getImageStatus error:', error.message)
    res.json({ status: 'pending', image_url: null })
  }
}

const getVideoStatus = async (req, res) => {
  try {
    const { job_id } = req.query

    if (!job_id || job_id === 'undefined' || job_id === 'null') {
      return res.json({ status: 'pending', video_url: null })
    }

    // Check cache first
    const cacheKey = `vid_${job_id}`
    const cached = getCached(cacheKey)
    if (cached) {
      res.set('X-Cache', 'HIT')
      return res.json(cached)
    }

    // For completed jobs (video_ready/failed), fetch directly from PostgreSQL
    // For pending/processing jobs, poll WF9
    const dbResult = await query(
      'SELECT job_id, status, video_url FROM video_jobs WHERE job_id = $1',
      [job_id]
    )
    const dbRow = dbResult.rows[0]

    if (dbRow && (dbRow.status === 'video_ready' || dbRow.status === 'failed')) {
      // Job is complete or failed - return DB data directly
      const data = {
        job_id: dbRow.job_id,
        status: dbRow.status || 'pending',
        video_url: dbRow.video_url || null
      }
      setCache(cacheKey, data)
      res.set('X-Cache', 'MISS')
      res.set('X-Source', 'DB')
      return res.json(data)
    }

    // Job is still pending/processing - poll WF9
    console.log('[getVideoStatus] Polling WF9:', `${N8N}/tryon/video/status?job_id=${job_id}`)
    const n8nRes = await fetchWithTimeout(`${N8N}/tryon/video/status?job_id=${job_id}`)
    const data = await n8nRes.json()
    
    console.log('[getVideoStatus] WF9 response:', JSON.stringify(data))

    // If WF9 returns completed status, update cache
    if (data.status === 'video_ready' || data.status === 'failed') {
      setCache(cacheKey, data)
    }
    
    res.set('X-Cache', 'MISS')
    res.set('X-Source', 'WF9')
    res.json(data)
  } catch (error) {
    console.error('getVideoStatus error:', error.message)
    res.json({ status: 'pending', video_url: null })
  }
}

const startVideoJob = async (req, res) => {
  try {
    const shopifyCustomerId = await getUserCustomerId(req.userId)
    const payload = { ...req.body, shopify_customer_id: shopifyCustomerId }

    console.log('[startVideoJob] Forwarding to n8n:', `${N8N}/tryon/start-video`)
    const n8nRes = await fetchWithTimeout(`${N8N}/tryon/start-video`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    })

    const text = await n8nRes.text()
    let data
    try {
      data = JSON.parse(text)
    } catch {
      // n8n returned empty — create a fallback job in DB
      console.log('[Start Video] n8n returned empty, creating fallback job')
      const jobId = 'vid-' + Date.now() + '-' + Math.random().toString(36).substr(2, 9)
      try {
        await query(
          'INSERT INTO video_jobs (job_id, image_job_id, shopify_customer_id, product_id, status, created_at) VALUES ($1, $2, $3, $4, $5, NOW())',
          [jobId, req.body.image_job_id, shopifyCustomerId, req.body.product_id, 'pending']
        )
      } catch (dbErr) {
        console.log('[Start Video] DB insert failed:', dbErr.message)
      }
      data = { job_id: jobId, status: 'pending' }
    }
    res.json(data)
  } catch (error) {
    console.error('startVideoJob error:', error.message)
    const msg = error.name === 'AbortError' ? 'n8n video job start timed out' : 'Failed to start video job: ' + error.message
    res.status(502).json({ success: false, message: msg })
  }
}

const getTryOnHistory = async (req, res) => {
  try {
    const shopifyCustomerId = await getUserCustomerId(req.userId)

    const result = await query(
      `SELECT ij.*, vj.video_url
       FROM image_jobs ij
       LEFT JOIN video_jobs vj ON ij.job_id = vj.image_job_id
       WHERE ij.shopify_customer_id = $1 AND ij.status IN ('image_ready', 'pending', 'processing')
       ORDER BY ij.created_at DESC
       LIMIT 50`,
      [shopifyCustomerId]
    )

    const history = result.rows.map(row => {
      const fit = row.fit_result || {}
      const promptVars = fit.prompt_variables || {}
      const main = fit.main || {}
      const productName = promptVars.product_title || fit.product_name || 'Unknown Product'
      const companionName = promptVars.companion_title || fit.companion_name || null

      return {
        job_id: row.job_id,
        status: row.status || 'pending',
        image_url: row.image_url,
        video_url: row.video_url,
        product_id: row.product_id,
        product_name: productName,
        companion_id: row.companion_id,
        companion_name: companionName,
        size: main.recommended_size || promptVars.size || '',
        companion_size: fit.companion_size || null,
        fit_label: main.fit_label || '',
        comfort_score: main.comfort_score ?? null,
        styling_tip: row.styling_tip,
        body_type: promptVars.body_type || '',
        gender: promptVars.gender || '',
        height: promptVars.height || null,
        fit_result_raw: fit,
        created_at: row.created_at
      }
    })

    res.json({ success: true, history })
  } catch (error) {
    console.error('getTryOnHistory error:', error.message)
    res.status(500).json({ success: false, message: 'Failed to fetch try-on history: ' + error.message })
  }
}

export {
  uploadPhotos,
  calculateFit,
  startImageJob,
  getImageStatus,
  startVideoJob,
  getVideoStatus,
  getTryOnHistory
}
