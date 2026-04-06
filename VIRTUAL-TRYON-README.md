# 🎨 AI Virtual Try-On Feature - Frontend Implementation

## Overview

This document describes the AI-powered Virtual Try-On feature integrated into the Forever e-commerce frontend. This feature allows customers to upload their photos, get AI-powered body analysis, receive personalized size recommendations, and see themselves virtually wearing products before purchasing.

---

## 🚀 What Was Added

### New Files Created

1. **`frontend/src/components/VirtualTryOn.jsx`**
   - Main React component implementing the 5-screen modal flow
   - Photo upload with validation and compression
   - MediaPipe body analysis integration (placeholder ready)
   - Real-time fit calculation engine
   - Image/video generation with polling
   - Cart integration

2. **`frontend/.env.example`**
   - Environment variable template
   - Documents required configuration

3. **`VIRTUAL-TRYON-README.md`** (this file)
   - Feature documentation

### Modified Files

1. **`frontend/src/pages/Product.jsx`**
   - Added "Try It On (AI)" button below "Add to Cart"
   - Integrated VirtualTryOn modal component
   - State management for modal visibility

---

## 🎯 Features Implemented

### Screen 1: Photo Upload
- Drag-and-drop or click-to-upload interface
- Face photo and full body photo required
- File validation (JPEG/PNG, max 10MB)
- Automatic image compression (1920px max width, 85% quality)
- Real-time preview thumbnails
- Body analysis simulation (MediaPipe integration ready)

### Screen 2: Measurements & Fit Preview
- Height input (140-220cm range)
- Gender selection (Male/Female)
- Body type selection (Slim/Regular/Athletic/Broad)
- Live fit calculation as you type
- Visual fit preview with:
  - Recommended size badge
  - Fit label (Too Tight/Tight/Ideal/Loose/Oversized)
  - Comfort score bar (0-100%)
  - Generation eligibility indicator

### Screen 3: Companion Products (Future)
- Currently skipped - ready for implementation
- Will show styled-with products
- Combination selection logic prepared

### Screen 4: Image/Video Generation
- Progress bar with status updates
- Image generation with polling (3s intervals, max 3 minutes)
- Optional video generation (5s intervals, max 10 minutes)
- Split-view image display
- Styling tips display
- Video player with autoplay/loop

### Screen 5: Checkout
- Order summary table
- Total price calculation
- "Add to Cart" with recommended size
- "Try Another Size" option to restart flow

---

## ⚙️ Configuration

### 1. Environment Variables

Create `frontend/.env` based on `.env.example`:

```env
# Required
VITE_BACKEND_URL=http://localhost:4000
VITE_N8N_URL=https://n8n.merfee.in/webhook

# Optional (has defaults)
VITE_MEDIAPIPE_POSE_URL=https://cdn.jsdelivr.net/npm/@mediapipe/pose@0.5.1675469404/pose.js
```

### 2. Backend Requirements

The feature expects these N8N webhook endpoints to exist:

#### WF3: Start Image Job
- **Endpoint**: `POST {VITE_N8N_URL}/wf3-start-image-job`
- **Request Body**:
  ```json
  {
    "session_id": "sess_1234567890_abc123",
    "product_id": "product_mongodb_id",
    "face_photo": "data:image/jpeg;base64,...",
    "body_photo": "data:image/jpeg;base64,...",
    "measurements": {
      "height": "175",
      "gender": "male",
      "bodyType": "regular",
      "skinTone": "medium"
    },
    "fit_results": {
      "recommendedSize": "M",
      "fitRatio": 0.15,
      "fitLabel": "Ideal",
      "generateEligible": true
    }
  }
  ```
- **Response**:
  ```json
  {
    "image_job_id": "img_job_xyz789"
  }
  ```

#### WF6: Image Status (Polling)
- **Endpoint**: `POST {VITE_N8N_URL}/wf6-image-status`
- **Request Body**:
  ```json
  {
    "job_id": "img_job_xyz789",
    "session_id": "sess_1234567890_abc123"
  }
  ```
- **Response (In Progress)**:
  ```json
  {
    "status": "processing"
  }
  ```
- **Response (Complete)**:
  ```json
  {
    "status": "image_ready",
    "image_url": "https://cdn.merfee.in/generated/xyz789.jpg",
    "styling_tip": "Pair this with dark jeans for a classic look."
  }
  ```
