import { useState, useEffect, useRef, useContext } from 'react';
import { toast } from 'react-toastify';
import { ShopContext } from '../context/ShopContext';
import { useAuth } from '../context/AuthContext';
import { useTryOn } from '../context/TryOnContext';
import { toProxyUrl } from '../utils/urlUtils';
import { preprocessFacePhoto, preprocessBodyPhoto } from '../utils/facePreprocess';

const API_BASE = import.meta.env.VITE_BACKEND_URL
  ? `${import.meta.env.VITE_BACKEND_URL}/api/tryon`
  : '/api/tryon';

const isValidVideoUrl = (url) => {
  if (!url) return false;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
};

const compressImage = (file, maxSizeMB = 10, maxWidth = 1920) => {
  return new Promise((resolve) => {
    const img = new Image();
    const objectUrl = URL.createObjectURL(file);
    img.src = objectUrl;

    img.onload = () => {
      URL.revokeObjectURL(objectUrl);

      let width = img.width;
      let height = img.height;

      if (width > maxWidth) {
        height = Math.round((height * maxWidth) / width);
        width = maxWidth;
      }

      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(img, 0, 0, width, height);

      const doCompress = (quality) => {
        canvas.toBlob(
          (blob) => {
            if (!blob || blob.size === 0) {
              resolve(file);
              return;
            }
            const sizeMB = blob.size / (1024 * 1024);
            if (sizeMB <= maxSizeMB) {
              resolve(new File([blob], file.name.replace(/\.\w+$/, '.jpg'), {
                type: 'image/jpeg',
                lastModified: Date.now()
              }));
            } else if (quality > 0.3) {
              doCompress(quality - 0.2);
            } else {
              resolve(file);
            }
          },
          'image/jpeg',
          quality
        );
      };

      doCompress(0.85);
    };

    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(file);
    };
  });
};

