# After Stitch Work — Future Tasks

## n8n Workflows (Phase 7 - COMPLETE)

All 9 n8n workflow JSON files have been created in `workflows/production/`. They need to be imported into the n8n UI and configured with credentials (R2, fal.ai, MongoDB, PostgreSQL).

### Workflow files created:
- `wf1-photo-upload.json` — Receives multipart, uploads to R2, upserts user
- `wf2-fit-engine.json` — Reads MongoDB products, calculates fit, returns prompt_variables
- `wf3-start-image.json` — Rate limit check, precomputed check (demo only), inserts job, fires WF4
- `wf4-process-image.json` — Builds prompt, submits to fal.ai, polls, uploads to R2, fires WF5
- `wf5-styling-tip.json` — Calls Claude Haiku, updates DB with styling tip
- `wf6-image-status.json` — Returns image job status from PostgreSQL
- `wf7-start-video.json` — Rate limit, verify image ready, inserts job, fires WF8
- `wf8-process-video.json` — Builds video prompt, submits to fal.ai I2V, polls, uploads to R2
- `wf9-video-status.json` — Returns video job status from PostgreSQL

### Setup required in n8n UI:
1. Import each JSON file as a new workflow
2. Configure credentials:
   - Cloudflare R2 (S3-compatible) — for WF1, WF4, WF8
   - fal.ai API key — for WF4, WF8
   - MongoDB Atlas — for WF2, WF4, WF5, WF8
   - PostgreSQL (NeonDB) — for WF1, WF3, WF5, WF6, WF7, WF8, WF9
   - Anthropic (Claude Haiku) — for WF5
3. Activate all 9 workflows
4. Verify webhook paths are correct (production, not test)

### WF1 — Photo Upload (`POST /webhook/tryon/upload`)
- Receive multipart/form-data (face_photo, body_photo, shopify_customer_id, force_new)
- Upload face_photo to Cloudflare R2 → key: `faces/{session_id}_{customer_id}.jpg`
- Upload body_photo to Cloudflare R2 → key: `bodies/{session_id}_{customer_id}.jpg`
- UPSERT into PostgreSQL `users` table
- Return: `{ session_id, face_url, body_url, is_existing_photos, customer_id }`

### WF2 — Fit Engine (`POST /webhook/tryon/fit`)
- Read main product from MongoDB Atlas by `shopify_id`
- Read companion product from MongoDB Atlas (parallel branch, skip if null)
- Calculate body measurements from height/gender/body_type
- Run calculateTopFit (shirts/t-shirts/overshirts) or calculateBottomFit (trousers)
- Build prompt_variables object
- Return full fit_result per pipeline spec Section 6

### WF3 — Start Image Job (`POST /webhook/tryon/start-image`)
- Check rate limit in PostgreSQL (`images_used >= 6`)
- Check precomputed results (Optimisation D) — ONLY serve if `shopify_customer_id = 'demo-merfee-001'`
- INSERT into `image_jobs` (status: pending)
- Fire WF4 async (HTTP POST to `/tryon/process-image`, 1s timeout, continue on fail)
- Return `{ job_id, status: "pending" }` within 500ms

### WF4 — Process Image (background, `POST /webhook/tryon/process-image`)
- UPDATE image_jobs → processing
- Read product from MongoDB (front_image, back_image, fabric_type, aesthetic)
- Build image prompt from fit_result.prompt_variables
- Submit to fal.ai Kling Image O1 API
- Poll fal.ai every 5s, max 20 retries
- Upload result to R2 → `tryon-images/{job_id}.jpg`
- UPDATE image_jobs → image_ready
- Fire WF5 async (styling tip)

### WF5 — Styling Tip (background, `POST /webhook/tryon/styling-tip`)
- Read product from MongoDB
- Call Anthropic Claude Haiku for 2-sentence styling tip
- UPDATE image_jobs → set styling_tip

### WF6 — Image Status (`GET /webhook/tryon/image/status?job_id=...`)
- SELECT from image_jobs WHERE job_id = $1
- Return: `{ job_id, status, image_url, fit_result, styling_tip, generate_eligible, block_reason }`

### WF7 — Start Video Job (`POST /webhook/tryon/start-video`)
- Check video rate limit (`videos_used >= 2`)
- Verify image job is `image_ready`
- INSERT into `video_jobs` (status: pending)
- Fire WF8 async (HTTP POST to `/tryon/process-video`, 1s timeout, continue on fail)
- Return `{ job_id, status: "pending" }`

### WF8 — Process Video (background, `POST /webhook/tryon/process-video`)
- UPDATE video_jobs → processing
- Read image_jobs for image_url, face_url, body_url, fit_result
- Read product from MongoDB
- Build video prompt with motion descriptor based on fit_label
- Submit to fal.ai Kling O3 Standard I2V API
- Poll fal.ai every 8s, max 20 retries
- Upload to R2 → `tryon-videos/{job_id}.mp4`
- UPDATE video_jobs → video_ready
- Increment `videos_used` in users table

