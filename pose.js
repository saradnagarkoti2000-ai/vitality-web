// Posture detection in the browser with Google MediaPipe (the web version of
// the ML Kit pose model the phone app uses). Everything runs in this page:
// the photo never leaves the browser.
import { FilesetResolver, PoseLandmarker } from './mediapipe/vision_bundle.mjs';
import modelB64 from './mediapipe/pose_model.js';

let ready;
function landmarker() {
  ready ??= (async () => {
    const base = (p) => new URL(p, document.baseURI).href;
    const files = await FilesetResolver.forVisionTasks(base('mediapipe/wasm'));
    return PoseLandmarker.createFromOptions(files, {
      baseOptions: { modelAssetBuffer: Uint8Array.from(atob(modelB64), (c) => c.charCodeAt(0)), delegate: 'CPU' },
      runningMode: 'IMAGE',
      numPoses: 1,
    });
  })();
  return ready;
}

// bytes: Uint8Array of a JPEG/PNG/WebP. Resolves to JSON with pixel
// coordinates of ears, shoulders and hips, or null if no person is found.
window.vitalityPose = async (bytes) => {
  const bmp = await createImageBitmap(new Blob([bytes]));
  try {
    const res = (await landmarker()).detect(bmp);
    const p = res.landmarks && res.landmarks[0];
    if (!p) return null;
    const pt = (i) => ({ x: p[i].x * bmp.width, y: p[i].y * bmp.height, v: p[i].visibility ?? 1 });
    return JSON.stringify({ le: pt(7), re: pt(8), ls: pt(11), rs: pt(12), lh: pt(23), rh: pt(24) });
  } finally {
    bmp.close();
  }
};
