# Merfee AI Virtual Try-On — Pipeline Architecture

> **Historical.** This describes the legacy n8n + fal.ai/Kling pipeline. The current design is in [`v2/`](v2/README.md).

## Execution Order, Request Flow, and Speed Optimisation

---

## 1. System Overview

```
User Device (Browser)
│
├── MediaPipe (runs locally, free, zero latency)
├── Frontend JS (React or standalone HTML)
│
▼
Cloudflare Worker (CORS proxy — optional for production)
│
▼
n8n (localhost:5678) — all orchestration
│
├── MongoDB Atlas — product data (read only during generation)
├── NeonDB PostgreSQL — jobs, users, rate limits
├── Cloudflare R2 — photo and output storage
└── fal.ai — Kling image and video generation
```

---

## 2. Complete Pipeline — All 9 Workflows

| WF | Trigger | Type | Called By | Returns |
|---|---|---|---|---|
| WF1 | POST /tryon/upload | Sync | Frontend | session_id, face_url, body_url |
| WF2 | POST /tryon/fit | Sync | Frontend | fit_result, prompt_variables |
| WF3 | POST /tryon/start-image | Sync | Frontend | job_id (immediately) |
| WF4 | POST /tryon/process-image | Async (background) | WF3 fire-and-forget | nothing — updates DB |
| WF5 | POST /tryon/styling-tip | Async (background) | WF4 fire-and-forget | nothing — updates DB |
| WF6 | GET /tryon/image/status | Sync poll | Frontend (every 3s) | status, image_url, fit_result, styling_tip |
| WF7 | POST /tryon/start-video | Sync | Frontend | video_job_id (immediately) |
| WF8 | POST /tryon/process-video | Async (background) | WF7 fire-and-forget | nothing — updates DB |
| WF9 | GET /tryon/video/status | Sync poll | Frontend (every 5s) | status, video_url |

---

## 3. Execution Order — Step by Step

### Phase 1 — Setup (Screen 1 + Screen 2)

```
BROWSER                          n8n                         External
───────────────────────────────────────────────────────────────────────

[User uploads photos]
  │
  ├── MediaPipe runs in browser on body photo
  │   → classifies body_type (slim/regular/athletic/broad)
  │   → samples skin_tone from face photo
  │   → pre-fills Screen 2 form
  │   (zero API cost, ~200ms on device)
  │
  ├── POST /tryon/upload ────────────────► WF1
  │   multipart/form-data                   │
  │   face_photo (binary)                   ├── S3 upload face → R2
  │   body_photo (binary)                   ├── S3 upload body → R2
  │   shopify_customer_id                   ├── PostgreSQL UPSERT users
  │   force_new                             └── return {session_id, face_url, body_url}
  │◄── { session_id, face_url, body_url } ──
  │
  │   [Screen 2 shows pre-filled body form]
  │   [User confirms or edits measurements]
  │
  ├── POST /tryon/fit ──────────────────► WF2
  │   confirmed_height                      │
  │   body_type, gender, skin_tone          ├── MongoDB Find main product
  │   product_id, companion_id             ├── MongoDB Find companion (parallel)
  │   selected_size                         ├── calculateTopFit / calculateBottomFit
  │                                         ├── shoulder_label, trouser_length_label
  │                                         ├── build combined prompt_variables
  │                                         └── return full fit_result
  │◄── { fit_result, prompt_variables } ────
  │
  │   [Screen 3 shows companion selection and fit badge]
```

### Phase 2 — Image Generation (Screen 3 → Screen 4)

```
BROWSER                          n8n WF3                     n8n WF4 (background)
─────────────────────────────────────────────────────────────────────────────────

[User clicks Generate Look]
  │
  ├── POST /tryon/start-image ──────────► WF3
  │   session_id                           │
  │   fit_result (full WF2 output)         ├── PostgreSQL rate limit check
  │   product_id, companion_id             ├── IF blocked → return error immediately
  │   face_url, body_url                   ├── PostgreSQL INSERT image_jobs (pending)
  │                                        ├── HTTP fire WF4 (1s timeout, no wait)──► WF4
  │◄── { job_id } under 500ms ─────────── └── Respond { job_id }
  │
  │   ┌── START POLLING WF6 every 3s ──────────────────────────────────────────────┐
  │   │                                                          WF4 running:       │
  │   ├── GET /status?job_id ──────────►   WF6                  ├── update pending  │
  │   │◄── { status: "pending" } ──────────                     ├── build prompt    │
  │   │                                                          ├── assemble URLs   │
  │   ├── GET /status?job_id ──────────►   WF6                  ├── call fal.ai     │
  │   │◄── { status: "pending" } ──────────                     │   (~15-25s)       │
  │   │                                                          ├── upload to R2    │
  │   │   [~20 seconds pass]                                     ├── UPDATE image_   │
  │   │                                                          │   jobs: ready     │
  │   ├── GET /status?job_id ──────────►   WF6                  └── fire WF5 async  │
  │   │◄── { status: "image_ready",  ──────                                         │
  │   │     image_url, fit_result }                                                  │
  │   └────────────────────────────────────────────────────────────────────────────┘
  │
  │   [Screen 4 shows image + fit card]
  │   [Styling tip shows skeleton loader — WF5 still running]
  │   [Generate Video button becomes active]
```