const VirtualTryOn = ({ product, onClose, onMinimize, isMinimized }) => {
  const { products } = useContext(ShopContext);
  const { user, token, logout } = useAuth();
  const { updateGeneration } = useTryOn();
  const isWomenProduct = product?.gender === 'women';
  // Session
  const [sessionId] = useState(() => `sess_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`);

  // Screen: 1=upload, 2=measurements, 3=confirm, 4=results, 5=checkout
  const [screen, setScreen] = useState(1);

  // Photos (local only until user confirms)
  const [facePhoto, setFacePhoto] = useState(null);
  const [bodyPhoto, setBodyPhoto] = useState(null);
  const [facePreview, setFacePreview] = useState(null);
  const [bodyPreview, setBodyPreview] = useState(null);
  const [faceSkinTone, setFaceSkinTone] = useState(null);

  // MediaPipe
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [analysisDone, setAnalysisDone] = useState(false);

  // Measurements (pre-filled by MediaPipe, user can edit)
  const [measurements, setMeasurements] = useState({
    height: '',
    gender: isWomenProduct ? 'female' : 'male',
    bodyType: 'regular',
    skinTone: 'medium',
    selectedSize: 'M'
  });

  // Companion garment (optional second garment)
  const [companionProduct, setCompanionProduct] = useState(null);
  const [companionSize, setCompanionSize] = useState('M');
  const [showCompanionPicker, setShowCompanionPicker] = useState(false);

  // Server-side state (after WF1)
  const [fitResult, setFitResult] = useState(null);
  const [companionFitResult, setCompanionFitResult] = useState(null);

  // Image generation
  const [imageJobId, setImageJobId] = useState(null);
  const [imageUrl, setImageUrl] = useState(null);
  const [imageStatus, setImageStatus] = useState(null);
  const [stylingTip, setStylingTip] = useState(null);
  const [imageProgress, setImageProgress] = useState(0);
  const [imageProgressText, setImageProgressText] = useState('');

  // Video generation (user-triggered)
  const [videoJobId, setVideoJobId] = useState(null);
  const [videoUrl, setVideoUrl] = useState(null);
  const [videoProgress, setVideoProgress] = useState(0);
  const [videoProgressText, setVideoProgressText] = useState('');
  const [videoPlaying, setVideoPlaying] = useState(false);

  // Loading states
  const [, setIsGenerating] = useState(false);
  const [, setIsGeneratingVideo] = useState(false);

  // Polling refs
  const imagePollRef = useRef(null);
  const videoPollRef = useRef(null);
  const tipPollRef = useRef(null);
  const videoRef = useRef(null);

  // Cleanup
  useEffect(() => {
    return () => {
      if (imagePollRef.current) clearInterval(imagePollRef.current);
      if (videoPollRef.current) clearInterval(videoPollRef.current);
      if (tipPollRef.current) clearInterval(tipPollRef.current);
    };
  }, []);

  useEffect(() => {
    return () => {
      if (facePreview) URL.revokeObjectURL(facePreview);
    };
  }, [facePreview]);

  useEffect(() => {
    return () => {
      if (bodyPreview) URL.revokeObjectURL(bodyPreview);
    };
  }, [bodyPreview]);

  // Debug video URL changes
  useEffect(() => {
    if (videoUrl) {
      console.log('Video URL changed:', videoUrl)
      console.log('Video URL type:', typeof videoUrl)
      console.log('Video URL length:', videoUrl.length)
      console.log('Video URL starts with:', videoUrl.substring(0, 50))
      
      // Check if URL is valid
      try {
        const url = new URL(videoUrl)
        console.log('URL is valid, protocol:', url.protocol, 'hostname:', url.hostname)
      } catch (e) {
        console.error('Invalid video URL format:', e.message)
      }
    }
  }, [videoUrl])

  // ==========================================================================
  // FETCH WITH RETRY
  // ==========================================================================
  const fetchWithRetry = async (url, options = {}, retries = 3) => {
    for (let i = 0; i < retries; i++) {
      try {
        const res = await fetch(url, options);
        if (res.status === 401) {
          logout();
          toast.error('Session expired. Please login again.');
          onClose();
          throw new Error('Unauthorized');
        }
        if (res.status === 413) {
          toast.error('Image too large. Please try a smaller photo.');
          throw new Error('Payload too large');
        }
        if (!res.ok) {
          const text = await res.text().catch(() => '');
          throw new Error(`HTTP ${res.status}: ${text.substring(0, 100)}`);
        }
        const text = await res.text();
        if (!text || !text.trim()) {
          if (i === retries - 1) {
            toast.error('Server returned empty response. Please try again.');
            throw new Error('Empty response from server');
          }
          await new Promise(r => setTimeout(r, 1000 * Math.pow(2, i)));
          continue;
        }
        try {
          return JSON.parse(text);
        } catch {
          throw new Error('Invalid response from server');
        }
      } catch (err) {
        if (err.message === 'Unauthorized' || err.message === 'Payload too large') throw err;
        if (i === retries - 1) throw err;
        await new Promise(r => setTimeout(r, 1000 * Math.pow(2, i)));
      }
    }
  };

  // ==========================================================================
  // MEDIAPIPE POSE — runs locally, zero API cost
  // ==========================================================================
  let poseLandmarkerInstance = null;

  const getPoseLandmarker = async () => {
    if (poseLandmarkerInstance) return poseLandmarkerInstance;

    const vision = await import('https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/+esm');
    const { PoseLandmarker, FilesetResolver } = vision;

    const filesetResolver = await FilesetResolver.forVisionTasks(
      'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm'
    );

    poseLandmarkerInstance = await PoseLandmarker.createFromOptions(filesetResolver, {
      baseOptions: {
        modelAssetPath: 'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task',
        delegate: 'CPU'
      },
      runningMode: 'IMAGE',
      numPoses: 1
    });

    return poseLandmarkerInstance;
  };

  const analyzeBody = async (imageBlob) => {
    try {
      const bitmap = await createImageBitmap(imageBlob);
      const canvas = document.createElement('canvas');
      canvas.width = bitmap.width;
      canvas.height = bitmap.height;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(bitmap, 0, 0);

      const poseLandmarker = await getPoseLandmarker();
      const result = poseLandmarker.detect(canvas);
      bitmap.close();

      if (!result.landmarks || !result.landmarks[0] || result.landmarks[0].length < 15) {
        throw new Error('Could not detect body pose in this photo');
      }

      const lm = result.landmarks[0];

      const shoulderW = Math.abs(lm[11].x - lm[12].x);
      const hipW = Math.abs(lm[23].x - lm[24].x);
      const ratio = hipW / shoulderW;

      let bodyType = 'regular';
      if (ratio > 1.1) bodyType = 'slim';
      else if (ratio > 0.95 && ratio <= 1.1) bodyType = 'regular';
      else if (ratio > 0.85 && ratio <= 0.95) bodyType = 'athletic';
      else if (ratio <= 0.85) bodyType = 'broad';

      const cx = Math.round(canvas.width * 0.5);
      const cy = Math.round(canvas.height * 0.15);
      const sz = 20;
      const imgData = ctx.getImageData(
        Math.max(0, Math.min(cx - sz / 2, canvas.width - sz)),
        Math.max(0, Math.min(cy - sz / 2, canvas.height - sz)),
        Math.min(sz, canvas.width),
        Math.min(sz, canvas.height)
      ).data;
      let r = 0, g = 0, b = 0;
      const pixelCount = imgData.length / 4;
      for (let i = 0; i < imgData.length; i += 4) { r += imgData[i]; g += imgData[i + 1]; b += imgData[i + 2]; }
      const brightness = (r / pixelCount + g / pixelCount + b / pixelCount) / 3;
      let skinTone = 'medium';
      if (brightness < 80) skinTone = 'dark';
      else if (brightness < 120) skinTone = 'brown';
      else if (brightness < 160) skinTone = 'olive';
      else if (brightness < 200) skinTone = 'medium';
      else skinTone = 'fair';

      return { bodyType, skinTone, ratio, landmarks: lm.length };
    } catch (err) {
      console.error('MediaPipe analysis error:', err);
      throw err;
    }
  };

  // ==========================================================================
  // FILE HANDLERS
  // ==========================================================================
  const handleFile = async (file, type) => {
    if (!file) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      toast.error('Please upload JPEG, PNG or WebP');
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      toast.error('Image must be under 10MB');
      return;
    }

    if (type === 'face') {
      try {
        const { blob, skinTone } = await preprocessFacePhoto(file);
        const preprocessedFile = new File([blob], 'face.jpg', { type: 'image/jpeg' });
        if (facePreview) URL.revokeObjectURL(facePreview);
        setFacePhoto(preprocessedFile);
        setFacePreview(URL.createObjectURL(preprocessedFile));
        setFaceSkinTone(skinTone);
      } catch (err) {
        console.warn('Face preprocessing failed, using compressed file:', err.message);
        const compressed = await compressImage(file, 8, 1920);
        if (facePreview) URL.revokeObjectURL(facePreview);
        setFacePhoto(compressed);
        setFacePreview(URL.createObjectURL(compressed));
      }
    } else {
      try {
        const blob = await preprocessBodyPhoto(file);
        const preprocessedFile = new File([blob], 'body.jpg', { type: 'image/jpeg' });
        if (bodyPreview) URL.revokeObjectURL(bodyPreview);
        setBodyPhoto(preprocessedFile);
        setBodyPreview(URL.createObjectURL(preprocessedFile));
      } catch (err) {
        console.warn('Body preprocessing failed, using compressed file:', err.message);
        const compressed = await compressImage(file, 8, 1920);
        if (bodyPreview) URL.revokeObjectURL(bodyPreview);
        setBodyPhoto(compressed);
        setBodyPreview(URL.createObjectURL(compressed));
      }

      setIsAnalyzing(true);
      setAnalysisDone(false);
      try {
        const analysis = await analyzeBody(bodyPhoto || file);
        setMeasurements(prev => ({
          ...prev,
          bodyType: analysis.bodyType,
          skinTone: analysis.skinTone
        }));
        setAnalysisDone(true);
        toast.success('Body analysis complete');
      } catch (err) {
        console.warn('MediaPipe failed, using defaults:', err.message);
        setAnalysisDone(true);
      } finally {
        setIsAnalyzing(false);
      }
    }
  };

  const clearPhoto = (type) => {
    if (type === 'face') {
      if (facePreview) URL.revokeObjectURL(facePreview);
      setFacePhoto(null);
      setFacePreview(null);
    } else {
      if (bodyPreview) URL.revokeObjectURL(bodyPreview);
      setBodyPhoto(null);
      setBodyPreview(null);
      setAnalysisDone(false);
    }
  };

  // ==========================================================================
  // FIT CALCULATION
  // ==========================================================================
  const calcFit = (selectedSize = null) => {
    if (!measurements.height) return null;
    const h = parseInt(measurements.height);
    const gender = measurements.gender;
    const bodyType = measurements.bodyType;
    const chart = product.size_chart || { S: {}, M: {}, L: {}, XL: {} };

    const base = gender === 'male'
      ? { chest: 96, waist: 84 }
      : { chest: 88, waist: 72 };

    const refHeight = gender === 'male' ? 175 : 160;
    const scale = h / refHeight;
    let bodyChest = base.chest * scale;

    if (bodyType === 'slim') bodyChest *= 0.92;
    if (bodyType === 'regular') bodyChest *= 1.0;
    if (bodyType === 'athletic') bodyChest *= 1.05;
    if (bodyType === 'broad') bodyChest *= 1.10;

    if (selectedSize) {
      const g = chart[selectedSize] || {};
      const garmentChest = (g.chest_flat || g.waist || 57) * 2;
      const fitRatio = (garmentChest - bodyChest) / bodyChest;

      let label = 'Ideal', eligible = true;
      if (fitRatio < 0.05) { label = 'Too Tight'; eligible = false; }
      else label = 'Ideal';

      const comfort = Math.max(0, Math.min(100, fitRatio * 400));
      return { recommendedSize: selectedSize, fitRatio, fitLabel: label, comfortScore: comfort, generateEligible: eligible };
    }

    let best = 'M', bestR = 0, bestDist = 999;
    ['S', 'M', 'L', 'XL'].forEach(s => {
      const g = chart[s] || {};
      const garmentChest = (g.chest_flat || g.waist || 57) * 2;
      const r = (garmentChest - bodyChest) / bodyChest;
      const dist = Math.abs(r - 0.15);
      if (dist < bestDist) { bestDist = dist; bestR = r; best = s; }
    });

    let label = 'Ideal', eligible = true;
    if (bestR < 0.05) { label = 'Too Tight'; eligible = false; }
    else label = 'Ideal';

    const comfort = Math.max(0, Math.min(100, bestR * 400));
    return { recommendedSize: best, fitRatio: bestR, fitLabel: label, comfortScore: comfort, generateEligible: eligible };
  };

  // ==========================================================================
  // GENERATE — WF1, WF2, WF3 sequential
  // ==========================================================================
  const handleGenerate = async () => {
    setScreen(4);
    setIsGenerating(true);
    setImageProgressText('Uploading your photos...');
    setImageProgress(5);
    updateGeneration('generating', { progress: 5, text: 'Uploading your photos...' });

    try {
      // WF1 — Upload photos
      const formData = new FormData();
      formData.append('face_photo', facePhoto, 'face.jpg');
      formData.append('body_photo', bodyPhoto, 'body.jpg');
      formData.append('shopify_customer_id', user?.shopify_customer_id || '');
      formData.append('force_new', 'true');

      const wf1 = await fetchWithRetry(`${API_BASE}/upload`, {
        method: 'POST',
        headers: { token },
        body: formData
      });

      setImageProgressText('Calculating your fit...');
      setImageProgress(15);

      // WF2 — Fit engine
      const fit = fitResult || calcFit();
      if (!fitResult) setFitResult(fit);

      const wf2Payload = {
        shopify_customer_id: user?.shopify_customer_id || '',
        session_id: wf1.session_id || sessionId,
        confirmed_height: parseInt(measurements.height),
        body_type: measurements.bodyType,
        gender: measurements.gender,
        skin_tone: faceSkinTone || measurements.skinTone,
        product_id: product.shopify_id,
        companion_id: companionProduct ? companionProduct.shopify_id : null,
        selected_size: fit?.recommendedSize,
        selected_companion_size: companionSize,
        chest: null,
        waist: null,
        hip: null,
        category: isWomenProduct ? 'women' : undefined
      };

      setFitResult(fit);

      let wf2Result = null;
      try {
        wf2Result = await fetchWithRetry(`${API_BASE}/fit`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', token },
          body: JSON.stringify(wf2Payload)
        });
        setFitResult({
          ...fit,
          recommendedSize: wf2Result.main?.recommended_size || fit?.recommendedSize,
          fitLabel: wf2Result.main?.fit_label || fit?.fitLabel,
          comfortScore: wf2Result.main?.comfort_score || fit?.comfortScore,
          generateEligible: wf2Result.generate_eligible ?? fit?.generateEligible
        });
        if (wf2Result.companion) {
          setCompanionFitResult({
            recommendedSize: wf2Result.companion.recommended_size,
            fitLabel: wf2Result.companion.fit_label,
            comfortScore: wf2Result.companion.comfort_score
          });
        }
      } catch {
        // Use local fit if WF2 fails
      }

      setImageProgressText('Starting generation...');
      setImageProgress(25);

      // WF3 — Start image job
      const fitToSend = wf2Result || fit
      const fitWithMeta = fitToSend && !fitToSend.prompt_variables
        ? {
            ...fitToSend,
            prompt_variables: {
              product_title: product.name,
              fabric_type: product.fabric_type,
              aesthetic: product.aesthetic,
              body_type: measurements.bodyType,
              gender: measurements.gender,
              skin_tone: faceSkinTone || measurements.skinTone,
              height: parseInt(measurements.height),
              size: fitToSend?.recommendedSize || 'M',
              fit_label: fitToSend?.fitLabel || 'Ideal',
              companion_title: companionProduct?.name || '',
              companion_fabric: companionProduct?.fabric_type || ''
            },
            main: {
              recommended_size: fitToSend?.recommendedSize || 'M',
              fit_label: fitToSend?.fitLabel || 'Ideal',
              comfort_score: fitToSend?.comfortScore ?? 0
            },
            companion_name: companionProduct?.name || null,
            companion_size: companionSize
          }
        : fitToSend

      const wf3Payload = {
        shopify_customer_id: user?.shopify_customer_id || '',
        session_id: wf1.session_id || sessionId,
        product_id: product.shopify_id,
        companion_id: companionProduct ? companionProduct.shopify_id : null,
        face_url: wf1.face_url,
        body_url: wf1.body_url,
        fit_result: fitWithMeta,
        category: isWomenProduct ? 'women' : undefined,
        blurred_garment_url: product.blurred_front_image_url || null,
        blurred_companion_url: companionProduct?.blurred_front_image_url || null
      };

      const wf3 = await fetchWithRetry(`${API_BASE}/start-image`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', token },
        body: JSON.stringify(wf3Payload)
      });

      setImageJobId(wf3.job_id);
      startImagePolling(wf3.job_id);

    } catch (error) {
      if (error.message === 'Unauthorized') return;
      console.error('Generation error:', error);
      toast.error('Failed to start generation. Please try again.');
      setImageProgressText('Generation failed');
      setIsGenerating(false);
    }
  };

  // ==========================================================================
  // WF6 — IMAGE POLLING
  // ==========================================================================
  const startImagePolling = (jobId) => {
    let attempts = 0;
    imagePollRef.current = setInterval(async () => {
      attempts++;
      try {
        const data = await fetchWithRetry(
          `${API_BASE}/image/status?job_id=${jobId}`,
          { headers: { token } }
        );
        setImageStatus(data.status);

        if (data.status === 'image_ready') {
          clearInterval(imagePollRef.current);
          setImageUrl(data.image_url);
          setImageProgress(100);
          setImageProgressText('Your look is ready!');
          setIsGenerating(false);
          updateGeneration('completed', { imageUrl: data.image_url, progress: 100, text: 'Your look is ready!' });
          toast.success('Image generated!');
        } else if (data.status === 'failed') {
          clearInterval(imagePollRef.current);
          setImageProgressText('Generation failed. Try again.');
          setIsGenerating(false);
          updateGeneration('failed', { text: 'Generation failed. Try again.' });
          toast.error('Generation failed');
        } else if (data.status === 'processing') {
          updateGeneration('generating', { progress: Math.min(25 + attempts * 3, 95), text: 'Processing...' });
        } else if (attempts >= 60) {
          clearInterval(imagePollRef.current);
          setImageProgressText('Timeout. Please try again.');
          setIsGenerating(false);
          updateGeneration('failed', { text: 'Timeout. Please try again.' });
        } else {
          const elapsed = attempts * 3;
          let progressText = 'Preparing your photos...';
          let progress = 25 + elapsed;
          if (elapsed >= 5) { progressText = 'Placing the garment on you...'; progress = 35 + elapsed; }
          if (elapsed >= 15) { progressText = 'Adding finishing touches...'; progress = 55 + elapsed; }
          if (elapsed >= 25) { progressText = 'Almost there...'; progress = 80 + Math.min(elapsed - 25, 15); }
          setImageProgressText(progressText);
          setImageProgress(progress);
          updateGeneration('generating', { progress, text: progressText });
        }
      } catch (err) {
        if (err.message !== 'Unauthorized') console.error('Image poll error:', err);
      }
    }, 3000);
  };

  // ==========================================================================
  // STYLING TIP POLLING (separate loop, starts after image_ready)
  // ==========================================================================
  useEffect(() => {
    if (!imageJobId || stylingTip) return;
    if (imageStatus !== 'image_ready') return;

    tipPollRef.current = setInterval(async () => {
      try {
        const res = await fetch(`${API_BASE}/image/status?job_id=${imageJobId}`, {
          headers: { token }
        });
        const data = await res.json();
        if (data.styling_tip) {
          setStylingTip(data.styling_tip);
          clearInterval(tipPollRef.current);
        }
      } catch (err) {
        console.error('Styling tip poll error:', err);
      }
    }, 3000);

    return () => {
      if (tipPollRef.current) clearInterval(tipPollRef.current);
    };
  }, [imageJobId, imageStatus, stylingTip, token]);

  // ==========================================================================
  // TOGGLE VIDEO PLAY/PAUSE
  // ==========================================================================
  const toggleVideo = () => {
    if (!videoRef.current || !videoUrl) return;
    if (videoPlaying) {
      videoRef.current.pause();
    } else {
      videoRef.current.play().catch(err => {
        console.error('Video play error:', err);
        toast.error('Failed to play video');
      });
    }
  };

  // ==========================================================================
  // WF7 — START VIDEO (user clicks button)
  // ==========================================================================
  const handleGenerateVideo = async () => {
    setIsGeneratingVideo(true);
    setVideoProgressText('Starting your video...');
    setVideoProgress(5);

    try {
      const wf7Payload = {
        shopify_customer_id: user?.shopify_customer_id || '',
        image_job_id: imageJobId,
        product_id: product.shopify_id,
        fit_result: fitResult
      };

      const data = await fetchWithRetry(`${API_BASE}/start-video`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', token },
        body: JSON.stringify(wf7Payload)
      });
      setVideoJobId(data.job_id);
      startVideoPolling(data.job_id);
    } catch (err) {
      if (err.message !== 'Unauthorized') {
        toast.error('Failed to start video generation');
        setVideoProgressText('Video generation failed');
        setIsGeneratingVideo(false);
      }
    }
  };

  // ==========================================================================
  // WF9 — VIDEO POLLING
  // ==========================================================================
  const startVideoPolling = (jobId) => {
    let attempts = 0;
    let readyWithoutUrlCount = 0;
    videoPollRef.current = setInterval(async () => {
      attempts++;
      try {
        const data = await fetchWithRetry(
          `${API_BASE}/video/status?job_id=${jobId}`,
          { headers: { token } }
        );
        console.log('[Video Poll]', attempts, JSON.stringify(data));
        console.log('[Video Poll] status:', data.status, 'video_url:', data.video_url);
        if (data.status === 'video_ready') {
          if (data.video_url && isValidVideoUrl(data.video_url)) {
            clearInterval(videoPollRef.current);
            console.log('[Video Poll] Setting videoUrl to:', data.video_url);
            setVideoUrl(data.video_url);
            setVideoProgress(100);
            setVideoProgressText('Video ready!');
            setIsGeneratingVideo(false);
            updateGeneration('completed', { videoUrl: data.video_url, progress: 100, text: 'Video ready!' });
            toast.success('Video generated!');
          } else if (data.video_url) {
            readyWithoutUrlCount++;
            console.log(`[Video Poll] video_ready but invalid video_url (${readyWithoutUrlCount}/3):`, data.video_url);
            if (readyWithoutUrlCount >= 3) {
              clearInterval(videoPollRef.current);
              setVideoProgressText('Video generated but URL is invalid. Please try again.');
              setIsGeneratingVideo(false);
              toast.error('Video URL is invalid. Please try generating again.');
            }
          } else {
            readyWithoutUrlCount++;
            console.log(`[Video Poll] video_ready but no video_url yet (${readyWithoutUrlCount}/3)`);
            if (readyWithoutUrlCount >= 3) {
              clearInterval(videoPollRef.current);
              setVideoProgressText('Video ready but URL missing. Please try again.');
              setIsGeneratingVideo(false);
              toast.error('Video URL not available. Please try generating again.');
            }
          }
        } else if (data.status === 'failed') {
          clearInterval(videoPollRef.current);
          setVideoProgressText('Video failed. Your image is still available.');
          setIsGeneratingVideo(false);
        } else if (data.status === 'processing' || data.status === 'pending') {
          const elapsed = attempts * 5;
          if (elapsed < 15) { setVideoProgressText('Starting your video...'); setVideoProgress(5 + elapsed); }
          else if (elapsed < 45) { setVideoProgressText('Generating your video...'); setVideoProgress(20 + elapsed); }
          else { setVideoProgressText('Finalising your video...'); setVideoProgress(60 + Math.min(elapsed - 45, 35)); }
        } else if (attempts >= 120) {
          clearInterval(videoPollRef.current);
          setVideoProgressText('Video timeout. Your image is still available.');
          setIsGeneratingVideo(false);
        }
      } catch (err) {
        if (err.message !== 'Unauthorized') console.error('Video poll error:', err);
      }
    }, 5000);
  };

  // ==========================================================================
  // UPLOAD ZONE
  // ==========================================================================
  const UploadZone = ({ type, preview, label }) => (
    <div className="relative">
      <div
        onClick={() => document.getElementById(`${type}-input`).click()}
        className={`border rounded-sm p-4 sm:p-6 text-center cursor-pointer transition-all duration-300 min-h-[180px] sm:min-h-[220px] flex items-center justify-center ${preview ? 'border-gray-800 bg-white' : 'border-gray-300 bg-gray-50 hover:border-gray-600 hover:bg-white'}`}
      >
        {preview ? (
          <img src={preview} alt={label} className="w-full h-auto max-h-[180px] sm:max-h-[220px] object-contain" />
        ) : (
          <div className="py-8 sm:py-10">
            <p className="text-xs tracking-[0.3em] uppercase text-gray-400 mb-3">{label}</p>
            <p className="text-[10px] tracking-widest uppercase text-gray-300">Click to upload</p>
          </div>
        )}
      </div>
      {preview && (
        <button
          onClick={(e) => { e.stopPropagation(); clearPhoto(type); }}
          className="absolute top-2 right-2 sm:top-3 sm:right-3 w-7 h-7 sm:w-8 sm:h-8 bg-black text-white rounded-full text-xs flex items-center justify-center hover:bg-gray-800 transition"
        >
          ✕
        </button>
      )}
      <input
        id={`${type}-input`}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        className="hidden"
        onChange={(e) => e.target.files[0] && handleFile(e.target.files[0], type)}
      />
    </div>
  );

  // ==========================================================================
  // SCREEN 1: Upload Photos
  // ==========================================================================
  const renderScreen1 = () => (
    <div className="p-5 sm:p-10">
      <p className="text-[9px] sm:text-[10px] tracking-[0.3em] sm:tracking-[0.4em] uppercase text-gray-400 mb-2">Step 01</p>
      <h2 className="font-serif text-2xl sm:text-3xl tracking-wide mb-2 text-gray-900">Upload Photos</h2>
      <p className="text-xs sm:text-sm text-gray-400 mb-6 sm:mb-10 leading-relaxed">Your photos are analyzed locally on your device.</p>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 sm:gap-6 mb-6 sm:mb-10">
        <UploadZone type="face" preview={facePreview} label="Face Photo" />
        <UploadZone type="body" preview={bodyPreview} label="Full Body Photo" />
      </div>

      {isAnalyzing && (
        <div className="text-center mb-6 py-4 bg-gray-50">
          <div className="inline-block animate-spin rounded-full h-5 w-5 border border-gray-400 border-t-transparent mb-2"></div>
          <p className="text-xs tracking-widest uppercase text-gray-400">Analyzing your body...</p>
        </div>
      )}

      {analysisDone && (
        <p className="text-xs tracking-widest uppercase text-gray-600 text-center mb-6 py-3 bg-gray-50">Analysis complete</p>
      )}

      <button
        onClick={() => setScreen(2)}
        disabled={!facePhoto || !bodyPhoto || isAnalyzing}
        className="w-full bg-black text-white py-4 text-xs tracking-[0.3em] uppercase font-medium hover:bg-gray-900 disabled:bg-gray-200 disabled:text-gray-400 disabled:cursor-not-allowed transition-all duration-300"
      >
        Continue
      </button>
    </div>
  );

  // ==========================================================================
  // SCREEN 2: Measurements
  // ==========================================================================
  const renderScreen2 = () => (
    <div className="p-5 sm:p-10">
      <p className="text-[9px] sm:text-[10px] tracking-[0.3em] sm:tracking-[0.4em] uppercase text-gray-400 mb-2">Step 02</p>
      <h2 className="font-serif text-2xl sm:text-3xl tracking-wide mb-2 text-gray-900">Your Details</h2>
      <p className="text-xs sm:text-sm text-gray-400 mb-6 sm:mb-10 leading-relaxed">Review measurements and select your size.</p>

      <div className="space-y-6 sm:space-y-8 mb-8 sm:mb-10">
        <div>
          <label className="block text-[10px] tracking-[0.3em] uppercase text-gray-400 mb-3">Height (cm)</label>
          <input
            type="number"
            value={measurements.height}
            onChange={(e) => setMeasurements({ ...measurements, height: e.target.value })}
            className="w-full border border-gray-300 rounded-sm px-5 py-4 text-sm tracking-wide focus:border-gray-800 focus:outline-none transition"
            min="140" max="220" placeholder="175"
          />
        </div>

        {!isWomenProduct && (
          <div>
            <label className="block text-[10px] tracking-[0.3em] uppercase text-gray-400 mb-3">Gender</label>
            <div className="flex gap-3">
              {['male', 'female'].map(g => (
                <button key={g}
                  onClick={() => setMeasurements({ ...measurements, gender: g })}
                  className={`flex-1 py-4 rounded-sm text-xs tracking-[0.2em] uppercase transition ${measurements.gender === g ? 'bg-black text-white' : 'bg-white text-gray-600 border border-gray-300 hover:border-gray-600'}`}
                >{g}</button>
              ))}
            </div>
          </div>
        )}

        <div>
          <label className="block text-[10px] tracking-[0.3em] uppercase text-gray-400 mb-3">Body Type</label>
          <div className="grid grid-cols-4 gap-3">
            {['slim', 'regular', 'athletic', 'broad'].map(bt => (
              <button key={bt}
                onClick={() => setMeasurements({ ...measurements, bodyType: bt })}
                className={`py-4 rounded-sm text-[10px] tracking-[0.15em] uppercase transition ${measurements.bodyType === bt ? 'bg-black text-white' : 'bg-white text-gray-600 border border-gray-300 hover:border-gray-600'}`}
              >{bt}</button>
            ))}
          </div>
        </div>

        <div>
          <label className="block text-[10px] tracking-[0.3em] uppercase text-gray-400 mb-3">Skin Tone</label>
          <div className="flex gap-3">
            {['fair', 'medium', 'olive', 'brown', 'dark'].map(st => (
              <button key={st}
                onClick={() => setMeasurements({ ...measurements, skinTone: st })}
                className={`flex-1 py-4 rounded-sm text-[10px] tracking-[0.15em] uppercase transition ${measurements.skinTone === st ? 'bg-black text-white' : 'bg-white text-gray-600 border border-gray-300 hover:border-gray-600'}`}
              >{st}</button>
            ))}
          </div>
        </div>

        <div>
          <label className="block text-[10px] tracking-[0.3em] uppercase text-gray-400 mb-3">Select Your Size</label>
          <div className="grid grid-cols-4 gap-3">
            {['S', 'M', 'L', 'XL'].map(sz => (
              <button key={sz}
                onClick={() => setMeasurements({ ...measurements, selectedSize: sz })}
                className={`py-5 rounded-sm text-lg font-serif tracking-wider transition ${measurements.selectedSize === sz ? 'bg-black text-white' : 'bg-white text-gray-700 border border-gray-300 hover:border-gray-600'}`}
              >{sz}</button>
            ))}
          </div>
        </div>
      </div>

      <div className="flex gap-4">
        <button onClick={() => setScreen(1)} className="flex-1 bg-white text-gray-700 py-4 text-xs tracking-[0.3em] uppercase border border-gray-300 hover:bg-gray-50 transition">Back</button>
        <button onClick={() => {
          const fit = calcFit(measurements.selectedSize);
          setFitResult(fit);
          setScreen(3);
        }} disabled={!measurements.height || !measurements.selectedSize} className="flex-1 bg-black text-white py-4 text-xs tracking-[0.3em] uppercase font-medium hover:bg-gray-900 disabled:bg-gray-200 disabled:text-gray-400 disabled:cursor-not-allowed transition">Continue</button>
      </div>
    </div>
  );

  // ==========================================================================
  // SCREEN 3: Confirm & Generate
  // ==========================================================================
  const renderScreen3 = () => {
    const fit = fitResult || calcFit(measurements?.selectedSize);

    const companionOptions = products.filter(p =>
      p._id !== product._id &&
      p.category !== product.category
    ).slice(0, 8);

    return (
      <div className="p-5 sm:p-10">
        <p className="text-[9px] sm:text-[10px] tracking-[0.3em] sm:tracking-[0.4em] uppercase text-gray-400 mb-2">Step 03</p>
        <h2 className="font-serif text-2xl sm:text-3xl tracking-wide mb-2 text-gray-900">Confirm</h2>
        <p className="text-xs sm:text-sm text-gray-400 mb-6 sm:mb-8 leading-relaxed">Your photos will be uploaded and processed.</p>

        <div className="flex flex-col sm:flex-row gap-4 sm:gap-6 mb-4 p-4 sm:p-6 bg-gray-50">
          <img src={product.image[0]} alt={product.name} className="w-full sm:w-24 h-32 sm:h-32 object-cover" />
          <div className="flex-1">
            <p className="text-[10px] tracking-[0.3em] uppercase text-gray-400 mb-1">Main Garment</p>
            <p className="font-serif text-lg text-gray-900 mb-1">{product.name}</p>
            <p className="text-xs tracking-widest uppercase text-gray-400 mb-3">Size: {fit?.recommendedSize || 'M'}</p>
            <span className={`text-[10px] tracking-widest uppercase px-3 py-1 ${fit?.generateEligible !== false ? 'bg-gray-800 text-white' : 'bg-gray-200 text-gray-600'}`}>
              {fit?.fitLabel || 'Ideal'}
            </span>
          </div>
        </div>

        {!isWomenProduct && (
          <div className="mb-6 sm:mb-8">
            {companionProduct ? (
              <div className="flex flex-col sm:flex-row gap-4 sm:gap-6 p-4 sm:p-6 bg-gray-50 relative">
                <img src={companionProduct.image[0]} alt={companionProduct.name} className="w-full sm:w-24 h-32 sm:h-32 object-cover" />
                <div className="flex-1">
                  <p className="text-[10px] tracking-[0.3em] uppercase text-gray-400 mb-1">Paired With</p>
                  <p className="font-serif text-lg text-gray-900 mb-1">{companionProduct.name}</p>
                  <div className="flex gap-3 mb-3">
                    {['S', 'M', 'L', 'XL'].map(sz => (
                      <button key={sz}
                        onClick={() => setCompanionSize(sz)}
                        className={`w-10 h-10 text-xs tracking-wider ${companionSize === sz ? 'bg-black text-white' : 'bg-white text-gray-600 border border-gray-300'}`}
                      >{sz}</button>
                    ))}
                  </div>
                  {companionFitResult && (
                    <span className="text-[10px] tracking-widest uppercase px-3 py-1 bg-gray-800 text-white">
                      {companionFitResult.fitLabel || 'Ideal'}
                    </span>
                  )}
                </div>
                <button
                  onClick={() => { setCompanionProduct(null); setCompanionFitResult(null); }}
                  className="absolute top-3 right-3 w-7 h-7 bg-gray-300 text-gray-600 rounded-full text-xs flex items-center justify-center hover:bg-gray-400"
                >✕</button>
              </div>
            ) : (
              <div>
                {!showCompanionPicker ? (
                  <button
                    onClick={() => setShowCompanionPicker(true)}
                    className="w-full py-4 text-xs tracking-[0.3em] uppercase border border-dashed border-gray-400 text-gray-500 hover:border-gray-600 hover:text-gray-700 transition"
                  >
                    + Add a Companion Garment
                  </button>
                ) : (
                  <div>
                    <div className="flex justify-between items-center mb-4">
                      <p className="text-[10px] tracking-[0.3em] uppercase text-gray-400">Select Companion</p>
                      <button onClick={() => setShowCompanionPicker(false)} className="text-xs text-gray-400 hover:text-gray-700">Cancel</button>
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 max-h-64 overflow-y-auto">
                      {companionOptions.map(p => (
                        <button key={p._id}
                          onClick={() => {
                            setCompanionProduct(p);
                            setCompanionSize('M');
                            setShowCompanionPicker(false);
                          }}
                          className="text-left border border-gray-200 hover:border-gray-600 transition p-2"
                        >
                          <img src={p.image[0]} alt={p.name} className="w-full h-24 object-cover mb-2" />
                          <p className="text-[10px] tracking-wider uppercase text-gray-700 leading-tight">{p.name}</p>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        <div className="mb-8">
          <div className="flex justify-between text-[10px] tracking-widest uppercase text-gray-400 mb-2">
            <span>Comfort</span>
            <span>{Math.round(fit?.comfortScore || 0)}%</span>
          </div>
          <div className="w-full bg-gray-200 h-1">
            <div className="bg-black h-1 transition-all duration-500" style={{ width: `${fit?.comfortScore || 0}%` }}></div>
          </div>
        </div>

        <div className="flex gap-4">
          <button onClick={() => setScreen(2)} className="flex-1 bg-white text-gray-700 py-4 text-xs tracking-[0.3em] uppercase border border-gray-300 hover:bg-gray-50 transition">Back</button>
          <button onClick={handleGenerate} className="flex-1 bg-black text-white py-4 text-xs tracking-[0.3em] uppercase font-medium hover:bg-gray-900 transition">Generate Look</button>
        </div>
      </div>
    );
  };

  // ==========================================================================
  // SCREEN 4: Results
  // ==========================================================================
  const renderScreen4 = () => (
    <div className="p-5 sm:p-10">
      <p className="text-[9px] sm:text-[10px] tracking-[0.3em] sm:tracking-[0.4em] uppercase text-gray-400 mb-2">Result</p>
      <h2 className="font-serif text-2xl sm:text-3xl tracking-wide mb-6 sm:mb-8 text-gray-900">Your Look</h2>

      {imageUrl ? (
        <div className="mb-6">
          {/* Horizontal Scroll: Image + Video */}
          <div
            className="flex overflow-x-auto snap-x snap-mandatory scrollbar-hide"
            style={{ scrollbarWidth: 'none', msOverflowStyle: 'none' }}
          >
            {/* Image Slide */}
            <div className="min-w-full snap-center bg-gray-100 flex items-center justify-center">
              <img src={imageUrl} alt="Try-on result" className="w-full object-contain max-h-[60vh]" />
            </div>

            {/* Video Slide */}
            <div className="min-w-full snap-center bg-gray-100 flex items-center justify-center min-h-[300px]">
              {videoUrl ? (
                <div className="relative w-full flex flex-col items-center justify-center bg-black min-h-[300px] group">
                  <video
                    key={toProxyUrl(videoUrl)}
                    ref={videoRef}
                    src={toProxyUrl(videoUrl)}
                    className="w-full max-h-[60vh]"
                    style={{ objectFit: 'contain', minHeight: '200px', display: 'block' }}
                    loop
                    muted
                    playsInline
                    preload="auto"
                    onPlay={() => setVideoPlaying(true)}
                    onPause={() => setVideoPlaying(false)}
                    onEnded={() => setVideoPlaying(false)}
                    onClick={() => toggleVideo()}
                    onError={(e) => {
                      console.error('Video playback error:', e.target.error)
                      toast.error('Failed to load video. Please try generating again.')
                    }}
                  />
                  {/* Custom Play/Pause Overlay */}
                  <button
                    onClick={() => toggleVideo()}
                    className="absolute inset-0 flex items-center justify-center"
                  >
                    <div className={`w-16 h-16 rounded-full bg-black/50 backdrop-blur-sm flex items-center justify-center transition-opacity ${videoPlaying ? 'opacity-0 group-hover:opacity-100' : 'opacity-100'}`}>
                      {videoPlaying ? (
                        <svg className="w-8 h-8 text-white" fill="currentColor" viewBox="0 0 24 24">
                          <rect x="6" y="4" width="4" height="16" rx="1" />
                          <rect x="14" y="4" width="4" height="16" rx="1" />
                        </svg>
                      ) : (
                        <svg className="w-8 h-8 text-white ml-1" fill="currentColor" viewBox="0 0 24 24">
                          <path d="M8 5v14l11-7z" />
                        </svg>
                      )}
                    </div>
                  </button>
                </div>
              ) : videoJobId ? (
                <div className="w-full h-full flex flex-col items-center justify-center p-8">
                  <div className="relative w-full max-w-md bg-gray-200 rounded-lg overflow-hidden" style={{ aspectRatio: '16/9' }}>
                    <div className="absolute inset-0 flex items-center justify-center">
                      <div className="animate-pulse flex flex-col items-center">
                        <div className="w-16 h-16 bg-gray-300 rounded-full flex items-center justify-center mb-4">
                          <svg className="w-8 h-8 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M15 10l4.553-2.276A1 1 0 0121 8.618v6.764a1 1 0 01-1.447.894L15 14M5 18h8a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v8a2 2 0 002 2z" />
                          </svg>
                        </div>
                        <p className="text-xs tracking-[0.3em] uppercase text-gray-500 mb-2">Generating Video</p>
                        <p className="text-[10px] text-gray-400">{videoProgressText}</p>
                      </div>
                    </div>
                    <div className="absolute bottom-0 left-0 right-0 h-1 bg-gray-300">
                      <div 
                        className="h-full bg-gray-600 transition-all duration-500"
                        style={{ width: `${videoProgress}%` }}
                      ></div>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="text-center py-24 px-8">
                  <svg className="w-12 h-12 text-gray-300 mx-auto mb-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M15 10l4.553-2.276A1 1 0 0121 8.618v6.764a1 1 0 01-1.447.894L15 14M5 18h8a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v8a2 2 0 002 2z" />
                  </svg>
                  <p className="text-sm font-medium text-gray-600 mb-1">No video generated</p>
                  <p className="text-xs text-gray-400 mb-6">Swipe left to generate a video</p>
                  <button
                    onClick={handleGenerateVideo}
                    className="bg-black text-white px-8 py-3 text-xs tracking-widest uppercase hover:bg-gray-800 transition"
                  >
                    Generate Video
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* Scroll Indicators */}
          <div className="flex justify-center gap-2 py-3">
            <div className="w-6 h-1 rounded-full bg-gray-800" />
            <div className={`w-6 h-1 rounded-full ${videoUrl ? 'bg-gray-400' : 'bg-gray-300'}`} />
          </div>

          {/* Comfort & Styling Tip */}
          <div className="mt-2 p-4 bg-gray-50">
            <div className="flex justify-between text-[10px] tracking-widest uppercase text-gray-400 mb-2">
              <span>Comfort</span>
              <span>{Math.round(fitResult?.comfortScore || 85)}%</span>
            </div>
            <div className="w-full bg-gray-200 h-1">
              <div className="bg-black h-1" style={{ width: `${fitResult?.comfortScore || 85}%` }}></div>
            </div>
          </div>
          {stylingTip ? (
            <div className="mt-3 p-4 bg-gray-50 text-sm text-gray-600 italic">&ldquo;{stylingTip}&rdquo;</div>
          ) : (
            <div className="mt-3 p-4 bg-gray-50">
              <div className="flex items-center gap-2">
                <div className="w-4 h-0.5 bg-gray-300 animate-pulse"></div>
                <p className="text-xs text-gray-400">Styling tip loading...</p>
              </div>
            </div>
          )}

          <button
            onClick={() => setScreen(5)}
            className="w-full mt-4 bg-black text-white py-4 text-xs tracking-[0.3em] uppercase hover:bg-gray-900 transition"
          >
            Checkout
          </button>
        </div>
      ) : (
        <div className="text-center py-16 bg-gray-50 mb-8">
          <div className="inline-block animate-spin rounded-full h-6 w-6 border border-gray-400 border-t-transparent mb-4"></div>
          <p className="text-xs tracking-[0.3em] uppercase text-gray-400 mb-3">{imageProgressText}</p>
          <div className="w-48 mx-auto bg-gray-200 h-0.5">
            <div className="bg-black h-0.5 transition-all duration-500" style={{ width: `${imageProgress}%` }}></div>
          </div>
        </div>
      )}

      <button onClick={onClose} className="w-full bg-gray-100 text-gray-600 py-4 text-xs tracking-[0.3em] uppercase hover:bg-gray-200 transition">Close</button>
    </div>
  );

  // ==========================================================================
  // SCREEN 5: Checkout
  // ==========================================================================
  const renderScreen5 = () => {
    const fit = fitResult || calcFit(measurements?.selectedSize);

    return (
      <div className="p-5 sm:p-10">
        <p className="text-[9px] sm:text-[10px] tracking-[0.3em] sm:tracking-[0.4em] uppercase text-gray-400 mb-2">Summary</p>
        <h2 className="font-serif text-2xl sm:text-3xl tracking-wide mb-6 sm:mb-8 text-gray-900">Your Combination</h2>

        {imageUrl && (
          <div className="mb-6">
            <img src={imageUrl} alt="Try-on result" className="w-full object-contain max-h-80" />
          </div>
        )}

        {videoUrl && (
          <div className="mb-6">
            {console.log('Checkout Video URL:', videoUrl)}
            <video 
              key={toProxyUrl(videoUrl)}
              src={toProxyUrl(videoUrl)} 
              type="video/mp4"
              className="w-full max-h-80" 
              style={{ objectFit: 'contain', minHeight: '200px', backgroundColor: '#000' }}
              controls 
              loop 
              muted 
              playsInline
              onLoadedData={() => console.log('Checkout video loaded successfully')}
              onError={(e) => {
                console.error('Checkout video playback error:', e)
                console.error('Checkout video URL that failed:', videoUrl)
                toast.error('Failed to load video. Please try generating again.')
              }}
            />
          </div>
        )}

        <div className="space-y-4 mb-8">
          <div className="p-4 bg-gray-50">
            <p className="text-[10px] tracking-[0.3em] uppercase text-gray-400 mb-1">Main Garment</p>
            <p className="text-sm font-medium">{product.name}</p>
            <div className="flex flex-wrap gap-2 mt-2">
              <span className="text-xs bg-gray-200 px-2 py-0.5 rounded">Size: {fit?.recommendedSize || 'M'}</span>
              {fit?.fitLabel && (
                <span className="text-xs bg-gray-800 text-white px-2 py-0.5 rounded">{fit.fitLabel}</span>
              )}
            </div>
          </div>

          {companionProduct && (
            <div className="p-4 bg-gray-50">
              <p className="text-[10px] tracking-[0.3em] uppercase text-gray-400 mb-1">Paired With</p>
              <p className="text-sm font-medium">{companionProduct.name}</p>
              <div className="flex flex-wrap gap-2 mt-2">
                <span className="text-xs bg-gray-200 px-2 py-0.5 rounded">Size: {companionSize}</span>
                {companionFitResult?.fitLabel && (
                  <span className="text-xs bg-gray-800 text-white px-2 py-0.5 rounded">{companionFitResult.fitLabel}</span>
                )}
              </div>
            </div>
          )}
        </div>

        <div className="flex flex-col gap-3">
          <button
            onClick={() => {
              setScreen(3);
              setImageUrl(null);
              setVideoUrl(null);
              setImageJobId(null);
              setVideoJobId(null);
              setImageStatus(null);
              setStylingTip(null);
            }}
            className="w-full border border-gray-300 py-4 text-xs tracking-[0.3em] uppercase hover:bg-gray-50 transition"
          >
            Try New Product
          </button>
          <button
            onClick={onClose}
            className="w-full bg-gray-100 text-gray-600 py-4 text-xs tracking-[0.3em] uppercase hover:bg-gray-200 transition"
          >
            Close
          </button>
        </div>
      </div>
    );
  };

  // ==========================================================================
  // MAIN RENDER
  // ==========================================================================
  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-sm" style={isMinimized ? { display: 'none' } : undefined}>
      <div className="bg-white w-full sm:max-w-2xl sm:rounded-sm max-h-[95vh] sm:max-h-[90vh] overflow-y-auto shadow-2xl">
        <div className="flex justify-between items-center px-4 sm:px-10 py-4 sm:py-5 border-b border-gray-200 sticky top-0 bg-white z-10">
          <h2 className="font-serif text-base sm:text-lg tracking-[0.15em] sm:tracking-[0.2em] uppercase text-gray-900">Virtual Try-On</h2>
          <div className="flex items-center gap-2 sm:gap-3">
            {onMinimize && (
              <button
                onClick={onMinimize}
                className="flex items-center gap-2 px-3 sm:px-4 py-2 rounded-full bg-gray-100 text-gray-700 hover:bg-black hover:text-white transition text-xs tracking-widest uppercase font-medium"
                title="Minimize"
              >
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <rect x="4" y="4" width="16" height="16" rx="2" strokeWidth={2} />
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 12h8" />
                </svg>
                <span className="hidden sm:inline">Minimize</span>
              </button>
            )}
            <button
              onClick={onClose}
              className="flex items-center gap-2 px-3 sm:px-4 py-2 rounded-full bg-gray-100 text-gray-700 hover:bg-black hover:text-white transition text-xs tracking-widest uppercase font-medium"
              title="Close"
            >
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
              </svg>
              <span className="hidden sm:inline">Close</span>
            </button>
          </div>
        </div>
        {screen === 1 && renderScreen1()}
        {screen === 2 && renderScreen2()}
        {screen === 3 && renderScreen3()}
        {screen === 4 && renderScreen4()}
        {screen === 5 && renderScreen5()}
      </div>
    </div>
  );
};

export default VirtualTryOn;
