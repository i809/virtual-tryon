# Merfee AI Virtual Try-On - Shopify Integration

## 📋 Overview

A production-ready, single-file JavaScript modal overlay that delivers AI-powered virtual try-on for Shopify stores. Features client-side body analysis with MediaPipe, real-time fit calculation, asynchronous media generation polling, and seamless checkout integration.

### Key Features

- ✨ **Zero Dependencies**: Pure vanilla JavaScript (ES6+), no frameworks or build tools
- 🎯 **Single File Deployment**: One JavaScript file to upload, no complex setup
- 🤖 **AI Body Analysis**: Automatic measurement detection using MediaPipe Pose
- 📐 **Smart Fit Calculation**: Real-time size recommendations based on body measurements
- 🖼️ **Media Generation**: Split-screen image and 4-second video generation
- 🛒 **Cart Integration**: Direct add-to-cart with variant selection
- ♿ **Accessible**: WCAG 2.1 AA compliant with full keyboard navigation
- 📱 **Responsive**: Mobile-first design, works on all devices

### Performance Budget

- **Bundle Size**: <100KB gzipped
- **Time-to-Interactive**: <2s on 3G
- **Memory**: Zero leaks, automatic cleanup
- **Browser Support**: Chrome 90+, Safari 14+, Firefox 88+, Edge 90+

---

## 🚀 Quick Start

### Step 1: Upload JavaScript File

1. Log into your Shopify Admin
2. Navigate to **Online Store → Themes**
3. Click **Actions → Edit code** on your active theme
4. In the **Assets** folder, click **Add a new asset**
5. Upload `merfee-tryon.js`

### Step 2: Add Liquid Snippet

1. In the **Snippets** folder, click **Add a new snippet**
2. Name it `try-on-button`
3. Paste the contents of `try-on-button.liquid`
4. Save the file

### Step 3: Integrate into Theme

Add this line to your product template (usually `sections/product-template.liquid` or `templates/product.liquid`):

```liquid
{% include 'try-on-button' %}
```

Place it after the add-to-cart button for best UX.

### Step 4: Configure Products

Update the `MERFEE_CONFIG.PRODUCTS` array in `merfee-tryon.js` with your product data (see Configuration section below).

---

## ⚙️ Configuration

### Products Data Structure

Replace the empty `PRODUCTS` array in `merfee-tryon.js` with your product catalog:

```javascript
PRODUCTS: [
  {
    id: 123456789,
    handle: "classic-cotton-tshirt",
    title: "Classic Cotton T-Shirt",
    price: "29.99",
    image: "https://cdn.shopify.com/s/files/1/xxxx/products/tshirt.jpg",
    tryon_enabled: true,
    category: "top", // top, bottom, single-piece, outerwear
    
    sizeChart: [
      { size: "XS", chest: 86, waist: 76, hip: 86, inseam: null },
      { size: "S", chest: 91, waist: 81, hip: 91, inseam: null },
      { size: "M", chest: 96, waist: 86, hip: 96, inseam: null },
      { size: "L", chest: 101, waist: 91, hip: 101, inseam: null },
      { size: "XL", chest: 106, waist: 96, hip: 106, inseam: null }
    ],
    
    variants: [
      { id: 1, size: "XS", shopifyVariantId: 39876543210, available: true },
      { id: 2, size: "S", shopifyVariantId: 39876543211, available: true },
      { id: 3, size: "M", shopifyVariantId: 39876543212, available: true },
      { id: 4, size: "L", shopifyVariantId: 39876543213, available: true },
      { id: 5, size: "XL", shopifyVariantId: 39876543214, available: true }
    ],
    
    styled_with: ["slim-fit-jeans", "leather-jacket"] // Optional companion products
  },
  // ... more products
]
```

### API Endpoint Configuration

Update the N8N webhook base URL in `MERFEE_CONFIG`:

```javascript
N8N_BASE_URL: "https://n8n.merfee.in/webhook"
```

### Rate Limit Configuration

Adjust usage limits if needed:

```javascript
IMAGE_LIMIT: 6,      // Images per period
VIDEO_LIMIT: 2,      // Videos per period
PERIOD_DAYS: 3       // Period duration
```

### MediaPipe Settings

Fine-tune body analysis performance:

```javascript
MEDIAPIPE_MODEL_COMPLEXITY: 1,           // 0=lite, 1=full, 2=heavy
MEDIAPIPE_SMOOTH_LANDMARKS: true,        // Smoothing for better accuracy
MEDIAPIPE_MIN_DETECTION_CONFIDENCE: 0.5  // Confidence threshold (0-1)
```

