#!/usr/bin/env python3
"""
Batch Face Blur for Women's Product Images

Processes women_merffe/*/front.jpg, detects model faces, replaces with
skin-tone fill, uploads to Cloudinary, writes manifest.

Usage:
    source venv/bin/activate
    python batch_blur_women.py

    # Single product:
    python batch_blur_women.py --product ASYMMETRIC_STRUCTURED_TOP
"""

import os
import sys
import json
import argparse
from pathlib import Path
from typing import Tuple, Optional, List

import numpy as np
from PIL import Image, ImageDraw
import mediapipe as mp
from mediapipe.tasks.python import vision
from mediapipe.tasks.python.core.base_options import BaseOptions

# ---------------------------------------------------------------------------
# CONFIG
# ---------------------------------------------------------------------------
WOMEN_DIR = Path(__file__).parent.parent / "women_merffe"
MANIFEST_PATH = Path(__file__).parent / "blur_manifest.json"
MODEL_PATH = Path(__file__).parent / "face_detection_full_range.tflite"
FACE_DETECTION_CONFIDENCE = 0.5
OUTPUT_FOLDER = "merfee/blurred_women"

# Box expansion ratios
EXPAND_TOP = 0.80
EXPAND_SIDE = 0.30
SHRINK_BOTTOM = 0.15
MIN_BOX_SIZE = 20

# Feather config
FEATHER_STEPS = 12
FEATHER_LIGHTEN_RATIO = 0.15  # percentage, not fixed value

# Detection resize (faster, less memory)
DETECTION_MAX_EDGE = 1024

# Skin tone sampling (inside tight box, lower cheeks)
SAMPLE_TOP_RATIO = 0.55
SAMPLE_BOTTOM_RATIO = 0.85
SAMPLE_LEFT_RATIO = 0.20
SAMPLE_RIGHT_RATIO = 0.80

# Fallback skin tones by image brightness (auto-detect)
FALLBACK_SKINS = {
    "light": (210, 180, 160),
    "medium": (180, 140, 110),
    "dark": (120, 90, 70),
}

# ---------------------------------------------------------------------------
# CLOUDINARY SETUP
# ---------------------------------------------------------------------------
def get_cloudinary():
    """Lazy import + config Cloudinary."""
    import cloudinary
    import cloudinary.uploader
    cloudinary.config(
        cloud_name=os.getenv("CLOUDINARY_NAME"),
        api_key=os.getenv("CLOUDINARY_API_KEY"),
        api_secret=os.getenv("CLOUDINARY_SECRET_KEY"),
    )
    return cloudinary


# ---------------------------------------------------------------------------
# FACE DETECTION
# ---------------------------------------------------------------------------
_face_detector = None


def get_detector():
    global _face_detector
    if _face_detector is None:
        base_options = BaseOptions(model_asset_path=str(MODEL_PATH))
        options = vision.FaceDetectorOptions(
            base_options=base_options,
            min_detection_confidence=FACE_DETECTION_CONFIDENCE,
        )
        _face_detector = vision.FaceDetector.create_from_options(options)
    return _face_detector


def detect_face(image: Image.Image) -> Optional[Tuple[int, int, int, int]]:
    """Detect single face. Returns (x, y, w, h) or None."""
    # Resize for faster detection
    img_w, img_h = image.size
    scale = 1.0
    if max(img_w, img_h) > DETECTION_MAX_EDGE:
        scale = DETECTION_MAX_EDGE / max(img_w, img_h)
        det_w = int(img_w * scale)
        det_h = int(img_h * scale)
        det_image = image.resize((det_w, det_h), Image.Resampling.LANCZOS)
    else:
        det_image = image

    detector = get_detector()
    img_array = np.array(det_image)
    mp_image = mp.Image(image_format=mp.ImageFormat.SRGB, data=img_array)
    results = detector.detect(mp_image)

    if not results.detections:
        return None

    detection = results.detections[0]
    bbox = detection.bounding_box
    dw, dh = det_image.size

    x = max(0, int(bbox.origin_x / scale))
    y = max(0, int(bbox.origin_y / scale))
    w = min(int(bbox.width / scale), img_w - x)
    h = min(int(bbox.height / scale), img_h - y)

    # Guard zero-area
    if w < MIN_BOX_SIZE or h < MIN_BOX_SIZE:
        return None

    return (x, y, w, h)


