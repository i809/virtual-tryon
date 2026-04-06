# Merfee — Setup & Run Guide

## What This Is

Merfee is a premium fashion showcase with AI Virtual Try-On. Users upload photos, get body measurements via MediaPipe (runs locally in browser), select sizes, and generate AI images/videos of themselves wearing products via n8n workflows connected to fal.ai.

---

## Prerequisites

| Tool | Version | Purpose |
|------|---------|---------|
| Node.js | 18+ | Runtime for frontend and backend |
| npm | 9+ | Package manager |
| n8n | latest | Workflow orchestration (runs locally or cloud) |
| MongoDB Atlas | — | Product data storage |
| PostgreSQL (NeonDB) | — | Jobs, users, rate limits |
| Cloudflare R2 | — | Photo and output storage |
| fal.ai | — | AI image and video generation |

---

## Quick Start (Frontend + Backend Only)

This gets the website running. The try-on modal works up to Screen 3. Full AI generation requires n8n + external services (see "Full Pipeline Setup" below).

### Step 1: Install Dependencies

```bash
cd "/home/armas/Desktop/project-client/website_full_mvp_intigration/merfee fb/forever-full-stack copy"
npm run install-all
```

Or install each package individually:

```bash
cd backend && npm install
cd ../frontend && npm install
cd ../admin && npm install
```

### Step 2: Configure Backend

Edit `backend/.env`:

```env
JWT_SECRET = "greatstack"
ADMIN_EMAIL = "admin@example.com"
ADMIN_PASSWORD = "greatstack123"

MONGODB_URI = "your-mongodb-connection-string"

CLOUDINARY_API_KEY = "your-key"
CLOUDINARY_SECRET_KEY = "your-secret"
CLOUDINARY_NAME = "your-cloud-name"

N8N_BASE_URL=http://localhost:5678/webhook
POSTGRES_URI=postgresql://user:password@host:5432/merfee_tryon
```

**Minimum to start the server:** Just `JWT_SECRET` and `MONGODB_URI`. The n8n and PostgreSQL URLs are only needed when using the try-on feature.

### Step 3: Configure Frontend

Edit `frontend/.env`:

```env
VITE_N8N_URL = "/api/tryon"
```

This tells the frontend to proxy try-on requests through the Express backend.

### Step 4: Set Up PostgreSQL Database

Run the schema file on your PostgreSQL instance:

```bash
psql "your-postgres-connection-string" -f backend/schema.sql
```

Or manually execute the SQL in `backend/schema.sql` via your database client.

This creates 5 tables: `users`, `image_jobs`, `video_jobs`, `precomputed`, `system_config`.

### Step 5: Start All Services

```bash
cd "/home/armas/Desktop/project-client/website_full_mvp_intigration/merfee fb/forever-full-stack copy"
npm run dev
```

This starts all three services concurrently:
- **Backend** on `http://localhost:4000`
- **Frontend** on `http://localhost:5173`
- **Admin** on `http://localhost:5174`

Or start them individually:

```bash
# Backend only
cd backend && npm run server

# Frontend only
cd frontend && npm run dev

# Admin only
cd admin && npm run dev
```

### Step 6: Verify

1. Open `http://localhost:5173` — you should see the Merfee homepage
2. Navigate to `/collection` — all 40 products should display with images
3. Click any product — product detail page should load
4. Click "Try It On" — if not logged in, AuthModal opens. If logged in, VirtualTryOn modal opens

---

## Full Pipeline Setup (With n8n + AI Generation)

To make the full try-on pipeline work (generate actual AI images/videos), you need to set up n8n and external services.

### Step 1: Start n8n Locally

```bash
npx n8n start
```

n8n will start on `http://localhost:5678`.

### Step 2: Configure n8n Credentials

In the n8n UI (`http://localhost:5678`), set up these credentials:

| Credential | Type | Used By |
|------------|------|---------|
| Cloudflare R2 | AWS S3 (S3-compatible) | WF1, WF4, WF8 |
| fal.ai API Key | HTTP Header Auth | WF4, WF8 |
| MongoDB Atlas | MongoDB | WF2, WF4, WF5, WF8 |
| PostgreSQL (NeonDB) | PostgreSQL | WF1, WF3, WF5, WF6, WF7, WF8, WF9 |
| Anthropic (Claude Haiku) | Anthropic | WF5 |