### Phase 3 — Video Generation (Screen 4, independent of image)

```
BROWSER                          n8n WF7                     n8n WF8 (background)
─────────────────────────────────────────────────────────────────────────────────

[User clicks Generate Video]
  │
  ├── POST /tryon/start-video ─────────► WF7
  │   shopify_customer_id                  │
  │   image_job_id                         ├── PostgreSQL rate limit check (videos)
  │   product_id, fit_result              ├── PostgreSQL SELECT image_jobs (verify ready)
  │                                        ├── PostgreSQL INSERT video_jobs (pending)
  │                                        ├── HTTP fire WF8 (1s timeout, no wait) ──► WF8
  │◄── { video_job_id } under 500ms ───── └── Respond { video_job_id }
  │
  │   ┌── START POLLING WF9 every 5s ──────────────────────────────────────────────┐
  │   │                                                          WF8 running:       │
  │   ├── GET /video/status?job_id ─────►  WF9                  ├── build prompt    │
  │   │◄── { status: "pending" } ──────────                     ├── call fal.ai I2V │
  │   │                                                          │   (~40-90s)       │
  │   │   [~60 seconds pass]                                     ├── upload to R2    │
  │   │                                                          └── UPDATE video_   │
  │   ├── GET /video/status?job_id ─────►  WF9                      jobs: ready     │
  │   │◄── { status: "video_ready",  ──────                                         │
  │   │     video_url }                                                              │
  │   └────────────────────────────────────────────────────────────────────────────┘
  │
  │   [Screen 4 video player appears below image]
  │   [Styling tip now showing (WF5 completed by now)]
  │   [Screen 5 checkout CTA appears]
```

---

## 4. What Runs in Parallel Right Now

```
Timeline (seconds from user clicking Generate Look)

0s      ──► WF3 receives request, inserts DB row, fires WF4
<0.5s   ◄── job_id returned to frontend
0.5s    ──► frontend starts polling WF6 every 3s
0.5s    ──► WF4 starts: builds prompt, assembles images
~2s     ──► WF4 submits to fal.ai Kling Image O1

         ╔═════════════════════════════════════╗
         ║  fal.ai generating image (~15-25s)  ║
         ╚═════════════════════════════════════╝

~22s    ──► WF4 receives image from fal.ai
~23s    ──► WF4 uploads image to R2
~24s    ──► WF4 updates DB: image_ready
~24s    ──► WF4 fires WF5 (styling tip) — async, no wait
~24s    ◄── frontend poll detects image_ready, shows image

         ┌────────────────────────────────────┐
         │ WF5 (styling tip) running async    │ ← user sees image, video button enabled
         │ ~5-8 seconds for Claude Haiku      │
         └────────────────────────────────────┘

[User clicks Generate Video — can happen immediately after image appears]

~24s    ──► WF7 receives request, fires WF8
~24s    ◄── video_job_id returned
~24s    ──► frontend starts polling WF9 every 5s

         ╔═══════════════════════════════════════════╗
         ║  fal.ai generating video (~40-90s)        ║
         ║  WF5 styling tip arriving (~5s after img) ║  ← both running at same time
         ╚═══════════════════════════════════════════╝

~30s    ◄── styling tip appears on screen (WF5 done)
~85s    ◄── video appears on screen (WF8 done)
```

**Total time from Generate Look click to video ready: ~85 seconds**
Image appears at ~24s, video at ~85s. Both pipelines fully independent.

---

## 5. Speed Optimisations — Get Under 60 Seconds Total

### Optimisation A — Auto-start video immediately after image (saves 5-15s)