---

## 🔌 Backend API Integration

The modal requires these N8N webhook endpoints:

### WF2: Fit Engine (Validation)
**Endpoint**: `POST /webhook/wf2-fit-engine`

**Request**:
```json
{
  "session_id": "sess_1234567890_abc123",
  "measurements": {
    "height": 175,
    "gender": "male",
    "chest": 96,
    "waist": 84,
    "hip": 96
  },
  "product_handle": "classic-cotton-tshirt",
  "fit_results": {
    "recommendedSize": "M",
    "fitRatio": 0.15,
    "fitLabel": "Ideal",
    "generateEligible": true
  }
}
```

**Response**:
```json
{
  "success": true,
  "validated": true
}
```

---

### WF3: Start Image Job
**Endpoint**: `POST /webhook/wf3-start-image-job`

**Request**:
```json
{
  "session_id": "sess_1234567890_abc123",
  "product_handle": "classic-cotton-tshirt",
  "companion_handles": ["slim-fit-jeans"],
  "face_photo": "<base64_encoded_image>",
  "body_photo": "<base64_encoded_image>",
  "measurements": { /* ... */ },
  "fit_results": { /* ... */ }
}
```

**Response**:
```json
{
  "image_job_id": "img_job_xyz789",
  "status": "queued"
}
```

---

### WF6: Image Status (Polling)
**Endpoint**: `POST /webhook/wf6-image-status`

**Request**:
```json
{
  "job_id": "img_job_xyz789",
  "session_id": "sess_1234567890_abc123"
}
```

**Response (In Progress)**:
```json
{
  "status": "processing",
  "progress": 45
}
```

**Response (Ready)**:
```json
{
  "status": "image_ready",
  "image_url": "https://cdn.merfee.in/generated/xyz789.jpg",
  "styling_tip": "Pair this with dark jeans for a classic look."
}
```

**Response (Failed)**:
```json
{
  "status": "failed",
  "error": "Face detection failed"
}
```

---

### WF7: Start Video Job
**Endpoint**: `POST /webhook/wf7-start-video-job`

**Request**:
```json
{
  "image_job_id": "img_job_xyz789",
  "session_id": "sess_1234567890_abc123",
  "shopify_customer_id": "1234567890"
}
```

**Response**:
```json
{
  "video_job_id": "vid_job_abc456",
  "status": "queued"
}
```

---

### WF9: Video Status (Polling)
**Endpoint**: `POST /webhook/wf9-video-status`

**Request**:
```json
{
  "job_id": "vid_job_abc456",
  "session_id": "sess_1234567890_abc123"
}
```

**Response (Ready)**:
```json
{
  "status": "video_ready",
  "video_url": "https://cdn.merfee.in/generated/abc456.mp4"
}
```

---

## 🧪 Testing Checklist

### Functional Tests

- [ ] **Photo Upload**
  - [ ] Valid JPEG/PNG files accepted
  - [ ] Invalid file types rejected
  - [ ] Files >10MB rejected
  - [ ] Images <640×480 rejected
  - [ ] Drag-and-drop works
  - [ ] Click-to-upload works

- [ ] **MediaPipe Analysis**
  - [ ] Body photo analyzed within 10 seconds
  - [ ] Body type classified correctly
  - [ ] Falls back to manual entry on failure
  - [ ] Shows clear error for poor quality photos

- [ ] **Measurements & Fit Calculation**
  - [ ] Height input validates (140-220cm)
  - [ ] Live fit preview updates on input change
  - [ ] Recommended size matches test cases
  - [ ] "Too Tight" blocks generation
  - [ ] Comfort score calculates correctly

- [ ] **Companion Selection**
  - [ ] Only shows for top/bottom categories
  - [ ] Skips for single-piece products
  - [ ] Checkbox toggles work
  - [ ] Radio buttons update checkboxes
  - [ ] Selection state persists

- [ ] **Image Generation**
  - [ ] Polling starts immediately
  - [ ] Progress states update (Preparing → Placing → Finishing)
  - [ ] Completes within 60 attempts (3 minutes)
  - [ ] Displays split-view image on success
  - [ ] Shows styling tip when available
  - [ ] Handles timeout gracefully

- [ ] **Video Generation**
  - [ ] Button disabled until image ready
  - [ ] Button blocked if fit not eligible
  - [ ] Progress bar updates smoothly
  - [ ] Completes within 120 attempts (10 minutes)
  - [ ] Video autoplays and loops
  - [ ] Handles failures gracefully