### Step 3: Import Workflows

1. In n8n UI, click "Import from File"
2. Import each JSON file from `workflows/production/`:
   - `wf1-photo-upload.json`
   - `wf2-fit-engine.json`
   - `wf3-start-image.json`
   - `wf4-process-image.json`
   - `wf5-styling-tip.json`
   - `wf6-image-status.json`
   - `wf7-start-video.json`
   - `wf8-process-video.json`
   - `wf9-video-status.json`
3. Activate all 9 workflows

### Step 4: Configure Product Data in MongoDB

Ensure your MongoDB Atlas database has a `products` collection with documents matching this structure:

```json
{
  "shopify_id": 7916115361972,
  "name": "Floral Print Unisex Shirt",
  "product_type": "shirt",
  "front_image": "https://cdn.shopify.com/.../front.jpg",
  "back_image": "https://cdn.shopify.com/.../back.jpg",
  "fabric_type": "textured cotton",
  "aesthetic": "casual",
  "size_chart": {
    "S": { "chest_flat": 55, "shoulder": 49, "garment_length": 68.5 },
    "M": { "chest_flat": 58, "shoulder": 50.5, "garment_length": 70.5 },
    "L": { "chest_flat": 61, "shoulder": 52, "garment_length": 72.5 },
    "XL": { "chest_flat": 65, "shoulder": 54, "garment_length": 75.5 }
  }
}
```

The product data from `collection_merfee/` can be imported directly.

### Step 5: Create Demo User (for Optimisation D)

The demo user account enables instant pre-computed results:

```
Email: demo@merfee.in
Password: (set during registration via the website)
shopify_customer_id: demo-merfee-001
```

Register this user through the website, then manually set `shopify_customer_id` to `demo-merfee-001` in MongoDB:

```js
db.users.updateOne(
  { email: "demo@merfee.in" },
  { $set: { shopify_customer_id: "demo-merfee-001" } }
)
```

### Step 6: Generate Pre-computed Results (Optional)

For instant demo results, run the full pipeline manually for the top 5 bestsellers x 2 body types, then insert the results into the `precomputed` table. See `after_stitch_work.md` for details.

---

## Running Playwright Tests

```bash
cd frontend
npx playwright test
npx playwright show-report
```

Tests require both frontend and backend servers running. Some tests also need n8n running for full pipeline tests.

---

## Project Structure

```
├── backend/
│   ├── server.js                    # Express entry point
│   ├── .env                         # Environment variables
│   ├── schema.sql                   # PostgreSQL schema
│   ├── config/
│   │   ├── mongodb.js               # MongoDB connection
│   │   ├── cloudinary.js            # Cloudinary config
│   │   └── postgres.js              # PostgreSQL pool
│   ├── controllers/
│   │   ├── userController.js        # Auth handlers
│   │   ├── productController.js     # Product CRUD
│   │   └── tryonController.js       # n8n proxy (7 methods)
│   ├── routes/
│   │   ├── userRoute.js             # /api/user/*
│   │   ├── productRoute.js          # /api/product/*
│   │   └── tryonRoute.js            # /api/tryon/*
│   ├── models/
│   │   ├── userModel.js             # User schema
│   │   └── productModel.js          # Product schema
│   └── middleware/
│       ├── auth.js                  # JWT auth
│       ├── tryonAuth.js             # Try-on specific auth
│       └── multer.js                # File upload (memory)
│
├── frontend/
│   ├── .env                         # VITE_N8N_URL=/api/tryon
│   ├── vite.config.js               # Vite config with proxy
│   ├── playwright.config.js         # Playwright test config
│   ├── tests/e2e/                   # E2E test files (8 files)
│   └── src/
│       ├── main.jsx                 # Entry point + providers
│       ├── App.jsx                  # Routes
│       ├── context/
│       │   ├── ShopContext.jsx      # 40 products
│       │   └── AuthContext.jsx      # Auth state
│       ├── pages/
│       │   ├── Home.jsx
│       │   ├── Collection.jsx
│       │   ├── Product.jsx
│       │   └── MyTryOns.jsx         # Try-on history
│       └── components/
│           ├── Navbar.jsx           # Auth UI + navigation
│           ├── AuthModal.jsx        # Login/Register modal
│           ├── ProtectedRoute.jsx   # Route guard
│           ├── ProductItem.jsx      # Product card + Try It On
│           ├── VirtualTryOn.jsx     # 5-screen try-on modal
│           └── ...
│
├── workflows/
│   ├── production/                  # 9 n8n workflow JSON files
│   │   ├── wf1-photo-upload.json
│   │   ├── wf2-fit-engine.json
│   │   ├── wf3-start-image.json
│   │   ├── wf4-process-image.json
│   │   ├── wf5-styling-tip.json
│   │   ├── wf6-image-status.json
│   │   ├── wf7-start-video.json
│   │   ├── wf8-process-video.json
│   │   └── wf9-video-status.json
│   └── test/                        # Test/mock workflows
│
├── collection_merfee/               # Raw product JSON + images
├── after_stitch_work.md             # Future tasks and setup notes
└── n8n_website_merge.md             # Original integration plan
```