Instead of waiting for the user to click Generate Video, start WF7 automatically
the moment WF4 updates image_ready. WF4 fires both WF5 (styling tip) AND WF7
(start video) at the same time.

```
WF4 completion:
  ├── fire WF5 async (styling tip)
  └── fire WF7 directly (start video — no user click needed)
       └── WF7 fires WF8 async
```

Frontend change: remove the Generate Video button entirely from Screen 4.
Video generation starts automatically. Show a progress indicator.
The image section and video section both show progress simultaneously.

This saves the human reaction time (5-30 seconds) and any video button click delay.

### Optimisation B — Skip R2 upload in WF4, use fal.ai URL directly (saves 2-4s)

fal.ai image URLs are stable for 24 hours. Store the fal.ai URL directly as
image_url in image_jobs. Pass it to WF8 for video generation.
Run R2 backup asynchronously in a separate small workflow that does not block
image_ready status update.

```
WF4 (current):                     WF4 (optimised):
fal.ai → download → R2 upload      fal.ai → store fal URL → image_ready
→ update DB → image_ready           → fire R2 backup async (does not block)
```

Saves the download + upload step from the critical path entirely.

### Optimisation C — Run WF2 MongoDB fetches already confirmed parallel

Both MongoDB Find nodes in WF2 connect directly to the Webhook node output.
n8n fires both simultaneously. Confirm in your WF2 canvas:
- Find documents1 (main) connects FROM Webhook
- Find documents (companion) connects FROM Webhook
- Both feed INTO the Code node

If either connects in sequence (one after the other), fix the connections.
Both must branch from the same Webhook node output.

### Optimisation D — Pre-generate for demo (zero wait for top 5 products)

Run the full pipeline manually for each bestseller before the client demo.
Store the resulting image_url and video_url in MongoDB as precomputed fields.

In WF3, before inserting a new job, check:
```
MongoDB: find product where id=product_id AND precomputed.{body_type}_{gender} exists
```

If precomputed result exists for this body type + gender combination,
skip generation entirely and return the cached URLs immediately.
The frontend receives image_ready and video_ready in under 1 second.

Top 5 to precompute × 2 body types (regular male 175cm, slim female 160cm):
- Floral Print Unisex Shirt
- Off-White Textured Unisex Shirt
- Beige Textured Unisex Shirt
- Blackish Brown Relaxed Unisex Trousers
- Grey Mint Unisex T-Shirt

Total: 10 image + 10 video = 20 generations
One-time cost: 10 × ₹2.35 + 10 × ₹23.5 = ₹258.5

### Optimisation E — fal.ai webhook instead of sync call (most impactful)

Instead of the n8n Code node sitting and waiting 20-25 seconds for fal.ai,
use fal.ai's built-in webhook callback. Submit the job and immediately free
the n8n execution thread. fal.ai calls back when done.

Requires: your n8n to be accessible from the internet (ngrok for local dev).

```
WF4 with sync (current):           WF4 with webhook (optimised):

Webhook trigger                     Webhook trigger
→ respond 200                       → respond 200
→ build prompt                      → build prompt
→ call fal.ai (wait 20s)            → submit to fal.ai + pass webhookUrl
→ receive image                     → exit (n8n thread free immediately)
→ upload R2
→ update DB                         [fal.ai processes, ~20s later]

                                    WF4b: POST /tryon/fal-callback
                                    → receive { request_id, images }
                                    → upload to R2
                                    → update DB: image_ready
```

---

## 6. Request Format for Each Workflow

### WF1 — Photo Upload
```
Method: POST
Path:   /webhook/tryon/upload
Format: multipart/form-data (NOT JSON)

Fields:
  shopify_customer_id  string   required
  face_photo           file     required (.jpg .png .webp, max 10MB)
  body_photo           file     required (.jpg .png .webp, max 10MB)
  force_new            string   "true" or "false" (default "false")

Response:
{
  session_id:          string,
  face_url:            string,   // R2 CDN URL
  body_url:            string,   // R2 CDN URL
  is_existing_photos:  boolean,
  customer_id:         string
}
```