- [ ] **Cart Integration**
  - [ ] Cart URL constructed correctly
  - [ ] Variant IDs match selected sizes
  - [ ] Redirects to cart on click
  - [ ] Modal closes after redirect

- [ ] **Rate Limiting**
  - [ ] Usage counter displays correctly
  - [ ] Generation blocked when limit reached
  - [ ] Upgrade CTA shown when blocked

### Accessibility Tests

- [ ] **Keyboard Navigation**
  - [ ] Tab cycles through all interactive elements
  - [ ] Shift+Tab moves backwards
  - [ ] Enter activates buttons
  - [ ] Space toggles checkboxes/radios
  - [ ] ESC closes modal (screens 1-3)
  - [ ] Focus trapped within modal

- [ ] **Screen Reader**
  - [ ] Modal announces as dialog
  - [ ] Upload zones have descriptive labels
  - [ ] Progress states announced (aria-live)
  - [ ] Error messages announced (aria-live="assertive")
  - [ ] All images have alt text
  - [ ] Form inputs have associated labels

- [ ] **Contrast**
  - [ ] Text meets 4.5:1 minimum contrast
  - [ ] Buttons meet 3:1 contrast
  - [ ] Focus indicators visible

### Performance Tests

- [ ] **Load Time**
  - [ ] Modal opens <500ms on 3G
  - [ ] MediaPipe loads <2s on 3G
  - [ ] No console errors on load

- [ ] **Memory**
  - [ ] No leaks after 10 open/close cycles (use Chrome DevTools)
  - [ ] Event listeners cleaned up
  - [ ] Intervals cleared
  - [ ] Object URLs revoked

- [ ] **Bundle Size**
  - [ ] Total JS <100KB gzipped
  - [ ] No unused code
  - [ ] Images compressed

### Cross-Browser Tests

- [ ] Chrome 90+ (desktop & mobile)
- [ ] Safari 14+ (desktop & iOS)
- [ ] Firefox 88+
- [ ] Edge 90+
- [ ] Chrome Android 90+

---

## 🐛 Troubleshooting

### Modal doesn't appear

**Symptom**: Clicking "Try It On" button does nothing

**Solutions**:
1. Check browser console for JavaScript errors
2. Verify `merfee-tryon.js` is loaded: look for `<script src="...merfee-tryon.js">` in page source
3. Check `PRODUCTS` array contains product with matching `handle`
4. Ensure `tryon_enabled: true` for the product

---

### MediaPipe fails to load

**Symptom**: "MediaPipe initialization failed" error

**Solutions**:
1. Check internet connection (MediaPipe loads from CDN)
2. Check browser console for CORS errors
3. Verify CDN URLs are accessible:
   - `https://cdn.jsdelivr.net/npm/@mediapipe/pose@0.5.1675469404/pose.js`
4. Try disabling ad blockers (may block CDN)
5. Fall back to manual measurement entry

---

### Body analysis timeout

**Symptom**: Analysis shows "timeout" after 10 seconds

**Solutions**:
1. Check photo quality (clear, well-lit, full body visible)
2. Ensure person is standing straight, arms at sides
3. Try different photo with better lighting
4. Use manual measurement entry instead

---

### Image generation stuck

**Symptom**: Progress bar stops updating, no image appears

**Solutions**:
1. Check browser console for API errors
2. Verify N8N webhook URL is correct in config
3. Check network tab for failed requests
4. Ensure backend API is running and accessible
5. Check rate limits (may be exceeded)
6. Refresh page and try again

---

### Cart URL doesn't work

**Symptom**: Clicking "Add to Cart" goes to 404 or empty cart

**Solutions**:
1. Verify `shopifyVariantId` values are correct in product data
2. Check variant IDs match actual Shopify variant IDs (found in admin)
3. Test cart URL directly: `https://yourstore.myshopify.com/cart/{variantId}:1`
4. Ensure variants are available (not sold out or hidden)

---

### Modal won't close

**Symptom**: ESC key and close button don't work

**Solutions**:
1. Check if generation is in progress (closing disabled during polling)
2. Wait for generation to complete or fail
3. Use browser back button as fallback
4. Refresh page to force close

---

### Styling conflicts with theme

**Symptom**: Modal looks broken, buttons misaligned, text unreadable

**Solutions**:
1. Check for CSS class name conflicts (unlikely with `mf-tryon-` namespace)
2. Increase `MODAL_Z_INDEX` if modal appears behind theme elements
3. Add `!important` to critical styles if needed
4. Check browser console for CSS errors
5. Disable theme CSS temporarily to isolate issue

---