- **Response (Failed)**:
  ```json
  {
    "status": "failed",
    "error": "Face detection failed"
  }
  ```

#### WF7: Start Video Job
- **Endpoint**: `POST {VITE_N8N_URL}/wf7-start-video-job`
- **Request Body**:
  ```json
  {
    "image_job_id": "img_job_xyz789",
    "session_id": "sess_1234567890_abc123"
  }
  ```
- **Response**:
  ```json
  {
    "video_job_id": "vid_job_abc456"
  }
  ```

#### WF9: Video Status (Polling)
- **Endpoint**: `POST {VITE_N8N_URL}/wf9-video-status`
- **Request Body**:
  ```json
  {
    "job_id": "vid_job_abc456",
    "session_id": "sess_1234567890_abc123"
  }
  ```
- **Response**:
  ```json
  {
    "status": "video_ready",
    "video_url": "https://cdn.merfee.in/generated/abc456.mp4"
  }
  ```

---

## 🧪 Testing the Feature

### Local Development Testing

1. **Start the backend** (in one terminal):
   ```bash
   cd forever-full-stack
   npm run backend
   ```

2. **Start the frontend** (in another terminal):
   ```bash
   cd forever-full-stack
   npm run frontend
   ```

3. **Navigate to any product page**:
   ```
   http://localhost:5173/product/{product_id}
   ```

4. **Click "Try It On (AI)" button** below "Add to Cart"

5. **Test the flow**:
   - Upload a clear face photo (front-facing, good lighting)
   - Upload a full body photo (standing straight, full body visible)
   - Wait for body analysis simulation (2 seconds)
   - Enter your height or adjust pre-filled value
   - Review fit recommendation
   - Click "Generate Virtual Try-On"

### Mock Testing (Without Backend)

The component currently has mock generation that simulates the full flow:
- Image generation completes after ~30 seconds (simulated)
- Video generation completes after ~45 seconds (simulated)
- All screens and interactions work without a backend

To test with real backend, you need N8N workflows set up.

---

## 🎨 UI/UX Details

### Button Styling
The "Try It On (AI)" button features:
- Gradient background (purple to blue)
- Sparkle emoji (✨) for attention
- Hover effect (darker gradient)
- Positioned directly below "Add to Cart"

### Modal Features
- **Backdrop**: Black overlay with 80% opacity
- **Size**: Max-width 1024px, max-height 90vh
- **Responsive**: Adapts to mobile, tablet, and desktop
- **Scroll**: Content area scrollable if exceeds viewport
- **Close**: X button in top-right corner
- **Progress**: Step indicator showing 1-5 with labels

### Accessibility
- Keyboard navigation ready
- ARIA labels on file inputs
- Alt text on images
- Semantic HTML structure
- Focus management in modal

---

## 🔧 How It Works

### Fit Calculation Algorithm

The component includes a client-side fit calculation engine:

```javascript
// Base measurements by gender
Male: 175cm height → 96cm chest (base)
Female: 160cm height → 88cm chest (base)

// Scale to user's height
scaleFactor = userHeight / baseHeight
estimatedChest = baseChest × scaleFactor

// Find best size
For each size in product.sizes:
  garmentChest = sizeChart[size]
  ease = (garmentChest - bodyChest) / bodyChest
  
  // Ideal ease is 15% (0.15)
  if (abs(ease - 0.15) is smallest):
    recommendedSize = size

// Classify fit
if ease < 0.05: "Too Tight" (blocks generation)
if 0.05 ≤ ease < 0.10: "Tight"
if 0.10 ≤ ease ≤ 0.20: "Ideal"
if 0.20 < ease ≤ 0.35: "Loose"
if ease > 0.35: "Oversized"

// Comfort score
comfortScore = map(ease, 0.05→0.35, 0%→100%)
```

### Polling Mechanism

#### Image Polling
- Interval: 3 seconds
- Max attempts: 60 (3 minutes total timeout)
- Progress updates:
  - 0-10s: "Preparing your photos..."
  - 10-30s: "Placing the garment..."
  - 30s+: "Finishing details..."

#### Video Polling
- Interval: 5 seconds
- Max attempts: 120 (10 minutes total timeout)
- Only starts after image generation completes

### State Management
All state is managed with React useState hooks:
- Photo uploads stored as Blobs
- Previews stored as ObjectURLs (cleaned up on unmount)
- Session ID generated once on component mount
- Polling intervals tracked in useRef for cleanup

---

