const MAX_ID_CARD_DIM = 960;

export async function normalizeIdCardFileToCanvas(file: File): Promise<{
  dataUrl: string;
  canvas: HTMLCanvasElement;
}> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Please upload a JPEG, PNG, or WEBP photo of the front of your ID card.');
  }
  if (file.size > 12 * 1024 * 1024) {
    throw new Error('ID card photo must be under 12 MB.');
  }

  // Fast off-main-thread image decoding via createImageBitmap when supported
  if (typeof createImageBitmap === 'function') {
    let bitmap: ImageBitmap | null = null;
    try {
      bitmap = await createImageBitmap(file);
      const natW = bitmap.width || 0;
      const natH = bitmap.height || 0;
      if (natW < 240 || natH < 180) {
        throw new Error('ID card photo resolution is too low. Capture a sharper, closer photo.');
      }
      const ratio = Math.min(1, MAX_ID_CARD_DIM / Math.max(natW, natH));
      const width = Math.max(240, Math.round(natW * ratio));
      const height = Math.max(180, Math.round(natH * ratio));
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d', {willReadFrequently: true});
      if (!ctx) {
        throw new Error('Canvas image processing is unavailable.');
      }
      ctx.drawImage(bitmap, 0, 0, width, height);
      return {
        canvas,
        dataUrl: canvas.toDataURL('image/jpeg', 0.85),
      };
    } catch (err) {
      if (err instanceof Error && /resolution is too low/i.test(err.message)) {
        throw err;
      }
      // Fall through to HTMLImageElement decoder
    } finally {
      bitmap?.close();
    }
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Could not read the selected ID card image.'));
      el.src = objectUrl;
    });
    const natW = img.naturalWidth || 0;
    const natH = img.naturalHeight || 0;
    if (natW < 240 || natH < 180) {
      throw new Error('ID card photo resolution is too low. Capture a sharper, closer photo.');
    }

    const ratio = Math.min(1, MAX_ID_CARD_DIM / Math.max(natW, natH));
    const width = Math.max(240, Math.round(natW * ratio));
    const height = Math.max(180, Math.round(natH * ratio));
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d', {willReadFrequently: true});
    if (!ctx) {
      throw new Error('Canvas image processing is unavailable.');
    }
    ctx.drawImage(img, 0, 0, width, height);
    return {
      canvas,
      dataUrl: canvas.toDataURL('image/jpeg', 0.85),
    };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export async function loadCanvasFromImageDataUrl(dataUrl: string): Promise<HTMLCanvasElement> {
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Could not read the captured ID card image.'));
    el.src = dataUrl;
  });

  const natW = img.naturalWidth || 0;
  const natH = img.naturalHeight || 0;
  if (natW < 240 || natH < 180) {
    throw new Error('ID card photo resolution is too low. Capture a sharper, closer photo.');
  }

  const ratio = Math.min(1, MAX_ID_CARD_DIM / Math.max(natW, natH));
  const width = Math.max(240, Math.round(natW * ratio));
  const height = Math.max(180, Math.round(natH * ratio));
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', {willReadFrequently: true});
  if (!ctx) {
    throw new Error('Canvas image processing is unavailable.');
  }
  ctx.drawImage(img, 0, 0, width, height);
  return canvas;
}

