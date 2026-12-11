// QR code drawing and in-page camera scanning.
import qrcode from '../vendor/qrcode.mjs';

// Draw `text` as a QR code onto a canvas, scaled to fit `size` CSS pixels.
export function drawQR(canvas, text, size = 320) {
  const qr = qrcode(0, 'L');
  qr.addData(text, 'Byte');
  qr.make();
  const n = qr.getModuleCount();
  const quiet = 4;
  const total = n + quiet * 2;
  const dpr = Math.min(window.devicePixelRatio || 1, 3);
  const px = Math.max(1, Math.floor((size * dpr) / total));
  canvas.width = canvas.height = px * total;
  canvas.style.width = canvas.style.height = `${(px * total) / dpr}px`;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = '#000';
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      if (qr.isDark(r, c)) ctx.fillRect((c + quiet) * px, (r + quiet) * px, px, px);
    }
  }
  return canvas;
}

let jsQRPromise = null;
function loadJsQR() {
  if (window.jsQR) return Promise.resolve(window.jsQR);
  if (!jsQRPromise) {
    jsQRPromise = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = new URL('../vendor/jsQR.min.js', import.meta.url).href;
      s.onload = () => resolve(window.jsQR);
      s.onerror = () => { jsQRPromise = null; reject(new Error('Could not load the QR scanner')); };
      document.head.appendChild(s);
    });
  }
  return jsQRPromise;
}

async function nativeDetector() {
  try {
    if (!('BarcodeDetector' in window)) return null;
    const formats = await window.BarcodeDetector.getSupportedFormats();
    if (!formats.includes('qr_code')) return null;
    return new window.BarcodeDetector({ formats: ['qr_code'] });
  } catch { return null; }
}

export const cameraSupported = () => !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia);

// Start the camera in `video` and resolve with the first QR code's text.
// Returns { result: Promise<string>, stop() }.
export function scanQR(video) {
  let stopped = false;
  let stream = null;
  let rejectFn;
  const stop = () => {
    stopped = true;
    if (stream) stream.getTracks().forEach(t => t.stop());
    stream = null;
    video.srcObject = null;
  };

  const result = new Promise(async (resolve, reject) => {
    rejectFn = reject;
    try {
      if (!cameraSupported()) throw new Error('This browser cannot use the camera here.');
      stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } },
      });
      if (stopped) { stop(); return; }
      video.setAttribute('playsinline', '');
      video.muted = true;
      video.srcObject = stream;
      await video.play().catch(() => {});

      const detector = await nativeDetector();
      const jsQR = detector ? null : await loadJsQR();
      const canvas = document.createElement('canvas');
      const ctx = canvas.getContext('2d', { willReadFrequently: true });

      const tick = async () => {
        if (stopped) return;
        try {
          if (video.readyState >= 2 && video.videoWidth) {
            let text = null;
            if (detector) {
              const codes = await detector.detect(video);
              if (codes.length) text = codes[0].rawValue;
            } else {
              const scale = Math.min(1, 1000 / Math.max(video.videoWidth, video.videoHeight));
              canvas.width = Math.round(video.videoWidth * scale);
              canvas.height = Math.round(video.videoHeight * scale);
              ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
              const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
              const code = jsQR(img.data, img.width, img.height, { inversionAttempts: 'dontInvert' });
              if (code && code.data) text = code.data;
            }
            if (text && !stopped) { stop(); resolve(text); return; }
          }
        } catch { /* keep trying */ }
        setTimeout(tick, 120);
      };
      tick();
    } catch (err) {
      stop();
      let msg = err && err.message ? err.message : String(err);
      if (err && err.name === 'NotAllowedError') msg = 'Camera access was blocked. Allow the camera for this site, or paste the code instead.';
      if (err && err.name === 'NotFoundError') msg = 'No camera found. Paste the code instead.';
      reject(new Error(msg));
    }
  });

  return { result, stop: () => { stop(); rejectFn?.(Object.assign(new Error('cancelled'), { cancelled: true })); } };
}
