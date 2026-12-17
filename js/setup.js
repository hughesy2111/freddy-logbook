/* Reads the setup QR code shown by the Sheet's "Logbook > Phone setup QR" menu. */
export const validUrl = (u) => /^https:\/\/script\.google\.com\/\S+\/exec$/.test(u);

export function parseSetup(text) {
  try {
    const o = JSON.parse(text);
    if (o.t === 'freddy-logbook' && validUrl(o.u) && o.k) return { url: o.u, key: String(o.k) };
  } catch { /* some other QR code */ }
  return null;
}

/** Shows the camera in `video` until a setup code is seen. Returns a stop function. */
export async function scan(video, onFound, onOther) {
  const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false });
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  let live = true;
  const stop = () => { live = false; stream.getTracks().forEach((t) => t.stop()); video.srcObject = null; };
  video.srcObject = stream;
  await video.play();
  const tick = () => {
    if (!live) return;
    if (video.videoWidth) {
      const scale = Math.min(1, 720 / video.videoWidth);
      canvas.width = video.videoWidth * scale;
      canvas.height = video.videoHeight * scale;
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const code = window.jsQR(img.data, img.width, img.height);
      if (code) {
        const found = parseSetup(code.data);
        if (found) { stop(); onFound(found); return; }
        onOther();
      }
    }
    setTimeout(tick, 150);
  };
  tick();
  return stop;
}