### WF2 — Fit Engine
```
Method: POST
Path:   /webhook/tryon/fit
Format: application/json

Body:
{
  shopify_customer_id:      string,   required
  session_id:               string,   required
  confirmed_height:         number,   required (cm)
  body_type:                string,   required (slim/regular/athletic/broad)
  gender:                   string,   required (male/female)
  skin_tone:                string,   required (fair/medium/olive/brown/dark)
  product_id:               number,   required (MongoDB id field)
  companion_id:             number,   optional (null if no companion)
  selected_size:            string,   optional (S/M/L/XL — null for auto)
  selected_companion_size:  string,   optional
  chest:                    number,   optional (manual override in cm)
  waist:                    number,   optional
  hip:                      number,   optional
}

Response:
{
  session_id:          string,
  shopify_customer_id: string,
  generate_eligible:   boolean,
  block_reason:        string | null,
  body_measurements:   { chest, waist, hip, shoulder, inseam },
  skin_tone:           string,
  prompt_variables:    { ...all flat prompt fields... },
  main:                { ...main product fit result... },
  companion:           { ...companion fit result... } | null,
  combination_count:   number
}
```

### WF3 — Start Image Job
```
Method: POST
Path:   /webhook/tryon/start-image
Format: application/json

Body:
{
  shopify_customer_id: string,   required
  session_id:          string,   required
  product_id:          number,   required
  companion_id:        number,   optional
  face_url:            string,   required (from WF1)
  body_url:            string,   required (from WF1)
  fit_result:          object,   required (entire WF2 response)
}

Response (under 500ms):
{
  job_id:  string,   // UUID
  status:  "pending"
}
```

### WF6 — Image Job Status (poll)
```
Method: GET
Path:   /webhook/tryon/image/status
Params: ?job_id={uuid}

Response:
{
  job_id:             string,
  status:             "pending" | "processing" | "image_ready" | "failed",
  image_url:          string | null,
  fit_result:         object | null,
  styling_tip:        string | null,   // arrives ~5s after image_ready
  generate_eligible:  boolean,
  block_reason:       string | null
}
```

### WF7 — Start Video Job
```
Method: POST
Path:   /webhook/tryon/start-video
Format: application/json

Body:
{
  shopify_customer_id: string,   required
  image_job_id:        string,   required (UUID from WF3)
  product_id:          number,   required
  fit_result:          object,   required (entire WF2 response)
}

Response (under 500ms):
{
  job_id:  string,   // UUID (this is video_job_id)
  status:  "pending"
}
```

### WF9 — Video Job Status (poll)
```
Method: GET
Path:   /webhook/tryon/video/status
Params: ?job_id={uuid}

Response:
{
  job_id:    string,
  status:    "pending" | "processing" | "video_ready" | "failed",
  video_url: string | null
}
```

---

## 7. Frontend Implementation Guide

### State object (single source of truth)
```javascript
const [state, setState] = useState({
  // Phase 1
  screen:            1,        // 1-5
  sessionId:         null,
  faceUrl:           null,
  bodyUrl:           null,
  isExistingPhotos:  false,

  // Phase 1 — body
  bodyData:          null,     // MediaPipe output
  fitResult:         null,     // WF2 output

  // Phase 2 — image
  imageJobId:        null,
  imageUrl:          null,
  imageStatus:       null,     // pending/processing/image_ready/failed
  stylingTip:        null,

  // Phase 3 — video
  videoJobId:        null,
  videoUrl:          null,
  videoStatus:       null,     // pending/processing/video_ready/failed

  // Selection
  selectedCompanions: [],
  selectedSize:       null
});
```

### Two independent polling loops
```javascript
const N8N = 'http://localhost:5678/webhook';

// IMAGE POLL — starts after WF3 returns imageJobId
useEffect(() => {
  if (!state.imageJobId || state.imageUrl) return;

  const poll = setInterval(async () => {
    const res  = await fetch(`${N8N}/tryon/image/status?job_id=${state.imageJobId}`);
    const data = await res.json();

    setState(s => ({ ...s, imageStatus: data.status }));

    if (data.status === 'image_ready') {
      setState(s => ({
        ...s,
        imageUrl:   data.image_url,
        stylingTip: data.styling_tip,
        screen:     4
      }));
      clearInterval(poll);
    }
    if (data.status === 'failed') {
      setState(s => ({ ...s, imageStatus: 'failed' }));
      clearInterval(poll);
    }
  }, 3000);

  return () => clearInterval(poll);
}, [state.imageJobId]);


// VIDEO POLL — starts after WF7 returns videoJobId
// COMPLETELY INDEPENDENT — does not wait for image poll to finish
useEffect(() => {
  if (!state.videoJobId || state.videoUrl) return;

  const poll = setInterval(async () => {
    const res  = await fetch(`${N8N}/tryon/video/status?job_id=${state.videoJobId}`);
    const data = await res.json();

    setState(s => ({ ...s, videoStatus: data.status }));

    if (data.status === 'video_ready') {
      setState(s => ({ ...s, videoUrl: data.video_url }));
      clearInterval(poll);
    }
    if (data.status === 'failed') {
      setState(s => ({ ...s, videoStatus: 'failed' }));
      clearInterval(poll);
    }
  }, 5000);

  return () => clearInterval(poll);
}, [state.videoJobId]);
```