# ---------------------------------------------------------------------------
# BOX EXPANSION
# ---------------------------------------------------------------------------
def expand_face_box(image: Image.Image, tight_box):
    """Expand upward/sideways, shrink bottom."""
    x, y, w, h = tight_box
    img_w, img_h = image.size

    top_expand = int(h * EXPAND_TOP)
    side_expand = int(w * EXPAND_SIDE)
    bottom_shrink = int(h * SHRINK_BOTTOM)

    new_x = max(0, x - side_expand)
    new_y = max(0, y - top_expand)
    new_w = min(img_w - new_x, w + (side_expand * 2))
    new_h = min(img_h - new_y, top_expand + h - bottom_shrink)

    return (new_x, new_y, new_w, new_h)


# ---------------------------------------------------------------------------
# SKIN TONE SAMPLING (multivariate median)
# ---------------------------------------------------------------------------
def sample_skin_tone(image: Image.Image, tight_box):
    """Sample skin tone using true multivariate median."""
    x, y, w, h = tight_box

    sample_top = y + int(h * SAMPLE_TOP_RATIO)
    sample_bottom = y + int(h * SAMPLE_BOTTOM_RATIO)
    sample_left = x + int(w * SAMPLE_LEFT_RATIO)
    sample_right = x + int(w * SAMPLE_RIGHT_RATIO)

    sample_top = max(y, min(sample_top, y + h - 1))
    sample_bottom = max(sample_top + 1, min(sample_bottom, y + h))
    sample_left = max(x, min(sample_left, x + w - 1))
    sample_right = max(sample_left + 1, min(sample_right, x + w))

    cheek_crop = image.crop((sample_left, sample_top, sample_right, sample_bottom))
    cheek_array = np.array(cheek_crop)
    pixels = cheek_array.reshape(-1, 3)

    if pixels.shape[0] == 0:
        return auto_fallback_skin(image)

    # True multivariate median (per-pixel median, not per-channel)
    median = np.median(pixels, axis=0).astype(int)
    return tuple(median.tolist())


def auto_fallback_skin(image: Image.Image):
    """Pick fallback based on image brightness."""
    gray = image.convert("L")
    mean_brightness = np.mean(np.array(gray))
    if mean_brightness > 180:
        return FALLBACK_SKINS["light"]
    elif mean_brightness > 120:
        return FALLBACK_SKINS["medium"]
    return FALLBACK_SKINS["dark"]


# ---------------------------------------------------------------------------
# FILL WITH RADIAL ALPHA FEATHER
# ---------------------------------------------------------------------------
def fill_face_region(image: Image.Image, face_box, skin_color):
    """Fill face region with skin color + smooth radial feather."""
    x, y, w, h = face_box
    img_w, img_h = image.size

    # Create overlay with skin fill
    overlay = Image.new("RGBA", (img_w, img_h), (*skin_color, 255))
    mask = Image.new("L", (img_w, img_h), 0)
    draw = ImageDraw.Draw(mask)

    cx = x + w // 2
    cy = y + h // 2
    max_radius = max(w, h) // 2

    # Build radial alpha mask (smooth falloff)
    for step in range(FEATHER_STEPS, 0, -1):
        ratio = step / FEATHER_STEPS
        alpha = int(255 * ratio)
        radius = int(max_radius * ratio)
        rx1 = max(0, cx - radius)
        ry1 = max(0, cy - radius)
        rx2 = min(img_w, cx + radius)
        ry2 = min(img_h, cy + radius)
        if rx2 > rx1 and ry2 > ry1:
            draw.ellipse([rx1, ry1, rx2, ry2], fill=alpha)

    # Ensure full inner region is opaque
    padding = int(min(w, h) * 0.05)
    ix1 = max(0, x + padding)
    iy1 = max(0, y + padding)
    ix2 = min(img_w, x + w - padding)
    iy2 = min(img_h, y + h - padding)
    if ix2 > ix1 and iy2 > iy1:
        draw.ellipse([ix1, iy1, ix2, iy2], fill=255)

    # Composite
    result = image.convert("RGBA")
    result = Image.composite(overlay, result, mask)
    return result.convert("RGB")