---

## API Endpoints

### User/Auth
| Method | Path | Auth | Description |
|--------|------|------|-------------|
| POST | `/api/user/register` | No | Register new user |
| POST | `/api/user/login` | No | Login, returns token + user |
| GET | `/api/user/profile` | Yes | Get current user profile |
| POST | `/api/user/admin` | No | Admin login |

### Products
| Method | Path | Auth | Description |
|--------|------|------|-------------|
| POST | `/api/product/add` | Admin | Add product |
| DELETE | `/api/product/remove/:id` | Admin | Remove product |
| GET | `/api/product/single/:id` | No | Get single product |
| GET | `/api/product/list` | No | List all products |

### Try-On (all require auth)
| Method | Path | Description |
|--------|------|-------------|
| POST | `/api/tryon/upload` | Upload photos (multipart) |
| POST | `/api/tryon/fit` | Calculate fit |
| POST | `/api/tryon/start-image` | Start image generation |
| GET | `/api/tryon/image/status?job_id=` | Poll image status |
| POST | `/api/tryon/start-video` | Start video generation |
| GET | `/api/tryon/video/status?job_id=` | Poll video status |
| GET | `/api/tryon/history` | Get user's try-on history |

All try-on requests must include the JWT token in the `token` header.

---

## Troubleshooting

### Frontend won't start
- Run `npm install` in the frontend directory
- Check that `frontend/.env` exists with `VITE_N8N_URL=/api/tryon`

### Backend won't start
- Check `backend/.env` has valid `MONGODB_URI`
- Check port 4000 is not in use

### Try-on modal shows "Failed to start generation"
- n8n is not running or not accessible at `N8N_BASE_URL`
- Check `backend/.env` has correct `N8N_BASE_URL`
- Check n8n workflows are activated

### 401 errors on try-on
- Token expired or invalid
- Log out and log back in
- Check `JWT_SECRET` matches between frontend and backend

### PostgreSQL connection errors
- Check `POSTGRES_URI` in `backend/.env`
- Run `backend/schema.sql` to create tables
- Check PostgreSQL instance is running and accessible

### Images not loading on product pages
- Run the image copy command:
  ```bash
  cp -r collection_merfee/trousers frontend/public/images/
  cp -r collection_merfee/shirt frontend/public/images/
  cp -r collection_merfee/tshirts frontend/public/images/
  cp -r collection_merfee/overshirt frontend/public/images/
  ```

---

## Production Deployment

### Backend
- Deploy to Railway, Render, or VPS
- Set environment variables: `JWT_SECRET`, `MONGODB_URI`, `N8N_BASE_URL`, `POSTGRES_URI`
- Ensure CORS allows your frontend domain

### Frontend
- Run `npm run build` in frontend directory
- Deploy `dist/` to Vercel, Netlify, or static hosting
- Set `VITE_N8N_URL` to your backend URL (e.g., `https://api.merfee.in/api/tryon`)

### n8n
- Deploy n8n to cloud or keep on VPS
- Update `N8N_BASE_URL` in backend `.env` to production URL
- Ensure n8n CORS allows your backend domain
