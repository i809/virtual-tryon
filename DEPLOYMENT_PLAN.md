# Merfee Deployment Plan (Domain-Free)

> **Historical.** This describes the legacy deployment. The current design is in [`v2/`](v2/README.md).

## Architecture

```
Browser → Vercel (Frontend) → Railway (Backend API) → NeonDB / MongoDB / R2
                                                ↓
                                           n8n on VPS
```

## URLs (No Domain)

| Service | Provider | URL Format |
|---------|----------|------------|
| Frontend | Vercel | `https://merfee-xxxx.vercel.app` |
| Backend | Railway | `https://xxxx.railway.app` |
| n8n | Your VPS | `http://YOUR_VPS_IP:5678/webhook` |

---

## Services & Cost

| Service | Provider | Purpose | Cost |
|---------|----------|---------|------|
| Frontend | Vercel | React app | Free |
| Backend | Railway | Express API | ~$5-10/mo |
| Database | NeonDB (existing) | PostgreSQL jobs | Free tier |
| Database | MongoDB Atlas (existing) | Users, products | Free tier |
| Media Storage | Cloudflare R2 (existing) | Photos, videos | ~$1/mo |
| Workflows | Your VPS | n8n AI pipeline | Your VPS cost |

---

## Phase 1: Backend → Railway

### Steps:
1. Go to [railway.app](https://railway.app) → Sign up with GitHub
2. Click **New Project** → **Deploy from GitHub repo**
3. Select your backend repo (or upload `backend/` directly)
4. Go to **Settings** → **Environment Variables**
5. Add these variables:

```env
PORT=4000
NODE_ENV=production
JWT_SECRET=generate-a-strong-random-string-here
MONGODB_URI=your_existing_mongodb_atlas_uri
POSTGRES_URI=your_existing_neondb_uri
N8N_BASE_URL=http://YOUR_VPS_IP:5678/webhook
```

6. Click **Deploy** → Wait for build
7. Once deployed, Railway shows your URL like `https://green-water-123.railway.app`
8. **Note this URL** - you'll need it for frontend

### Generate JWT_SECRET:
```bash
openssl rand -base64 32
```

---

## Phase 2: n8n on VPS

### If n8n is already running:
1. Note your VPS IP address (e.g., `103.245.123.45`)
2. n8n webhook URL: `http://103.245.123.45:5678/webhook`
3. Update Railway env var: `N8N_BASE_URL=http://103.245.123.45:5678/webhook`
4. Redeploy Railway to pick up new env var

### For HTTPS on n8n (Recommended):
Use Cloudflare Tunnel (free):
```bash
# On your VPS
cloudflared tunnel --url http://localhost:5678
# This gives you a https://xxxx.trycloudflare.com URL
# Use this URL instead
```

---

## Phase 3: Frontend → Vercel

### Steps:
1. Go to [vercel.com](https://vercel.com) → Sign up with GitHub
2. Click **Add New** → **Project**
3. Import your frontend repo
4. In **Environment Variables**, add:

```env
VITE_BACKEND_URL=https://YOUR_RAILWAY_URL.railway.app
VITE_N8N_URL=http://YOUR_VPS_IP:5678/webhook
```
   *(Replace with actual URLs)*

5. Click **Deploy**

### Update vite.config.js for Production:
Edit `frontend/vite.config.js`:

```javascript
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [react()],
  build: {
    compressHTML: true,
    minify: 'terser'
  }
})
```

Remove the dev proxy section since Vercel handles routing differently.

### Update Frontend .env:
Create `frontend/.env` with:
```env
VITE_BACKEND_URL=https://YOUR_RAILWAY_URL.railway.app
VITE_N8N_URL=http://YOUR_VPS_IP:5678/webhook
```

---

## Phase 4: CORS Configuration

### Backend CORS (Railway):
The backend already has CORS configured. If issues, update `backend/server.js`:

```javascript
app.use(cors({
  origin: ['https://YOUR_VERCEL_URL.vercel.app'],
  credentials: true
}))
```

### R2 CORS:
In Cloudflare Dashboard → R2 → Settings → CORS Policy:

```json
[
  {
    "AllowedOrigins": [
      "https://YOUR_VERCEL_URL.vercel.app"
    ],
    "AllowedMethods": ["GET", "HEAD"],
    "AllowedHeaders": ["*"],
    "MaxAgeSeconds": 3600
  }
]
```

### n8n CORS:
If n8n blocks requests, add to nginx config on VPS:

```nginx
location /webhook/ {
  add_header Access-Control-Allow-Origin *;
  add_header Access-Control-Allow-Methods "GET, POST, OPTIONS";
  add_header Access-Control-Allow-Headers "Content-Type, Authorization, token";
}
```

---

## Deployment Checklist

### Backend (Railway)
- [ ] Create Railway project
- [ ] Add environment variables
- [ ] Deploy backend
- [ ] Test: `curl https://YOUR_RAILWAY_URL.railway.app/`
- [ ] Note Railway URL for frontend

### n8n (VPS)
- [ ] Ensure n8n is running
- [ ] Note VPS IP or Cloudflare tunnel URL
- [ ] Update n8n base URL in n8n settings
- [ ] Test webhook: `curl -X POST http://YOUR_VPS_IP:5678/webhook/tryon/upload`

### Frontend (Vercel)
- [ ] Update vite.config.js (remove dev proxy)
- [ ] Create .env with production URLs
- [ ] Create Vercel project
- [ ] Add environment variables
- [ ] Deploy
- [ ] Test: Open the Vercel URL

---

## Testing the Deployment

### 1. Test Backend:
```bash
curl https://YOUR_RAILWAY_URL.railway.app/
# Should return: API Working
```

### 2. Test User Registration:
```bash
curl -X POST https://YOUR_RAILWAY_URL.railway.app/api/user/register \
  -H "Content-Type: application/json" \
  -d '{"name":"Test","email":"test@test.com","password":"password123"}'
```

### 3. Test n8n Webhook:
```bash
curl -X POST http://YOUR_VPS_IP:5678/webhook/tryon/fit \
  -H "Content-Type: application/json" \
  -d '{"test":"data"}'
```

### 4. Test Frontend:
Open Vercel URL in browser → Try to register/login

---

## Files Modified

| File | Change |
|------|--------|
| `frontend/vite.config.js` | Removed dev proxy, kept production config |
| `frontend/.env` | Set production URLs |

---

## Estimated Monthly Cost

| Service | Cost |
|---------|------|
| Vercel | $0 |
| Railway | ~$5-10 |
| R2 (50GB) | ~$1 |
| VPS | Your existing |
| **Total** | **~$6-11/mo** |

---

## Rollback

- **Railway**: Vercel dashboard → click previous deployment
- **Vercel**: Vercel dashboard → Instant rollback
- **n8n**: Keep old container running, deploy new if needed

---

## Next Steps After Deployment

1. Test user registration & login
2. Test virtual try-on upload flow
3. Test image generation
4. Test video generation
5. Check browser console for errors
6. Verify R2 CORS for video playback

---

## Troubleshooting

### CORS Errors:
- Check backend CORS origin includes Vercel URL
- Check R2 CORS policy
- Check n8n nginx CORS headers

### Video Not Playing:
- R2 CORS not configured → See Phase 4
- Or use Cloudflare Tunnel for HTTPS n8n

### Backend 500 Errors:
- Check environment variables in Railway
- Check MongoDB/NeonDB connection strings
- Check Railway logs

---

## Keep These URLs Handy

After deployment, note these URLs:

```
Frontend (Vercel): ________________
Backend (Railway): ________________
n8n Webhook: ________________
```
