# Technical Changes — Detailed Implementation

## 1. Product Data Structure (ShopContext.jsx)

### Before
```javascript
{ _id: "1", name: "Classic White T-Shirt", price: 29.99, image: ["unsplash_url"] }
```

### After
```javascript
{
  _id: "t01",                              // Internal string ID
  shopify_id: 7916116115636,               // Numeric Shopify ID (sent to webhooks as product_id)
  name: "Charcoal Relaxed Unisex Trousers",
  description: "Crafted from premium cotton...",
  image: ["/images/trousers/CHARCOAL.../front.jpg", "/images/trousers/CHARCOAL.../back.jpg"],
  category: "Trousers",                    // Display category
  product_type: "trousers",                // Sent to webhooks
  bestseller: true,
  size_chart: {                            // Real garment measurements from collection_merfee JSON
    S: { inseam: 72, waist: 80, rising_length: 28 },
    M: { inseam: 74, waist: 86, rising_length: 29 },
    L: { inseam: 76, waist: 92, rising_length: 30 },
    XL: { inseam: 76, waist: 100, rising_length: 30.5 }
  },
  variants: [                              // Size availability
    { size: "S", available: true },
    { size: "M", available: false },
    { size: "L", available: true },
    { size: "XL", available: true }
  ]
}
```

### Size Chart Types
| Category | Fields |
|----------|--------|
| Trousers | `inseam`, `waist`, `rising_length` |
| Shirts | `chest_flat`, `shoulder`, `garment_length` |
| T-Shirts | `chest_flat`, `shoulder`, `garment_length` |
| Overshirts | `chest_flat`, `shoulder`, `garment_length` |

**Note:** `chest_flat` is HALF chest measurement in cm. Must multiply by 2 for full circumference when calculating fit.

---

## 2. VirtualTryOn.jsx — Complete Rewrite

### State Management
```javascript
// Session
sessionId                    // Unique per try-on session

// Photos (local until user confirms)
facePhoto, bodyPhoto         // File objects
facePreview, bodyPreview     // Object URLs for display

// MediaPipe
isAnalyzing                  // Loading state
analysisDone                 // MediaPipe completed

// Measurements (user-editable)
measurements: {
  height: '',                // cm
  gender: 'male',            // male | female
  bodyType: 'regular',       // slim | regular | athletic | broad
  skinTone: 'medium',        // fair | medium | olive | brown | dark
  selectedSize: 'M'          // S | M | L | XL
}

// Companion garment (optional)
companionProduct             // Product object or null
companionSize                // S | M | L | XL
showCompanionPicker          // Toggle companion selection UI

// Server-side (after WF1)
faceUrl, bodyUrl             // R2 CDN URLs from WF1
fitResult                    // Main garment fit result
companionFitResult           // Companion garment fit result

// Image generation
imageJobId, imageUrl, imageStatus, stylingTip, imageProgress, imageProgressText

// Video generation
videoJobId, videoUrl, videoStatus, videoProgress, videoProgressText
```

### MediaPipe Pose Estimation
- **Library:** `@mediapipe/tasks-vision@0.10.14` (ESM import)
- **Model:** `pose_landmarker_lite` (lightweight, fast)
- **Delegate:** CPU (more reliable than GPU)
- **Process:**
  1. User uploads body photo
  2. `createImageBitmap` → canvas
  3. `PoseLandmarker.detect(canvas)` → 33 landmarks
  4. Calculate hip-to-shoulder ratio: `hipW / shoulderW`
  5. Classify: >1.1=slim, 0.95-1.1=regular, 0.85-0.95=athletic, <0.85=broad
  6. Sample skin tone from face region (landmarks 0-10 area)
  7. Pre-fill Screen 2 form with detected values

### Fit Calculation (calcFit)
```javascript
// Base body measurements (full circumference in cm)
male:   { chest: 96, waist: 84 }  // reference height: 175cm
female: { chest: 88, waist: 72 }  // reference height: 160cm

// Scale by user height
bodyChest = base.chest * (userHeight / refHeight)

// Adjust by body type
slim:     bodyChest *= 0.92
regular:  bodyChest *= 1.0
athletic: bodyChest *= 1.05
broad:    bodyChest *= 1.10

// Compare with garment (chest_flat * 2 = full circumference)
garmentChest = size_chart[size].chest_flat * 2
fitRatio = (garmentChest - bodyChest) / bodyChest

// Fit labels (simplified)
fitRatio < 0.05 → "Too Tight" (generateEligible: false)
fitRatio >= 0.05 → "Ideal"
```

### Webhook Calls

#### WF1 — Photo Upload
```javascript
// Method: POST
// Format: multipart/form-data
// URL: N8N_URL (single endpoint)
FormData:
  face_photo: File (face.jpg)
  body_photo: File (body.jpg)
  shopify_customer_id: ""
  force_new: "true"
```

