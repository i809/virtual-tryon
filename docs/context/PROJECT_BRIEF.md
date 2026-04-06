# Project Brief — Merfee AI Virtual Try-On

## What This Project Is

A premium fashion showcase website for **Merfee** — a clothing brand. Users browse products, upload photos, and use AI-powered virtual try-on to see themselves wearing garments.

**Key Design Principle:** "Old money" / quiet luxury aesthetic. No prices, no cart, no commerce. Pure visual showcase.

---

## Current State (What Exists Now)

### Pages
- **Home** — Hero image + Latest Collections (10 products) + Best Sellers (5 products)
- **Collection** — All 40 products with category filter (Trousers, Shirts, T-Shirts, Overshirts) + search
- **Product** — Product detail page with front/back image gallery + Try It On button

### Virtual Try-On (4 Screens)
1. **Upload** — Face + body photo upload, MediaPipe auto-analyzes body type
2. **Details** — Height, gender, body type, skin tone, size selection, optional companion garment
3. **Confirm** — Main garment + companion summary, comfort score, generate button
4. **Results** — Generated image, styling tip, optional video generation

### Products
- 40 real products from `collection_merfee/` folder
- Each has: Shopify ID, size chart, variants, front/back images
- Categories: Trousers (6), Shirts (17), T-Shirts (14), Overshirts (3)

### Backend Integration
- **MediaPipe Pose** — Runs in browser, detects body type + skin tone
- **n8n Webhooks** — Single endpoint with `workflow` field to route operations
- **WF1** — Photo upload (multipart/form-data)
- **WF2** — Fit engine with companion garment support
- **WF3** — Start image generation
- **WF6** — Poll image status
- **WF7** — Start video generation
- **WF9** — Poll video status

---

## Changes Made (From Original Forever Template)

### Removed
- About, Contact, Cart, Login, Orders, PlaceOrder, Verify pages
- OurPolicy, NewsletterBox components
- All pricing, currency, delivery fee references
- Add to Cart functionality, size selection on product pages
- Purple/blue gradients — replaced with black/white

### Added
- 40 real Merfee products with full metadata (shopify_id, size_chart, variants)
- MediaPipe Pose estimation for body type detection
- n8n webhook integration for AI try-on
- Companion garment selection (optional second garment)
- Brand logo (brand-logo.png) and hero image (hero.webp)
- Premium modal design (no close on outside click, mobile-responsive)

### Modified
- Navbar: Only Home, Collection, Search (removed About, Contact, Cart, Profile)
- Footer: Minimal — logo + copyright only
- Product cards: No price, premium styling, Try It On button
- Product page: No Add to Cart, no size selection — only Try It On
- Hero: Uses hero.webp instead of old hero image

---

## How to Run

```bash
cd "forever-full-stack copy/frontend"
npm run dev
# Open http://localhost:5173/
```

---

## Files to Know

| File | Purpose |
|------|---------|
| `frontend/src/context/ShopContext.jsx` | All 40 products with metadata |
| `frontend/src/components/VirtualTryOn.jsx` | Try-on modal (MediaPipe + webhooks) |
| `frontend/src/components/ProductItem.jsx` | Product card with Try It On |
| `frontend/.env` | n8n webhook URL |
| `merfee_pipeline.md` | Pipeline architecture specification |
| `AGENTS.md` | Agent coding guidelines |
| `docs/context/TECHNICAL_CHANGES.md` | Detailed technical implementation |
