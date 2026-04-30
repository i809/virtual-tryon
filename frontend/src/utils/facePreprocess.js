// Face Preprocessing — Approach A
// Browser-Only: Canvas API + MediaPipe Face Landmarks
// Reference: face-preprocessing-approach. MD.md

// ============================================================================
// EXIF ORIENTATION
// ============================================================================

function readEXIFOrientation(arrayBuffer) {
  try {
    const view = new DataView(arrayBuffer);
    // Check JPEG SOI marker
    if (view.getUint16(0, false) !== 0xFFD8) return 1;

    let offset = 2;
    const length = view.byteLength;

    while (offset < length) {
      if (view.getUint16(offset, false) !== 0xFFE1) {
        offset += view.getUint16(offset + 2, false) + 2;
        continue;
      }

      // Found APP1 (EXIF)
      const exifStart = offset + 4;
      // Check "Exif" header
      if (view.getUint32(exifStart, false) !== 0x45786966) return 1;

      const tiffOffset = exifStart + 6;
      const littleEndian = view.getUint16(tiffOffset, false) === 0x4949;

      const ifdOffset = view.getUint32(tiffOffset + 4, littleEndian) + tiffOffset;
      const entries = view.getUint16(ifdOffset, littleEndian);

      for (let i = 0; i < entries; i++) {
        const entryOffset = ifdOffset + 2 + (i * 12);
        if (view.getUint16(entryOffset, littleEndian) === 0x0112) {
          return view.getUint16(entryOffset + 8, littleEndian);
        }
      }
      return 1;
    }
    return 1;
  } catch (err) {
    console.warn('EXIF read failed, assuming upright orientation:', err.message);
    return 1;
  }
}

function applyEXIFTransform(ctx, img, orientation, canvasWidth, canvasHeight) {
  switch (orientation) {
    case 2: ctx.transform(-1, 0, 0, 1, canvasWidth, 0); break;
    case 3: ctx.transform(-1, 0, 0, -1, canvasWidth, canvasHeight); break;
    case 4: ctx.transform(1, 0, 0, -1, 0, canvasHeight); break;
    case 5: ctx.transform(0, 1, 1, 0, 0, 0); break;
    case 6: ctx.transform(0, 1, -1, 0, canvasHeight, 0); break;
    case 7: ctx.transform(0, -1, -1, 0, canvasHeight, canvasWidth); break;
    case 8: ctx.transform(0, -1, 1, 0, 0, canvasWidth); break;
    default: break; // orientation 1: no transform
  }
}

// ============================================================================
// HISTOGRAM ANALYSIS
// ============================================================================

function analyzeHistogram(ctx, w, h) {
  const imageData = ctx.getImageData(0, 0, w, h);
  const data = imageData.data;
  const pixelCount = w * h;

  const luminances = new Float32Array(pixelCount);
  let minLum = 255, maxLum = 0, sumLum = 0;

  for (let i = 0; i < pixelCount; i++) {
    const offset = i * 4;
    const lum = 0.299 * data[offset] + 0.587 * data[offset + 1] + 0.114 * data[offset + 2];
    luminances[i] = lum;
    if (lum < minLum) minLum = lum;
    if (lum > maxLum) maxLum = lum;
    sumLum += lum;
  }

  // Calculate percentiles for spread
  const sorted = new Float32Array(luminances).sort();
  const p5 = sorted[Math.floor(pixelCount * 0.05)];
  const p95 = sorted[Math.floor(pixelCount * 0.95)];
  const spread = p95 - p5;
  const meanLuminance = sumLum / pixelCount;

  return { spread, meanLuminance, minLum, maxLum };
}

// ============================================================================
// HISTOGRAM EQUALIZATION (CONDITIONAL)
// ============================================================================