### Styling tip delayed arrival
```javascript
// Styling tip arrives ~5s AFTER image_ready
// Poll returns null tip at first, then the tip on subsequent polls
// Handle this with a separate useEffect that keeps checking

useEffect(() => {
  if (!state.imageJobId || state.stylingTip) return;
  if (state.imageStatus !== 'image_ready') return;

  const tipPoll = setInterval(async () => {
    const res  = await fetch(`${N8N}/tryon/image/status?job_id=${state.imageJobId}`);
    const data = await res.json();
    if (data.styling_tip) {
      setState(s => ({ ...s, stylingTip: data.styling_tip }));
      clearInterval(tipPoll);
    }
  }, 3000);

  return () => clearInterval(tipPoll);
}, [state.imageJobId, state.imageStatus, state.stylingTip]);
```

### Auto-start video (Optimisation A)
```javascript
// When image becomes ready, automatically start video generation
// No user click needed — saves 5-30 seconds
useEffect(() => {
  if (state.imageStatus !== 'image_ready') return;
  if (state.videoJobId) return;  // already started
  if (!state.fitResult?.generate_eligible) return;

  async function startVideo() {
    const res = await fetch(`${N8N}/tryon/start-video`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        shopify_customer_id: CUSTOMER_ID,
        image_job_id:        state.imageJobId,
        product_id:          selectedProduct.id,
        fit_result:          state.fitResult
      })
    });
    const data = await res.json();
    setState(s => ({ ...s, videoJobId: data.job_id }));
  }

  startVideo();
}, [state.imageStatus]);
```

---

## 8. Progress Messages for Each Screen

### Screen 4 — Image section progress
```
0-5s from WF3 call:
  "Preparing your photos..."

5-15s:
  "Placing the garment on you..."

15-25s:
  "Adding finishing touches..."

25s+:
  "Almost there..."

image_ready:
  → show image immediately
```

### Screen 4 — Video section progress
```
(starts automatically or on button click)

0-15s:
  "Starting your video..."

15-45s:
  "Generating your video (about 40 seconds)..."

45-90s:
  "Finalising your video..."

video_ready:
  → show video player (autoplay, loop, muted)
```

---

## 9. Timing Summary

| Stage | What happens | Time |
|---|---|---|
| MediaPipe (client) | Body estimation | ~200ms |
| WF1 (upload) | Photos to R2 + DB | ~1-2s |
| WF2 (fit) | MongoDB reads + calculation | ~200ms |
| WF3 (start image) | Rate limit + DB insert + fire WF4 | ~300ms |
| WF4 (fal.ai image) | Kling Image O1 generation | ~15-25s |
| WF6 first positive poll | DB read | <50ms |
| WF7 (start video) | Rate limit + DB insert + fire WF8 | ~300ms |
| WF5 (styling tip) | Claude Haiku | ~3-5s after image |
| WF8 (fal.ai video) | Kling v1.6 I2V generation | ~40-90s |
| **Image visible to user** | | **~20-25s from Generate click** |
| **Video visible to user** | | **~60-90s from Generate click** |
| **With Optimisation A+B** | Auto-start video + skip download | **~55-75s total** |
| **With precomputed results** | Cached URLs served instantly | **<1s total** |

---

## 10. Error Handling Reference

| Error | Cause | User sees |
|---|---|---|
| WF1 returns error | Photos too large or invalid format | "Please use a clearer photo under 10MB" |
| WF3 returns allowed:false | Rate limit hit | "You've used all 6 images. Resets in X days." |
| WF3 returns allowed:false | generate_eligible=false | "This size is too tight. Try size M instead." |
| WF6 returns failed | fal.ai generation error | "Generation failed. Try again." |
| WF7 returns error | Image not ready yet | "Please wait for image to finish first." |
| WF9 returns failed | fal.ai video error | "Video generation failed. Your image is still available." |