# ---------------------------------------------------------------------------
# UPLOAD TO CLOUDINARY
# ---------------------------------------------------------------------------
def upload_to_cloudinary(image: Image.Image, public_id: str):
    """Upload image to Cloudinary. Returns secure_url."""
    cloudinary = get_cloudinary()
    import io
    buf = io.BytesIO()
    image.save(buf, format="JPEG", quality=95)
    buf.seek(0)

    result = cloudinary.uploader.upload(
        buf,
        folder=OUTPUT_FOLDER,
        public_id=public_id,
        overwrite=True,
        resource_type="image",
    )
    return result["secure_url"]


# ---------------------------------------------------------------------------
# PROCESS SINGLE PRODUCT
# ---------------------------------------------------------------------------
def process_product(product_dir: Path) -> dict:
    """Process one product folder. Returns manifest entry."""
    front_path = product_dir / "front.jpg"
    product_name = product_dir.name
    category = product_dir.parent.name

    print(f"  Processing: {category}/{product_name}")

    if not front_path.exists():
        print(f"    ⚠ front.jpg not found, skipping")
        return {"status": "missing", "url": None}

    try:
        image = Image.open(front_path).convert("RGB")
    except Exception as e:
        print(f"    ⚠ Failed to open image: {e}")
        return {"status": "error", "url": None}

    # Detect face
    tight_box = detect_face(image)
    if tight_box is None:
        print(f"    ⚠ No face detected, skipping")
        return {"status": "no_face", "url": None}

    # Expand box
    expanded = expand_face_box(image, tight_box)

    # Sample skin tone
    skin_color = sample_skin_tone(image, tight_box)
    print(f"    → Skin tone: RGB{skin_color}")

    # Fill
    result = fill_face_region(image, expanded, skin_color)

    # Upload
    try:
        url = upload_to_cloudinary(result, product_name)
        print(f"    ✓ Uploaded: {url}")
        return {"status": "blurred", "url": url, "skin_color": list(skin_color)}
    except Exception as e:
        print(f"    ⚠ Upload failed: {e}")
        return {"status": "upload_error", "url": None}


# ---------------------------------------------------------------------------
# MAIN
# ---------------------------------------------------------------------------
def main():
    parser = argparse.ArgumentParser(description="Batch blur women's product images")
    parser.add_argument("--product", type=str, help="Process single product by name")
    args = parser.parse_args()

    # Validate env
    if not os.getenv("CLOUDINARY_NAME"):
        print("ERROR: CLOUDINARY_NAME not set. Export it or add to backend/.env")
        sys.exit(1)

    # Collect products
    if args.product:
        product_dirs = [p for p in WOMEN_DIR.rglob(args.product) if p.is_dir()]
        if not product_dirs:
            print(f"Product '{args.product}' not found in {WOMEN_DIR}")
            sys.exit(1)
    else:
        product_dirs = sorted([p for p in WOMEN_DIR.iterdir() if p.is_dir()])
        # Recurse into category subdirs
        product_dirs = []
        for cat_dir in WOMEN_DIR.iterdir():
            if cat_dir.is_dir():
                product_dirs.extend(sorted([p for p in cat_dir.iterdir() if p.is_dir()]))

    total = len(product_dirs)
    print(f"\nBatch blur: {total} women's products")
    print(f"Source: {WOMEN_DIR}")
    print(f"Cloudinary folder: {OUTPUT_FOLDER}\n")

    manifest = {}
    blurred = 0
    skipped = 0
    errors = 0

    for i, product_dir in enumerate(product_dirs, 1):
        print(f"[{i:02d}/{total}]")
        result = process_product(product_dir)
        manifest[product_dir.name] = result

        if result["status"] == "blurred":
            blurred += 1
        elif result["status"] in ("no_face", "missing"):
            skipped += 1
        else:
            errors += 1

    # Write manifest
    with open(MANIFEST_PATH, "w") as f:
        json.dump(manifest, f, indent=2)

    print(f"\nDone. Blurred: {blurred}, Skipped: {skipped}, Errors: {errors}")
    print(f"Manifest: {MANIFEST_PATH}")


if __name__ == "__main__":
    main()
