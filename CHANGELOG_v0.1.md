# Merfee VTON — Changelog v0.1

> **Historical.** This records the legacy n8n + fal.ai/Kling pipeline. The current design is in [`v2/`](v2/README.md).

## Implementation Status & Current State

---

## Overview

This document tracks all changes made to the Merfee AI Virtual Try-On platform as of April 2026. It covers the women collection feature, face preprocessing pipeline, and current project status.

---

## 1. Women Collection — New Feature

### What Was Added

A complete women's collection page with 20 products, accessible at `/women`.

### Files Changed

| File | Action | Description |
|------|--------|-------------|
| `frontend/src/pages/Women.jsx` | CREATED | New women collection page with filter sidebar |
| `frontend/src/context/ShopContext.jsx` | MODIFIED | Added 20 women products + `womenProducts` export |
| `frontend/src/App.jsx` | MODIFIED | Added `/women` route |
| `frontend/src/components/Navbar.jsx` | MODIFIED | Added "Women" nav link (desktop + mobile) |
| `frontend/public/images/women/` | CREATED | Women product images (20 products × 2 images) |

### Products Added (20 total)

| Category | Count | IDs | Size Range |
|----------|-------|-----|-----------|
| Tops | 8 | w01–w08 | XS, S, M, L |
| Bottoms | 6 | w09–w14 | XS, S, M, L |
| Dresses | 6 | w15–w20 | S, M, L, XL (some have XS) |

### Product Structure

Each women product follows this format in `ShopContext.jsx`:

```javascript
{
  _id: "w01",
  shopify_id: 8035321381044,
  name: "Asymmetric Structured Top",
  description: "...",
  image: ["/images/women/tops/ASYMMETRIC_STRUCTURED_TOP.jpg", "/images/women/tops/ASYMMETRIC_STRUCTURED_TOP_back.jpg"],
  category: "Tops",
  product_type: "women_top",
  gender: "women",
  bestseller: false,
  size_chart: { XS: {...}, S: {...}, M: {...}, L: {...} },
  variants: [...],
  tryon_enabled: true
}
```

### VirtualTryOn Integration

Women products have special handling in `VirtualTryOn.jsx`:

- **Gender selector hidden** — auto-set to "female"
- **Companion garment disabled** — not shown for women products
- **WF2/WF3 payloads** include `category: "women"` and `product_category` field
- **`isWomenProduct` flag** — `product.gender === 'women'`

### Filter Sidebar

Women page has 3 category filters:
- Tops (8 products)
- Bottoms (6 products)
- Dresses (6 products)

---

## 2. Face Preprocessing — New Feature

### What Was Added

A browser-side face photo preprocessing pipeline that runs silently before upload. No server processing, no API cost.

### Files Changed

| File | Action | Description |
|------|--------|-------------|
| `frontend/src/utils/facePreprocess.js` | CREATED | All preprocessing functions |
| `frontend/src/components/VirtualTryOn.jsx` | MODIFIED | Uses new preprocessing in `handleFile()` |

### Pipeline (Face Photo)

```
EXIF Rotation → Histogram Equalization (conditional) → Adaptive Gamma Correction
→ Skin Tone Sampling → Unsharp Mask (conditional) → Resize to 512×512 → JPEG 92%
```

### Pipeline (Body Photo)

```
EXIF Rotation → Histogram Equalization (conditional) → Adaptive Gamma Correction
→ Resize to max 1920px → JPEG 85%
```

### Key Parameters (from face-preprocessing-approach.md)

| Parameter | Value | Source |
|-----------|-------|--------|
| Histogram spread threshold | 180 (skip if >= 180) | Section 2.4 |
| Gamma formula | `(128 / meanLuminance) ^ 0.4` | Section 2.5 |
| Unsharp mask radius | 2px | Section 2.6 |
| Unsharp mask strength | 0.6 (60%) | Section 2.6 |
| Unsharp mask threshold | 8 | Section 2.6 |
| Face output size | 512×512 | Section 2.7 |
| Face JPEG quality | 0.92 | Section 2.8 |
| Body JPEG quality | 0.85 | — |
| Body max dimension | 1920px | — |

### Skin Tone Detection

- Samples center 20×20px of the image
- Luminance formula: `0.2R + 0.7G + 0.1B`
- Maps to: `fair` (>210), `light` (>180), `medium` (>150), `tan` (>120), `deep` (>90), `dark` (≤90)
- Used in WF2/WF3 payloads as `skin_tone` field

### VirtualTryOn Integration

```javascript
// Face branch in handleFile()
const { blob, skinTone } = await preprocessFacePhoto(file);
const preprocessedFile = new File([blob], 'face.jpg', { type: 'image/jpeg' });
setFacePhoto(preprocessedFile);
setFaceSkinTone(skinTone);

// Body branch in handleFile()
const blob = await preprocessBodyPhoto(file);
const preprocessedFile = new File([blob], 'body.jpg', { type: 'image/jpeg' });
setBodyPhoto(preprocessedFile);
```