function equalizeHistogram(ctx, w, h) {
  const imageData = ctx.getImageData(0, 0, w, h);
  const data = imageData.data;

  // Per-channel min/max
  let rMin = 255, rMax = 0, gMin = 255, gMax = 0, bMin = 255, bMax = 0;

  for (let i = 0; i < data.length; i += 4) {
    if (data[i] < rMin) rMin = data[i];
    if (data[i] > rMax) rMax = data[i];
    if (data[i + 1] < gMin) gMin = data[i + 1];
    if (data[i + 1] > gMax) gMax = data[i + 1];
    if (data[i + 2] < bMin) bMin = data[i + 2];
    if (data[i + 2] > bMax) bMax = data[i + 2];
  }

  const rRange = rMax - rMin || 1;
  const gRange = gMax - gMin || 1;
  const bRange = bMax - bMin || 1;

  for (let i = 0; i < data.length; i += 4) {
    data[i] = Math.round(((data[i] - rMin) / rRange) * 255);
    data[i + 1] = Math.round(((data[i + 1] - gMin) / gRange) * 255);
    data[i + 2] = Math.round(((data[i + 2] - bMin) / bRange) * 255);
  }

  ctx.putImageData(imageData, 0, 0);
}

// ============================================================================
// GAMMA CORRECTION
// ============================================================================

function applyGamma(ctx, w, h, gamma) {
  if (gamma === 1.0) return;

  const imageData = ctx.getImageData(0, 0, w, h);
  const data = imageData.data;

  for (let i = 0; i < data.length; i += 4) {
    data[i] = Math.min(255, Math.max(0, Math.round(255 * Math.pow(data[i] / 255, gamma))));
    data[i + 1] = Math.min(255, Math.max(0, Math.round(255 * Math.pow(data[i + 1] / 255, gamma))));
    data[i + 2] = Math.min(255, Math.max(0, Math.round(255 * Math.pow(data[i + 2] / 255, gamma))));
  }

  ctx.putImageData(imageData, 0, 0);
}

// ============================================================================
// UNSHARP MASK
// ============================================================================

function applyUnsharpMask(ctx, w, h) {
  const radius = 2;
  const strength = 0.6;
  const threshold = 8;

  // Create blurred copy using two-pass box blur
  const blurCanvas = document.createElement('canvas');
  blurCanvas.width = w;
  blurCanvas.height = h;
  const blurCtx = blurCanvas.getContext('2d');
  blurCtx.drawImage(ctx.canvas, 0, 0);

  // Horizontal pass
  const blurData1 = blurCtx.getImageData(0, 0, w, h);
  const blurData2 = new ImageData(new Uint8ClampedArray(blurData1.data), w, h);

  // Horizontal blur
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      for (let c = 0; c < 3; c++) {
        let sum = 0;
        let count = 0;
        for (let dx = -radius; dx <= radius; dx++) {
          const nx = Math.min(w - 1, Math.max(0, x + dx));
          sum += blurData1.data[(y * w + nx) * 4 + c];
          count++;
        }
        blurData2.data[(y * w + x) * 4 + c] = Math.round(sum / count);
      }
    }
  }

  // Vertical blur
  const blurData3 = new ImageData(new Uint8ClampedArray(blurData2.data), w, h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      for (let c = 0; c < 3; c++) {
        let sum = 0;
        let count = 0;
        for (let dy = -radius; dy <= radius; dy++) {
          const ny = Math.min(h - 1, Math.max(0, y + dy));
          sum += blurData2.data[(ny * w + x) * 4 + c];
          count++;
        }
        blurData3.data[(y * w + x) * 4 + c] = Math.round(sum / count);
      }
    }
  }

  // Apply unsharp mask: original + strength * (original - blurred)
  const originalData = ctx.getImageData(0, 0, w, h);
  const result = originalData.data;

  for (let i = 0; i < result.length; i += 4) {
    for (let c = 0; c < 3; c++) {
      const original = result[i + c];
      const blurred = blurData3.data[i + c];
      const edge = original - blurred;
      if (Math.abs(edge) > threshold) {
        result[i + c] = Math.min(255, Math.max(0, Math.round(original + edge * strength)));
      }
    }
  }

  ctx.putImageData(originalData, 0, 0);
}

// ============================================================================
// SKIN TONE SAMPLING
// ============================================================================