## 📊 Analytics & Monitoring

### Track These Metrics

```javascript
// Example: Track modal opens
window.MerfeeTryOn.open = (function(original) {
  return function(productHandle, customerId) {
    // Your analytics code
    gtag('event', 'tryon_modal_open', {
      product_handle: productHandle,
      customer_id: customerId
    });
    
    // Call original function
    return original.apply(this, arguments);
  };
})(window.MerfeeTryOn.open);
```

### Key Events to Monitor

- `tryon_modal_open`: User clicks "Try It On"
- `tryon_upload_complete`: Both photos uploaded
- `tryon_mediapipe_success`: Body analysis successful
- `tryon_mediapipe_failed`: Body analysis failed (fallback to manual)
- `tryon_fit_calculated`: Size recommendation made
- `tryon_image_started`: Image generation started
- `tryon_image_ready`: Image generation completed
- `tryon_video_started`: Video generation started
- `tryon_video_ready`: Video generation completed
- `tryon_cart_add`: User added combination to cart
- `tryon_error`: Any error occurred

### Success Metrics

- **Engagement Rate**: % of product page visitors who open modal
- **Completion Rate**: % of modal opens that reach checkout screen
- **Conversion Rate**: % of modal opens that add to cart
- **Average Generation Time**: Time from upload to image ready
- **MediaPipe Success Rate**: % of uploads where body analysis succeeds
- **Error Rate**: % of sessions with errors

---

## 🔒 Security & Privacy

### Data Handling

- **Photos**: Uploaded to backend, not stored in browser
- **Measurements**: Stored in session state only, cleared on modal close
- **Session IDs**: Generated client-side, not linked to user identity
- **No localStorage**: All data in memory, cleared on close

### CSP Compliance

Add these directives to your Content Security Policy:

```
script-src 'self' https://cdn.jsdelivr.net;
img-src 'self' https://cdn.merfee.in data:;
connect-src 'self' https://n8n.merfee.in;
media-src 'self' https://cdn.merfee.in;
```

### GDPR Compliance

- User photos processed on-demand, not stored permanently
- No personal data collected without consent
- User can close modal anytime to stop processing
- Include privacy notice: "Your photos are used only for virtual try-on and not stored"

---

## 🚀 Performance Optimization

### Image Compression

Photos are automatically compressed before upload:
- Max width: 1920px
- JPEG quality: 85%
- Typical reduction: 60-80% smaller

### Lazy Loading

MediaPipe only loads when needed:
- Not loaded on page load
- Loaded on first modal open
- Cached for subsequent uses

### Debouncing

User input debounced to prevent excessive calculations:
- Height input: 300ms delay
- Fit calculation throttled

### Memory Management

Automatic cleanup on modal close:
- All event listeners removed
- All intervals cleared
- All timeouts cleared
- All object URLs revoked
- MediaPipe instance terminated

---

## 🆘 Support

### Debug Mode

Enable verbose logging by adding to browser console:

```javascript
localStorage.setItem('MERFEE_DEBUG', 'true');
```

Then refresh page. All API calls, state changes, and errors will be logged.

### Common Issues

1. **Modal opens but shows blank**: Check PRODUCTS array is populated
2. **Button doesn't appear**: Product handle mismatch or tryon_enabled is false
3. **Photos won't upload**: Check file size <10MB and type is JPEG/PNG
4. **Fit preview shows wrong size**: Verify sizeChart measurements are in cm
5. **Generation never completes**: Check backend API is running

### Contact Support

- **Email**: support@merfee.in
- **Documentation**: https://docs.merfee.in
- **Status Page**: https://status.merfee.in

---

## 📄 License

Proprietary - © 2024 Merfee Inc. All rights reserved.

This code is provided for deployment on Shopify stores with an active Merfee subscription.
Unauthorized copying, modification, or distribution is prohibited.

---

## 🎯 Roadmap

### Version 5.1 (Q1 2024)
- [ ] Multi-language support
- [ ] AR preview mode (WebXR)
- [ ] Social sharing (Instagram/Facebook)
- [ ] Saved measurements profile

### Version 5.2 (Q2 2024)
- [ ] Outfit builder (mix & match)
- [ ] Size comparison tool
- [ ] Wishlist integration
- [ ] Email try-on results

---

## 🙏 Credits

Built with:
- [MediaPipe](https://google.github.io/mediapipe/) by Google
- Vanilla JavaScript ES6+
- Love & caffeine ☕

---

**Version**: 5.0.0  
**Last Updated**: 2024-01-15  
**Minimum Shopify Plan**: Basic or higher