### WF2/WF3 Payload Update

```javascript
skin_tone: faceSkinTone || measurements.skinTone
```

Face skin tone takes priority. Falls back to body-based skin tone if face preprocessing fails.

### Error Handling

If preprocessing fails at any step, falls back to existing `compressImage()` behavior. Never blocks the user.

---

## 3. What Was NOT Implemented (By Design)

### Face Cropping (Section 2.3)

Removed per user decision. The face preprocessing operates on the full image, not a cropped face region.

**Impact:**
- No MediaPipe Face Landmarker required
- Skin tone sampling is from full image center (less reliable for off-center faces)
- Simpler pipeline, faster processing

### MediaPipe Face Landmarker (Section 2.2)

Not needed since face cropping was removed. Only MediaPipe PoseLandmarker is used (for body analysis).

---

## 4. Current Project Structure

```
frontend/
├── public/
│   └── images/
│       ├── brand-logo.png
│       ├── hero.webp
│       ├── trousers/          # 6 products
│       ├── shirt/            # 17 products
│       ├── tshirts/          # 14 products
│       ├── overshirt/         # 3 products
│       └── women/            # 20 products (NEW)
│           ├── tops/
│           ├── bottoms/
│           └── dresses/
├── src/
│   ├── App.jsx              # Routes: /, /collection, /women, /product/:id, /my-tryons
│   ├── context/
│   │   ├── ShopContext.jsx    # 60 products (40 men + 20 women)
│   │   ├── AuthContext.jsx
│   │   └── TryOnContext.jsx
│   ├── pages/
│   │   ├── Home.jsx
│   │   ├── Collection.jsx    # Men collection
│   │   ├── Women.jsx         # Women collection (NEW)
│   │   ├── Product.jsx
│   │   └── MyTryOns.jsx
│   ├── components/
│   │   ├── Navbar.jsx         # Home, Collection, Women, My Try-Ons
│   │   ├── VirtualTryOn.jsx   # Modified for face preprocessing
│   │   └── ...
│   └── utils/
│       ├── facePreprocess.js  # NEW — all preprocessing
│       └── urlUtils.js
```

---

## 5. Routes

| Route | Page | Description |
|-------|------|-------------|
| `/` | Home | Hero + Latest + Best Sellers |
| `/collection` | Collection | Men's collection (40 products) |
| `/women` | Women | Women's collection (20 products) |
| `/product/:id` | Product | Product detail + Try It On |
| `/my-tryons` | MyTryOns | Try-on history (protected) |

---

## 6. API Integration

### Webhook Endpoints

| WF | Endpoint | Method | Payload Changes |
|----|----------|--------|----------------|
| WF1 | `/webhook/tryon/upload` | POST | face_photo, body_photo |
| WF2 | `/webhook/tryon/fit` | POST | `skin_tone` from face preprocessing |
| WF3 | `/webhook/tryon/start-image` | POST | `skin_tone` from face preprocessing |
| WF6 | `/webhook/tryon/image/status` | GET | — |
| WF7 | `/webhook/tryon/start-video` | POST | — |
| WF9 | `/webhook/tryon/video/status` | GET | — |

### Payload Additions

Women products include in WF2/WF3:
```json
{
  "product_category": "Tops",
  "category": "women",
  "companion_id": null
}
```

---

## 7. Known Limitations

1. **Skin tone sampling from full image** — Without face crop, skin tone is sampled from center 20×20px of the full image. May be inaccurate for off-center faces or busy backgrounds.

2. **No face cropping** — Full image is preprocessed and uploaded. Face may occupy only a small portion of the 512×512 output.

3. **Body preprocessing is lighter** — No sharpening, no skin tone sampling. Just EXIF + histogram + gamma + resize.

4. **No video pipeline** — Video generation removed from current scope.

---

## 8. Testing Checklist

- [ ] Women page loads at `/women`
- [ ] 20 women products display with images
- [ ] Filter sidebar works (Tops, Bottoms, Dresses)
- [ ] Women nav link works in navbar
- [ ] Face photo upload works (preprocessing runs silently)
- [ ] Body photo upload works (MediaPipe analysis runs)
- [ ] Skin tone detected from face photo
- [ ] EXIF rotation correct for portrait photos
- [ ] Error handling: invalid file type shows toast
- [ ] Error handling: file > 10MB shows toast
- [ ] Men's collection still works at `/collection`
- [ ] Try-on flow works for both men and women products

---

## 9. Commands

```bash
# Start development server
cd frontend && npm run dev

# Build for production
cd frontend && npm run build

# Run linting
cd frontend && npm run lint
```

---

## 10. Version History

| Version | Date | Changes |
|---------|------|---------|
| v0.1 | April 2026 | Women collection (20 products), face preprocessing pipeline, women-aware try-on |

---

*Document version 1.0 · Merfee VTON · April 2026*