## 🐛 Troubleshooting

### Button doesn't appear
**Issue**: "Try It On (AI)" button not visible on product page

**Solutions**:
1. Verify you're on a product detail page (not collection/home)
2. Check that `VirtualTryOn` component is imported
3. Ensure button isn't hidden by theme CSS

---

### Modal doesn't open
**Issue**: Clicking button does nothing

**Solutions**:
1. Check browser console for errors
2. Verify React component rendered properly
3. Check if `showTryOnModal` state is updating

---

### Photos won't upload
**Issue**: File selection doesn't work or shows error

**Solutions**:
1. Check file type (must be JPEG or PNG)
2. Check file size (must be <10MB)
3. Try a different photo with better quality
4. Check browser console for validation errors

---

### Body analysis stuck
**Issue**: "Analyzing body photo..." never completes

**Solutions**:
1. Currently using 2-second mock - should always complete
2. When real MediaPipe integrated, check:
   - MediaPipe CDN accessible
   - Photo shows full body clearly
   - Person standing straight with arms at sides
   - Browser supports WebAssembly

---

### Generation never completes
**Issue**: Progress bar stuck, no image appears

**Solutions**:
1. Check browser console for API errors
2. Verify `VITE_N8N_URL` is correct in `.env`
3. Check Network tab - are requests reaching backend?
4. Verify N8N webhooks are running and accessible
5. Check N8N workflow logs for errors
6. Test API endpoint directly with Postman/curl

---

### Size recommendation seems wrong
**Issue**: Fit calculation not accurate

**Solutions**:
1. Verify height entered correctly (in cm)
2. Check gender selection is correct
3. Consider entering manual chest measurement for accuracy
4. Note: Algorithm uses standard body proportions
5. Size chart data may need updating in product database

---

### Image URL broken / won't display
**Issue**: Generated image shows broken image icon

**Solutions**:
1. Check if `image_url` in API response is valid
2. Verify URL is publicly accessible
3. Check CORS headers on image CDN
4. Test URL directly in browser
5. Verify image format is supported (JPEG/PNG/WebP)

---

## 🚧 Known Limitations & Future Enhancements

### Current Limitations

1. **MediaPipe Integration**: Currently simulated (2s mock delay)
   - Real MediaPipe will provide actual body landmarks
   - Will enable more accurate measurements

2. **Size Chart Data**: Hardcoded size chart
   - Should be pulled from product database
   - Each product category needs its own chart

3. **Companion Products**: Screen 3 skipped
   - Logic prepared but not rendered
   - Needs product relationship data

4. **Manual Measurements**: No advanced inputs
   - Chest/waist/hip inputs exist but not prominently shown
   - Could add collapsible "Advanced" section

5. **Generation**: Mock simulation only
   - Real backend integration needed
   - CDN URLs for media storage required

### Planned Enhancements

#### Phase 2 (Next Sprint)
- [ ] Real MediaPipe Pose integration
- [ ] Connect to actual N8N backend
- [ ] Pull size charts from product database
- [ ] Add loading skeletons
- [ ] Implement error boundaries
- [ ] Add retry logic for failed API calls

#### Phase 3 (Future)
- [ ] Companion product selection (Screen 3)
- [ ] Multiple outfit combinations
- [ ] Save measurements profile (with auth)
- [ ] Social sharing of try-on results
- [ ] Email try-on results
- [ ] Comparison mode (side-by-side sizes)
- [ ] AR preview mode (WebXR)
- [ ] Body type classification visualization
- [ ] Size recommendation confidence score
- [ ] Return rate prediction

#### Phase 4 (Advanced)
- [ ] Multi-angle photo support (side/back)
- [ ] Video upload for better analysis
- [ ] 3D body model generation
- [ ] Fabric drape simulation
- [ ] Pose customization
- [ ] Virtual fitting room (multiple products at once)
- [ ] Style recommendations based on body type
- [ ] Size consistency tracking across brands

---

## 📊 Analytics Integration

### Events to Track

Add these analytics events for business insights:

