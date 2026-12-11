# Merfee AI Virtual Try-On — Project Documentation

> **Historical.** This describes the legacy n8n + fal.ai/Kling pipeline. The current design is in [`../v2/README.md`](../v2/README.md).

## Quick Start

```bash
# 1. Navigate to project
cd "forever-full-stack copy/frontend"

# 2. Install dependencies (if fresh clone)
npm install

# 3. Start development server
npm run dev

# 4. Open browser
# http://localhost:5173/
```

## Project Overview

Merfee is a premium fashion showcase with AI Virtual Try-On. Users browse products, upload photos, and see AI-generated images of themselves wearing the garments.

**Tech Stack:**
- **Frontend:** React + Vite + Tailwind CSS
- **AI Try-On:** MediaPipe Pose (client-side) + n8n webhooks (server-side)

**Design Philosophy:**
- "Old money" / quiet luxury aesthetic
- No prices, no cart, no commerce UI
- Black/white color scheme only
- Premium typography with serif headings

## Project Structure

```
forever-full-stack copy/
├── frontend/                    # React + Vite application (customer-facing)
│   ├── src/
│   │   ├── App.jsx              # Routes: /, /collection, /product/:id
│   │   ├── main.jsx             # Entry point
│   │   ├── context/
│   │   │   └── ShopContext.jsx  # 40 products with full metadata
│   │   ├── pages/
│   │   │   ├── Home.jsx         # Hero + LatestCollection + BestSeller
│   │   │   ├── Collection.jsx   # All products with category filters
│   │   │   └── Product.jsx      # Product detail + Try It On
│   │   └── components/
│   │       ├── Navbar.jsx       # Minimal: Home, Collection, Search
│   │       ├── Hero.jsx         # Uses hero.webp
│   │       ├── Footer.jsx       # Minimal with brand logo
│   │       ├── ProductItem.jsx  # Product card + Try It On button
│   │       ├── VirtualTryOn.jsx # 4-screen modal (MediaPipe + n8n)
│   │       ├── LatestCollection.jsx
│   │       ├── BestSeller.jsx
│   │       ├── RelatedProducts.jsx
│   │       ├── SearchBar.jsx
│   │       └── Title.jsx
│   ├── public/
│   │   └── images/
│   │       ├── brand-logo.png   # Merfee brand logo
│   │       ├── hero.webp        # Home page hero image
│   │       ├── trousers/        # 6 products (front.jpg + back.jpg)
│   │       ├── shirt/           # 17 products (front.jpg + back.jpg)
│   │       ├── tshirts/         # 14 products (front.jpg + back.jpg)
│   │       └── overshirt/       # 3 products (front.jpg + back.jpg)
│   ├── .env                     # VITE_N8N_URL configuration
│   └── package.json
├── collection_merfee/           # Original product data (JSON + images)
│   ├── trousers/                # 6 products
│   ├── shirt/                   # 17 products
│   ├── tshirts/                 # 14 products
│   └── overshirt/               # 3 products
├── test/                        # n8n workflow JSON templates
│   ├── WF1-photo-upload.json
│   ├── WF2-fit-engine.json
│   ├── WF3-start-image.json
│   ├── WF6-image-status.json
│   ├── WF7-start-video.json
│   └── WF9-video-status.json
├── docs/                        # This documentation
│   ├── PROJECT.md               # This file
│   └── context/
│       ├── PROJECT_BRIEF.md     # High-level overview of changes
│       └── TECHNICAL_CHANGES.md # Detailed technical implementation
├── merfee_pipeline.md           # Pipeline architecture spec
└── AGENTS.md                    # Agent coding guidelines
```

## Pages

| Route | Component | Description |
|-------|-----------|-------------|
| `/` | Home | Hero image + Latest Collections + Best Sellers |
| `/collection` | Collection | All 40 products with category filters |
| `/product/:id` | Product | Product detail with Try It On button |

## Virtual Try-On Flow

```
Screen 1: Upload Photos
  → Face photo + body photo upload
  → MediaPipe Pose runs locally (body type + skin tone detection)

Screen 2: Your Details
  → Height, Gender, Body Type, Skin Tone inputs
  → Size selection (S/M/L/XL)
  → Optional: Add companion garment

Screen 3: Confirm
  → Main garment summary
  → Optional companion garment with size picker
  → Comfort score display
  → "Generate Look" button

Screen 4: Results
  → Generated image + fit card
  → Styling tip (arrives ~5s after image)
  → Video generation (user-triggered)
```

## n8n Webhook Integration

All calls go to a single webhook URL. The `workflow` field in the request body determines which operation to perform.

| workflow value | Endpoint Equivalent | Method | Description |
|---------------|-------------------|--------|-------------|
| (upload) | /tryon/upload | POST | Upload face + body photos |
| `fit` | /tryon/fit | POST | Calculate fit with optional companion |
| `start-image` | /tryon/start-image | POST | Start image generation |
| `image-status` | /tryon/image/status | GET | Poll for image status |
| `start-video` | /tryon/start-video | POST | Start video generation |
| `video-status` | /tryon/video/status | GET | Poll for video status |

**Environment Variable:**
```
VITE_N8N_URL = "http://localhost:5678/webhook-test/{uuid}"
```

**Test Mode:** Click "Execute workflow" in n8n before each test call.
**Production Mode:** Activate workflow and use `/webhook/{uuid}` URL.

## Product Data

Each product in `ShopContext.jsx` includes:
```javascript
{
  _id: "t01",                    // Internal string ID
  shopify_id: 7916116115636,     // Numeric Shopify ID (sent to webhooks)
  name: "Charcoal Relaxed Unisex Trousers",
  description: "Premium copy...",
  image: ["/images/.../front.jpg", "/images/.../back.jpg"],
  category: "Trousers",
  product_type: "trousers",      // trousers | shirt | t-shirt | overshirt
  bestseller: true,
  size_chart: { S: {...}, M: {...}, L: {...}, XL: {...} },
  variants: [{ size: "S", available: true }, ...]
}
```

**Total: 40 products** (6 Trousers + 17 Shirts + 14 T-Shirts + 3 Overshirts)

## Companion Garment Feature

Users can optionally select a second garment to pair with the main one:
- Only shows products from a different category than the main garment
- User selects companion product and size
- WF2 sends both `companion_id` and `selected_companion_size`
- WF2 returns fit results for both main and companion
- WF3 includes `companion_id` in the image generation request

## Build Commands

```bash
# Development
cd frontend && npm run dev

# Production build
cd frontend && npm run build

# Lint
cd frontend && npm run lint

# Preview production build
cd frontend && npm run preview
```