#### WF2 — Fit Engine
```javascript
// Method: POST
// Format: application/json
// URL: N8N_URL
Body:
  workflow: "fit"
  shopify_customer_id: ""
  session_id: string
  confirmed_height: number (cm)
  body_type: string (slim/regular/athletic/broad)
  gender: string (male/female)
  skin_tone: string (fair/medium/olive/brown/dark)
  product_id: number (shopify_id)
  product_type: string (trousers/shirt/t-shirt/overshirt)
  product_name: string
  product_category: string
  companion_id: number | null (shopify_id of companion)
  selected_size: string (S/M/L/XL)
  selected_companion_size: string | null
  chest: null
  waist: null
  hip: null
```

#### WF3 — Start Image Job
```javascript
// Method: POST
// Format: application/json
// URL: N8N_URL
Body:
  workflow: "start-image"
  shopify_customer_id: ""
  session_id: string
  product_id: number (shopify_id)
  product_type: string
  product_name: string
  companion_id: number | null
  face_url: string (from WF1)
  body_url: string (from WF1)
  fit_result: object (entire WF2 response)
```

#### WF6 — Image Status Poll
```javascript
// Method: GET
// URL: N8N_URL?workflow=image-status&job_id={id}
// Polls every 3s, max 60 attempts
```

#### WF7 — Start Video Job
```javascript
// Method: POST
// Format: application/json
// URL: N8N_URL
Body:
  workflow: "start-video"
  shopify_customer_id: ""
  image_job_id: string
  product_id: number
  product_type: string
  product_name: string
  fit_result: object
```

#### WF9 — Video Status Poll
```javascript
// Method: GET
// URL: N8N_URL?workflow=video-status&job_id={id}
// Polls every 5s, max 120 attempts
```

---

## 3. Companion Garment Feature

### Implementation
- **Screen 3** shows "+ Add a Companion Garment" button
- Clicking reveals grid of 8 products from different category
- Selecting a product shows it with size picker (S/M/L/XL)
- Can remove companion with ✕ button
- WF2 sends `companion_id` (numeric shopify_id) and `selected_companion_size`
- WF2 response includes `companion` object with fit result
- WF3 includes `companion_id` in request

### Filtering Logic
```javascript
const companionOptions = products.filter(p =>
  p._id !== product._id &&           // Not the same product
  p.category !== product.category     // Different category
).slice(0, 8);                        // Show max 8 options
```

---

## 4. UI/UX Changes

### Modal Design
- **Desktop:** `max-w-2xl` (672px), centered
- **Mobile:** Full width, bottom sheet (`items-end sm:items-center`)
- **No close on outside click** — removed `onClick={onClose}` from overlay
- **No ESC key close** — user must click "Close" button
- **Header:** Sticky, with "Virtual Try-On" title and "Close" button
- **Step indicators:** `Step 01`, `Step 02`, `Step 03`, `Result`

### Styling
- **Headings:** `font-serif` (serif font for premium feel)
- **Labels:** `tracking-[0.3em]` to `tracking-[0.4em]` uppercase
- **Buttons:** Square edges (`rounded-sm`), black/white only
- **Progress bars:** Thin (h-0.5 or h-1)
- **Spacing:** Generous padding (`p-5 sm:p-10`)

### Fit Labels (Simplified)
- Only two labels: **"Ideal"** or **"Too Tight"**
- Removed: "Tight", "Loose", "Oversized"
- "Too Tight" → `generateEligible: false` (can't generate)

---

## 5. Files Modified

| File | Changes |
|------|---------|
| `ShopContext.jsx` | Replaced 10 placeholder products with 40 real products with full metadata |
| `VirtualTryOn.jsx` | Complete rewrite: MediaPipe, webhooks, companion selection, premium UI |
| `ProductItem.jsx` | Removed price, added Try It On button, premium styling |
| `Navbar.jsx` | Removed About, Contact, Cart, Profile. Added brand logo |
| `Footer.jsx` | Simplified to logo + copyright |
| `Hero.jsx` | Uses hero.webp instead of old image |
| `Home.jsx` | Removed OurPolicy, NewsletterBox references |
| `Collection.jsx` | Updated categories, removed price sorting |
| `Product.jsx` | Removed Add to Cart, size selection, price |
| `App.jsx` | Removed unused routes |
| `.env` | `VITE_N8N_URL` configuration |

## 6. Files Deleted

- `pages/About.jsx`, `Contact.jsx`, `Cart.jsx`, `Login.jsx`, `Orders.jsx`, `PlaceOrder.jsx`, `Verify.jsx`
- `components/OurPolicy.jsx`, `NewsletterBox.jsx`

---

## 7. n8n Webhook Setup

### Test Mode
1. Open n8n at `http://localhost:5678`
2. Click "Execute workflow" on canvas
3. Webhook accepts ONE call
4. Repeat for each test

### Production Mode
1. Activate workflow (toggle in top-right)
2. Change `.env` to: `VITE_N8N_URL = "http://localhost:5678/webhook/{uuid}"`
3. Webhook accepts unlimited calls

### Workflow JSON Files
Located in `test/` folder:
- `WF1-photo-upload.json` — Returns mock session_id, face_url, body_url
- `WF2-fit-engine.json` — Returns mock fit result with main + companion
- `WF3-start-image.json` — Returns mock job_id
- `WF6-image-status.json` — Returns image_ready immediately
- `WF7-start-video.json` — Returns mock video_job_id
- `WF9-video-status.json` — Returns video_ready immediately