```javascript
// Modal opened
gtag('event', 'virtual_tryon_opened', {
  product_id: product._id,
  product_name: product.name
});

// Photos uploaded
gtag('event', 'virtual_tryon_photos_uploaded', {
  product_id: product._id
});

// Size recommended
gtag('event', 'virtual_tryon_size_recommended', {
  product_id: product._id,
  recommended_size: fitResults.recommendedSize,
  fit_label: fitResults.fitLabel
});

// Generation started
gtag('event', 'virtual_tryon_generation_started', {
  product_id: product._id
});

// Image generated
gtag('event', 'virtual_tryon_image_ready', {
  product_id: product._id,
  generation_time_seconds: elapsed
});

// Added to cart from try-on
gtag('event', 'virtual_tryon_add_to_cart', {
  product_id: product._id,
  size: recommendedSize,
  value: product.price
});
```

### Conversion Funnel

Monitor these steps:
1. Button clicks vs page views
2. Photo upload completion rate
3. Measurement confirmation rate
4. Generation initiation rate
5. Generation success rate
6. Add-to-cart from try-on rate
7. Purchase completion rate

---

## 🔐 Security & Privacy

### Data Handling
- **Photos**: Converted to base64, sent to backend, not stored in localStorage
- **Measurements**: Kept in React state only, cleared on modal close
- **Session ID**: Random client-side generation, no user identification
- **No persistent storage**: All data cleared when modal closes

### Privacy Recommendations
1. Add privacy notice before photo upload
2. Explain how photos are used (processing only, not storage)
3. GDPR-compliant data handling
4. Option to delete generated images
5. Clear terms about AI analysis

### Backend Security
1. Validate all file uploads server-side
2. Scan images for malicious content
3. Rate limit API endpoints
4. Implement user quotas (e.g., 5 generations per day)
5. Sanitize all user inputs
6. Use secure CDN with signed URLs
7. Implement CORS properly

---

## 📝 Code Maintenance

### Adding New Features

To add a new screen to the modal:

1. Update `currentScreen` state range
2. Add render function (e.g., `renderScreen6()`)
3. Update progress indicator steps
4. Add navigation buttons
5. Update state management if needed

### Modifying Fit Algorithm

The fit calculation is in the `calculateFit()` function:

```javascript
// Location: VirtualTryOn.jsx line ~160
const calculateFit = () => {
  // Modify logic here
  // Update size chart mappings
  // Adjust ease percentages
  // Change fit labels
}
```

### Changing Polling Intervals

```javascript
// Image polling: line ~280
const startImagePolling = (jobId) => {
  // Change 3000 (3 seconds) to desired interval
  imagePollInterval.current = setInterval(async () => {
    // ...
  }, 3000);
}

// Video polling: line ~340
const startVideoPolling = (jobId) => {
  // Change 5000 (5 seconds) to desired interval
  videoPollInterval.current = setInterval(async () => {
    // ...
  }, 5000);
}
```

---

## 📞 Support

### For Developers
- Review code comments in `VirtualTryOn.jsx`
- Check browser console for detailed error logs
- Use React DevTools to inspect component state
- Test with different product data structures

### For Issues
1. Check this README troubleshooting section
2. Review browser console errors
3. Verify environment variables
4. Test API endpoints independently
5. Check N8N workflow logs

---

## ✅ Checklist for Deployment

Before deploying to production:

- [ ] Environment variables configured in `.env`
- [ ] N8N backend webhooks deployed and tested
- [ ] Real MediaPipe integration complete (or mock removed)
- [ ] Size chart data populated for all products
- [ ] Error handling comprehensive
- [ ] Loading states polished
- [ ] Mobile responsive design verified
- [ ] Cross-browser testing complete
- [ ] Analytics events implemented
- [ ] Privacy policy updated
- [ ] Terms of service updated
- [ ] Rate limiting implemented
- [ ] CDN for image storage configured
- [ ] Performance optimized (lazy loading, code splitting)
- [ ] Accessibility audit passed
- [ ] User acceptance testing complete

---

## 📄 License & Credits

**Built for**: Forever E-commerce Platform  
**Technology Stack**: React 18, Axios, TailwindCSS  
**AI Integration**: MediaPipe (Google), Custom Fit Engine  
**Version**: 1.0.0  
**Last Updated**: 2024

---

## 🎉 Quick Start Summary

```bash
# 1. Set up environment
cp frontend/.env.example frontend/.env
# Edit .env with your N8N URL

# 2. Install dependencies (if not already done)
cd forever-full-stack/frontend
npm install

# 3. Start development
cd ..
npm run frontend

# 4. Test the feature
# - Navigate to any product page
# - Click "Try It On (AI)" button
# - Follow the on-screen flow
```

**That's it!** The Virtual Try-On feature is now live on your product pages. 🚀