function sampleSkinTone(ctx, w, h) {
  // Sample 20x20px from center of image
  const sampleSize = 20;
  const cx = Math.floor(w / 2);
  const cy = Math.floor(h / 2);
  const startX = Math.max(0, cx - Math.floor(sampleSize / 2));
  const startY = Math.max(0, cy - Math.floor(sampleSize / 2));

  const imgData = ctx.getImageData(
    startX, startY,
    Math.min(sampleSize, w - startX),
    Math.min(sampleSize, h - startY)
  ).data;

  let r = 0, g = 0, b = 0;
  const pixelCount = imgData.length / 4;

  for (let i = 0; i < imgData.length; i += 4) {
    r += imgData[i];
    g += imgData[i + 1];
    b += imgData[i + 2];
  }

  r /= pixelCount;
  g /= pixelCount;
  b /= pixelCount;

  // Luminance formula from document: 0.2R + 0.7G + 0.1B
  const luminance = 0.2 * r + 0.7 * g + 0.1 * b;

  if (luminance > 210) return 'fair';
  if (luminance > 180) return 'light';
  if (luminance > 150) return 'medium';
  if (luminance > 120) return 'tan';
  if (luminance > 90) return 'deep';
  return 'dark';
}

// ============================================================================
// RESIZE TO 512x512 (FACE)
// ============================================================================

function resizeToSquare(sourceCanvas, targetSize = 512) {
  const outputCanvas = document.createElement('canvas');
  outputCanvas.width = targetSize;
  outputCanvas.height = targetSize;
  const ctx = outputCanvas.getContext('2d');

  // Fill white background
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, targetSize, targetSize);

  // Calculate aspect-ratio-correct scale
  const scale = Math.min(targetSize / sourceCanvas.width, targetSize / sourceCanvas.height);
  const destW = Math.round(sourceCanvas.width * scale);
  const destH = Math.round(sourceCanvas.height * scale);
  const offsetX = Math.round((targetSize - destW) / 2);
  const offsetY = Math.round((targetSize - destH) / 2);

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(sourceCanvas, 0, 0, sourceCanvas.width, sourceCanvas.height,
    offsetX, offsetY, destW, destH);

  return outputCanvas;
}

// ============================================================================
// RESIZE TO MAX DIMENSIONS (BODY)
// ============================================================================

function resizeToMaxDimension(sourceCanvas, maxDimension = 1920) {
  const w = sourceCanvas.width;
  const h = sourceCanvas.height;

  if (w <= maxDimension && h <= maxDimension) return sourceCanvas;

  const scale = maxDimension / Math.max(w, h);
  const newW = Math.round(w * scale);
  const newH = Math.round(h * scale);

  const outputCanvas = document.createElement('canvas');
  outputCanvas.width = newW;
  outputCanvas.height = newH;
  const ctx = outputCanvas.getContext('2d');
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(sourceCanvas, 0, 0, w, h, 0, 0, newW, newH);

  return outputCanvas;
}

// ============================================================================
// HELPER: EXPORT CANVAS AS BLOB
// ============================================================================

function canvasToBlob(canvas, type = 'image/jpeg', quality = 0.92) {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (!blob || blob.size === 0) {
        reject(new Error('Canvas export returned null blob'));
      } else {
        resolve(blob);
      }
    }, type, quality);
  });
}

// ============================================================================
// HELPER: LOAD IMAGE FROM FILE
// ============================================================================

function loadImage(file) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const objectUrl = URL.createObjectURL(file);
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('Failed to decode image'));
    };
    img.src = objectUrl;
  });
}

// ============================================================================
// MAIN: PREPROCESS FACE PHOTO
// ============================================================================

