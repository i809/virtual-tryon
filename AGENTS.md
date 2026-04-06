# AGENTS.md

## Project Overview

**Merfee** — Premium fashion showcase with AI Virtual Try-On.
- React + Vite + Tailwind CSS
- No backend — static product data in ShopContext
- AI Try-On via MediaPipe (client-side) + n8n webhooks (server-side)

---

## Build & Dev Commands

```bash
cd "forever-full-stack copy/frontend" && npm run dev
# Or: cd frontend && npm run dev
```

---

## Virtual Try-On Flow (per merfee_pipeline.md)

```
Screen 1: Upload Photos → MediaPipe runs locally (~200ms)
Screen 2: Review Measurements → user corrects estimates
Screen 3: Confirm → click "Generate Look"
Screen 4: WF1→WF2→WF3→poll WF6 → show image
          User clicks "Generate Video" → WF7→poll WF9 → show video
```

---

## n8n Webhook Endpoints

| WF | Endpoint | Method | Format |
|----|----------|--------|--------|
| WF1 | `/webhook/tryon/upload` | POST | multipart/form-data |
| WF2 | `/webhook/tryon/fit` | POST | application/json |
| WF3 | `/webhook/tryon/start-image` | POST | application/json |
| WF6 | `/webhook/tryon/image/status?job_id={id}` | GET | query params |
| WF7 | `/webhook/tryon/start-video` | POST | application/json |
| WF9 | `/webhook/tryon/video/status?job_id={id}` | GET | query params |

---

## Product Data Structure

Each product includes full metadata from collection_merfee JSON files:

```javascript
{
  _id: "t01",                    // internal string ID
  shopify_id: 7916116115636,     // numeric Shopify ID (sent to webhooks)
  name: "Charcoal Relaxed Unisex Trousers",
  description: "Premium copy...",
  image: ["/images/.../front.jpg", "/images/.../back.jpg"],
  category: "Trousers",
  product_type: "trousers",      // from Shopify: trousers|shirt|t-shirt|overshirt
  bestseller: true,
  size_chart: { S: { inseam: 72, waist: 80 }, M: {...}, L: {...}, XL: {...} },
  variants: [{ size: "S", available: true }, ...]
}
```

### Size Chart by Category

| Category | Fields |
|----------|--------|
| Trousers | `inseam`, `waist`, `rising_length` |
| Shirts | `chest_flat`, `shoulder`, `garment_length` |
| T-Shirts | `chest_flat`, `shoulder`, `garment_length` |
| Overshirts | `chest_flat`, `shoulder`, `garment_length` |

---

## Webhook Payload Examples

### WF2 — Fit Engine
```json
{
  "shopify_customer_id": "",
  "session_id": "sess_...",
  "confirmed_height": 175,
  "body_type": "regular",
  "gender": "male",
  "skin_tone": "medium",
  "product_id": 7916116115636,
  "product_type": "trousers",
  "product_name": "Charcoal Relaxed Unisex Trousers",
  "product_category": "Trousers",
  "companion_id": null,
  "selected_size": "M"
}
```

### WF3 — Start Image Job
```json
{
  "shopify_customer_id": "",
  "session_id": "sess_...",
  "product_id": 7916116115636,
  "product_type": "trousers",
  "product_name": "Charcoal Relaxed Unisex Trousers",
  "companion_id": null,
  "face_url": "https://r2.merfee.in/...",
  "body_url": "https://r2.merfee.in/...",
  "fit_result": { ...WF2 response... }
}
```

### WF7 — Start Video Job
```json
{
  "shopify_customer_id": "",
  "image_job_id": "img_...",
  "product_id": 7916116115636,
  "product_type": "trousers",
  "product_name": "Charcoal Relaxed Unisex Trousers",
  "fit_result": { ...WF2 response... }
}
```

---

## Project Structure

```
frontend/src/
├── App.jsx                    # Routes: /, /collection, /product/:productId
├── context/ShopContext.jsx    # 40 products with full metadata
├── pages/Home.jsx, Collection.jsx, Product.jsx
├── components/
│   ├── Navbar.jsx, Hero.jsx, Footer.jsx
│   ├── ProductItem.jsx        # Product card + Try It On button
│   ├── VirtualTryOn.jsx       # 4-screen modal (MediaPipe + n8n webhooks)
│   └── ...

collection_merfee/
├── trousers/   (6 products, each with JSON + front.jpg + back.jpg)
├── shirt/      (17 products, each with JSON + front.jpg + back.jpg)
├── tshirts/    (14 products, each with JSON + front.jpg + back.jpg)
└── overshirt/  (3 products, each with JSON + front.jpg + back.jpg)
```

---

## Code Style

- ES modules, no TypeScript
- Tailwind CSS exclusively
- Black/white aesthetic
- `const`/`let` only, async/await preferred
- Fetch API with retry (3 attempts, exponential backoff)
- MediaPipe loaded via CDN, runs in browser