### WF9 — Video Status (`GET /webhook/tryon/video/status?job_id=...`)
- SELECT from video_jobs WHERE job_id = $1
- Return: `{ job_id, status, video_url }`

---

## External Services Configuration

### Cloudflare R2
- Create R2 bucket for try-on storage
- Configure public access for `tryon-images/` and `tryon-videos/` directories
- Set up R2 API token with read/write permissions
- Add R2 credentials to n8n S3 node configuration

### fal.ai
- Create fal.ai account and get API key
- Configure fal.ai credentials in n8n HTTP Request nodes
- Verify Kling Image O1 and Kling O3 I2V model access

### NeonDB PostgreSQL
- Create NeonDB project
- Run `backend/schema.sql` to create all tables
- Add PostgreSQL connection string to `backend/.env` (`POSTGRES_URI`)
- Configure PostgreSQL credentials in n8n PostgreSQL nodes

### MongoDB Atlas
- Ensure product data is accessible in MongoDB Atlas
- Verify n8n can connect and read products by `shopify_id`
- Product documents need: `shopify_id`, `front_image`, `back_image`, `fabric_type`, `aesthetic`, `size_chart`

---

## Optimisation D — Pre-computed Results

After setting up all external services:

1. Run the full pipeline manually for these 5 bestsellers × 2 body types:
   - 7916115361972 — Floral Print Unisex Shirt
   - 7916115427508 — Off-White Textured Unisex Shirt
   - 7916115263669 — Beige Textured Unisex Shirt
   - 7916116246708 — Blackish Brown Relaxed Unisex Trousers
   - 7916115656884 — Grey Mint Unisex Half Sleeve T-Shirt

2. Body type combinations:
   - regular, male, 175cm
   - slim, female, 160cm

3. Insert results into `precomputed` table with image_url, video_url, fit_result, product_name

4. Create matching MongoDB user account:
   - Email: `demo@merfee.in`
   - Password: set during build
   - `shopify_customer_id`: `demo-merfee-001`

---

## Playwright E2E Tests (Phase 9 - COMPLETE)

All 8 test files created in `frontend/tests/e2e/`:
- `auth.spec.js` — Login, register, logout, session persistence, protected routes
- `tryon-flow.spec.js` — Full pipeline: upload → measurements → confirm → generate → image → checkout
- `tryon-validation.spec.js` — Invalid files, missing photos, missing height, clear photo
- `tryon-responsive.spec.js` — Mobile (375px), tablet (768px), desktop (1280px), companion grid
- `tryon-error-handling.spec.js` — n8n down (502), 401 handling
- `tryon-companion.spec.js` — Add companion, select product, remove companion
- `tryon-edge-cases.spec.js` — Double-click, close during generation, reopen, session isolation, navigate away
- `tryon-history.spec.js` — My Try-Ons empty state, navigation, loading

To run: `cd frontend && npx playwright test`
Note: Tests require both frontend and backend servers running. Some tests need n8n running for full pipeline tests.

---

## Production Deployment

### n8n Cloud Migration
- Change `N8N_BASE_URL` in `backend/.env` from `http://localhost:5678/webhook` to `https://n8n.merfee.in/webhook`
- Ensure n8n instance has CORS configured for the frontend domain
- Set up n8n environment variables (R2 credentials, fal.ai key, MongoDB URI, PostgreSQL URI)

### Frontend Build
- Run `npm run build` in frontend directory
- Deploy `dist/` to hosting (Vercel, Netlify, or custom server)
- Ensure environment variables are set in hosting platform

### Backend Deployment
- Deploy Express backend to hosting (Railway, Render, or custom VPS)
- Set all environment variables: `JWT_SECRET`, `MONGODB_URI`, `N8N_BASE_URL`, `POSTGRES_URI`
- Ensure CORS allows frontend domain

---

## Future Optimisations (Not in MVP)

### Optimisation A — Auto-start video
- Remove "Generate Video" button from Screen 4
- Start WF7 automatically when image_ready is detected
- Show progress indicator for both image and video simultaneously

### Optimisation E — fal.ai webhook callbacks
- Set up ngrok or public URL for local n8n
- Create WF4b callback endpoint (`POST /tryon/fal-callback`)
- Submit fal.ai jobs with webhook URL instead of polling
- Frees n8n execution thread immediately

### Additional Features
- Rate limit display in UI (remaining images/videos)
- Email try-on results to user
- Social sharing of try-on results
- AR preview mode (WebXR)
- 3D body model generation
- Multi-angle photo support (side/back)
