# AGENTS.md

> **Legacy app.** This file documents the current n8n + fal.ai pipeline. The
> replacement platform is specified in [`v2/`](v2/README.md); read `v2/AGENTS.md`
> before writing new try-on code. Do not extend the legacy pipeline unless the
> task explicitly targets it.

## Project Overview

**Merfee** — Premium fashion showcase with AI Virtual Try-On.
- React 18 + Vite + Tailwind CSS (frontend)
- Express backend on port 4000 (proxy via Vite dev server)
- AI Try-On via MediaPipe (client-side) + n8n webhooks (server-side)

---

## Monorepo Packages

| Package | Location | Stack | Entrypoint |
|---------|----------|-------|------------|
| frontend | `frontend/` | React 18, Vite, Tailwind | `src/main.jsx` → `src/App.jsx` |
| backend | `backend/` | Express, Mongoose, Cloudinary | `server.js` |
| shopify-tryon | `shopify-tryon/` | Vanilla JS modal for Shopify | `merfee-tryon.js` |

Root scripts use `concurrently`. The `admin/` directory exists and is part of the root dev script; root `install-all`/`dev` assume it.

---

## Build & Dev Commands

```bash
# Install everything
npm run install-all        # root installs deps + frontend + backend

# Dev (concurrent frontend + backend)
npm run dev                # from root

# Or run separately
cd frontend && npm run dev      # Vite dev server (port 5173 by default)
cd backend && npm run server    # nodemon on port 4000 (kills existing 4000 first)

# Frontend only
cd frontend && npm run build    # vite build
cd frontend && npm run lint     # eslint . --ext js,jsx
cd frontend && npm run preview  # vite preview
```

---

## Vite Dev Proxy

`frontend/vite.config.js` proxies during dev:
- `/api` → `http://localhost:4000`
- `/r2-video` → `https://pub-4b27a467832246649c29ec5594ab497a.r2.dev` (with CORS header injection)

Production build does **not** include this proxy — backend/r2 calls must be routed externally.

---

## App Routes (`frontend/src/App.jsx`)

| Route | Page | Notes |
|-------|------|-------|
| `/` | Home | |
| `/collection` | Collection | |
| `/women` | Women | |
| `/product/:productId` | Product | |
| `/my-tryons` | MyTryOns | `<ProtectedRoute>` wrapper |

Global providers: `TryOnProvider` (context), `ToastContainer`, `Navbar`, `SearchBar`, `Footer`, `TryOnPortal` (modal).

---

## Virtual Try-On Flow

1. Upload Photos → MediaPipe runs locally (~200ms)
2. Review Measurements → user corrects estimates
3. Confirm → click "Generate Look"
4. Image pipeline: WF1 → WF2 → WF3 → poll WF6 → show image
5. Video pipeline: click "Generate Video" → WF7 → poll WF9 → show video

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

Products live in `frontend/src/context/ShopContext.jsx` (static, 40 items). Each product:

```javascript
{
  _id: "t01",                    // internal string ID
  shopify_id: 7916116115636,     // numeric Shopify ID (sent to webhooks)
  name: "Charcoal Relaxed Unisex Trousers",
  description: "Premium copy...",
  image: ["/images/.../front.jpg", "/images/.../back.jpg"],
  category: "Trousers",
  product_type: "trousers",      // trousers | shirt | t-shirt | overshirt
  bestseller: true,
  size_chart: { S: { inseam: 72, waist: 80 }, ... },
  variants: [{ size: "S", available: true }, ...]
}
```

### Size Chart by Category

| Category | Fields |
|----------|--------|
| Trousers | `inseam`, `waist`, `rising_length` |
| Shirts / T-Shirts / Overshirts | `chest_flat`, `shoulder`, `garment_length` |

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
  "fit_result": { /* WF2 response */ }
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
  "fit_result": { /* WF2 response */ }
}
```

---

## Code Style

- ES modules, no TypeScript
- Tailwind CSS exclusively; black/white aesthetic
- `const`/`let` only, async/await preferred
- Fetch API with retry (3 attempts, exponential backoff)
- MediaPipe loaded via CDN, runs in browser

---

## Project Structure (key files)

```
frontend/src/
├── App.jsx                    # Routes
├── context/ShopContext.jsx    # 40 products + metadata
├── context/TryOnContext.jsx   # Try-on modal state
├── pages/                     # Home, Collection, Women, Product, MyTryOns
├── components/
│   ├── VirtualTryOn.jsx       # 4-screen modal (MediaPipe + n8n webhooks)
│   ├── ProductItem.jsx        # Product card + Try It On button
│   ├── Navbar.jsx, Footer.jsx, SearchBar.jsx
│   └── ...

collection_merfee/
├── trousers/   (6 products: JSON + front.jpg + back.jpg)
├── shirt/      (17 products)
├── tshirts/    (14 products)
└── overshirt/  (3 products)
```