async function preprocessFacePhoto(file) {
  // Step 1: Read file as ArrayBuffer
  const arrayBuffer = await file.arrayBuffer();

  // Step 2: Read EXIF orientation
  const orientation = readEXIFOrientation(arrayBuffer);

  // Step 3: Create Image from file
  const img = await loadImage(file);

  // Step 4: Create raw_canvas with EXIF transform
  let rawWidth = img.naturalWidth;
  let rawHeight = img.naturalHeight;

  if (orientation >= 5 && orientation <= 8) {
    rawWidth = img.naturalHeight;
    rawHeight = img.naturalWidth;
  }

  const rawCanvas = document.createElement('canvas');
  rawCanvas.width = rawWidth;
  rawCanvas.height = rawHeight;
  const rawCtx = rawCanvas.getContext('2d');

  applyEXIFTransform(rawCtx, img, orientation, rawWidth, rawHeight);
  rawCtx.drawImage(img, 0, 0);

  // Step 5: Histogram equalization (conditional, spread < 180)
  const hist = analyzeHistogram(rawCtx, rawWidth, rawHeight);
  if (hist.spread < 180) {
    equalizeHistogram(rawCtx, rawWidth, rawHeight);
  }

  // Step 6: Gamma correction (adaptive)
  const histAfter = analyzeHistogram(rawCtx, rawWidth, rawHeight);
  let gamma = 1.0;
  if (histAfter.meanLuminance < 128 && histAfter.meanLuminance > 0) {
    gamma = Math.pow(128 / histAfter.meanLuminance, 0.4);
  } else if (histAfter.meanLuminance > 128) {
    gamma = Math.pow(128 / histAfter.meanLuminance, 0.4);
  }
  if (Math.abs(gamma - 1.0) > 0.05) {
    applyGamma(rawCtx, rawWidth, rawHeight, gamma);
  }

  // Step 7: Sample skin tone from center 20x20px
  const skinTone = sampleSkinTone(rawCtx, rawWidth, rawHeight);

  // Step 8: Unsharp mask (only if was dark, spread < 180)
  if (hist.spread < 180) {
    applyUnsharpMask(rawCtx, rawWidth, rawHeight);
  }

  // Step 9: Resize to 512x512
  const outputCanvas = resizeToSquare(rawCanvas, 512);

  // Step 10: Export as JPEG quality 0.92
  let blob;
  try {
    blob = await canvasToBlob(outputCanvas, 'image/jpeg', 0.92);
  } catch (err) {
    console.warn('JPEG export failed, retrying at 0.85:', err.message);
    try {
      blob = await canvasToBlob(outputCanvas, 'image/jpeg', 0.85);
    } catch (err2) {
      console.error('JPEG export failed completely, uploading raw file');
      blob = file;
    }
  }

  return { blob, skinTone };
}

// ============================================================================
// MAIN: PREPROCESS BODY PHOTO
// ============================================================================

async function preprocessBodyPhoto(file) {
  // Step 1: Read EXIF orientation
  const arrayBuffer = await file.arrayBuffer();
  const orientation = readEXIFOrientation(arrayBuffer);

  // Step 2: Load image and apply EXIF rotation
  const img = await loadImage(file);

  let canvasWidth = img.naturalWidth;
  let canvasHeight = img.naturalHeight;

  if (orientation >= 5 && orientation <= 8) {
    canvasWidth = img.naturalHeight;
    canvasHeight = img.naturalWidth;
  }

  const canvas = document.createElement('canvas');
  canvas.width = canvasWidth;
  canvas.height = canvasHeight;
  const ctx = canvas.getContext('2d');

  applyEXIFTransform(ctx, img, orientation, canvasWidth, canvasHeight);
  ctx.drawImage(img, 0, 0);

  // Step 3: Histogram equalization (conditional)
  const hist = analyzeHistogram(ctx, canvasWidth, canvasHeight);
  if (hist.spread < 180) {
    equalizeHistogram(ctx, canvasWidth, canvasHeight);
  }

  // Step 4: Gamma correction (adaptive)
  const histAfter = analyzeHistogram(ctx, canvasWidth, canvasHeight);
  let gamma = 1.0;
  if (histAfter.meanLuminance < 128 && histAfter.meanLuminance > 0) {
    gamma = Math.pow(128 / histAfter.meanLuminance, 0.4);
  } else if (histAfter.meanLuminance > 128) {
    gamma = Math.pow(128 / histAfter.meanLuminance, 0.4);
  }
  if (Math.abs(gamma - 1.0) > 0.05) {
    applyGamma(ctx, canvasWidth, canvasHeight, gamma);
  }

  // Step 5: Resize to max 1920px
  const resizedCanvas = resizeToMaxDimension(canvas, 1920);

  // Step 6: Export JPEG 0.85
  let blob;
  try {
    blob = await canvasToBlob(resizedCanvas, 'image/jpeg', 0.85);
  } catch (err) {
    console.error('Body photo export failed, uploading raw file:', err.message);
    blob = file;
  }

  return blob;
}

export { preprocessFacePhoto, preprocessBodyPhoto };
