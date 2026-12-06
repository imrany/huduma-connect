export const FACE_PATCH_SIZE = 128;

export type FaceQualityIssueCode =
  | 'too_dark'
  | 'too_bright'
  | 'low_contrast'
  | 'blurry'
  | 'no_face'
  | 'multiple_faces'
  | 'low_confidence'
  | 'edge_clipped'
  | 'too_far'
  | 'too_close'
  | 'off_center_left'
  | 'off_center_right'
  | 'off_center_up'
  | 'off_center_down'
  | 'pose_yaw'
  | 'pose_pitch'
  | 'pose_roll';

export interface FacePatchClarityMetrics {
  meanLuma: number;
  stdLuma: number;
  darkClipRatio: number;
  brightClipRatio: number;
  lapVariance: number;
  p95Gradient: number;
}

export interface DetectedFaceMetricsInput {
  boxRaw: [number, number, number, number];
  boxScore: number;
  faceScore: number;
  yawDeg: number;
  pitchDeg: number;
  rollDeg: number;
  hasMesh: boolean;
}

export interface EvaluateFaceQualityInput {
  source: 'camera' | 'upload';
  /** Mirrored selfie preview horizontally flips screen left/right instructions. */
  mirrored?: boolean;
  /** Number of detected faces with significant area in frame. */
  faceCount: number;
  /** Primary detected face metrics (null when no face found). */
  primaryFace: DetectedFaceMetricsInput | null;
  /** Grayscale 128x128 patch (face ROI when face detected, or full frame otherwise). */
  grayPatch: Uint8Array;
  patchWidth?: number;
  patchHeight?: number;
  /** Relaxed slightly on server vs live guide to prevent edge-rounding mismatches. */
  strictness?: 'live' | 'server';
}

export interface FaceQualityReport {
  ok: boolean;
  positionOk: boolean;
  poseOk: boolean;
  clarityOk: boolean;
  lightingOk: boolean;
  primaryIssue: string | null;
  issueCode: FaceQualityIssueCode | null;
  faceCount: number;
  boxRaw: [number, number, number, number] | null;
  poseDeg: {yaw: number; pitch: number; roll: number} | null;
  metrics: FacePatchClarityMetrics;
}

export const RAD_TO_DEG = 180 / Math.PI;

/**
 * Computes noise-robust focus sharpness (smoothed Laplacian variance & 95th-percentile edge gradient)
 * and exposure statistics on the inner 76% of a normalized grayscale face patch.
 */
export function measureGrayPatchClarity(
  gray: Uint8Array,
  width = FACE_PATCH_SIZE,
  height = FACE_PATCH_SIZE,
): FacePatchClarityMetrics {
  const totalPixels = width * height;
  if (width < 24 || height < 24 || gray.length < totalPixels) {
    return {
      meanLuma: 0,
      stdLuma: 0,
      darkClipRatio: 1,
      brightClipRatio: 0,
      lapVariance: 0,
      p95Gradient: 0,
    };
  }

  // Light 3x3 binomial filter suppresses single-pixel JPEG / high-ISO noise
  // while preserving genuine focus edges on eyes, brows, nostrils, and lips.
  const smooth = new Float32Array(totalPixels);
  for (let y = 0; y < height; y++) {
    const rowOff = y * width;
    if (y === 0 || y === height - 1) {
      for (let x = 0; x < width; x++) {
        smooth[rowOff + x] = gray[rowOff + x];
      }
      continue;
    }
    smooth[rowOff] = gray[rowOff];
    smooth[rowOff + width - 1] = gray[rowOff + width - 1];
    for (let x = 1; x < width - 1; x++) {
      const i = rowOff + x;
      smooth[i] =
        (gray[i - width - 1] +
          2 * gray[i - width] +
          gray[i - width + 1] +
          2 * gray[i - 1] +
          4 * gray[i] +
          2 * gray[i + 1] +
          gray[i + width - 1] +
          2 * gray[i + width] +
          gray[i + width + 1]) *
        0.0625;
    }
  }

  const x0 = Math.max(2, Math.floor(width * 0.12));
  const x1 = Math.min(width - 2, Math.ceil(width * 0.88));
  const y0 = Math.max(2, Math.floor(height * 0.12));
  const y1 = Math.min(height - 2, Math.ceil(height * 0.88));

  const gradHist = new Int32Array(256);
  let n = 0;
  let sumY = 0;
  let sumYSq = 0;
  let darkClip = 0;
  let brightClip = 0;
  let sumLap = 0;
  let sumLapSq = 0;

  for (let y = y0; y < y1; y++) {
    const rowOff = y * width;
    for (let x = x0; x < x1; x++) {
      const i = rowOff + x;
      const rawVal = gray[i];
      sumY += rawVal;
      sumYSq += rawVal * rawVal;
      if (rawVal < 14) darkClip++;
      else if (rawVal > 246) brightClip++;

      const gx = (smooth[i + 1] - smooth[i - 1]) * 0.5;
      const gy = (smooth[i + width] - smooth[i - width]) * 0.5;
      const gradMag = Math.min(255, Math.round(Math.hypot(gx, gy)));
      gradHist[gradMag]++;

      const lap =
        -4 * smooth[i] + smooth[i - 1] + smooth[i + 1] + smooth[i - width] + smooth[i + width];
      sumLap += lap;
      sumLapSq += lap * lap;
      n++;
    }
  }

  if (n === 0) {
    return {
      meanLuma: 0,
      stdLuma: 0,
      darkClipRatio: 1,
      brightClipRatio: 0,
      lapVariance: 0,
      p95Gradient: 0,
    };
  }

  const meanLuma = sumY / n;
  const stdLuma = Math.sqrt(Math.max(0, sumYSq / n - meanLuma * meanLuma));
  const meanLap = sumLap / n;
  const lapVariance = Math.max(0, sumLapSq / n - meanLap * meanLap);

  const targetRank = Math.floor(n * 0.95);
  let cumulative = 0;
  let p95Gradient = 0;
  for (let bin = 0; bin < 256; bin++) {
    cumulative += gradHist[bin];
    if (cumulative >= targetRank) {
      p95Gradient = bin;
      break;
    }
  }

  return {
    meanLuma,
    stdLuma,
    darkClipRatio: darkClip / n,
    brightClipRatio: brightClip / n,
    lapVariance,
    p95Gradient,
  };
}

export function extractGrayscalePatchFromRgba(
  rgba: Uint8ClampedArray | Uint8Array,
  srcWidth: number,
  srcHeight: number,
  boxRaw?: [number, number, number, number] | null,
  patchSize = FACE_PATCH_SIZE,
): Uint8Array {
  const out = new Uint8Array(patchSize * patchSize);
  if (srcWidth <= 0 || srcHeight <= 0 || rgba.length < srcWidth * srcHeight * 4) {
    return out;
  }

  const rx0 = boxRaw ? Math.max(0, Math.min(0.95, boxRaw[0])) * srcWidth : 0;
  const ry0 = boxRaw ? Math.max(0, Math.min(0.95, boxRaw[1])) * srcHeight : 0;
  const rw = boxRaw
    ? Math.max(8, Math.min(srcWidth - rx0, boxRaw[2] * srcWidth))
    : srcWidth;
  const rh = boxRaw
    ? Math.max(8, Math.min(srcHeight - ry0, boxRaw[3] * srcHeight))
    : srcHeight;

  for (let py = 0; py < patchSize; py++) {
    const sy = Math.min(srcHeight - 1, Math.max(0, Math.floor(ry0 + ((py + 0.5) / patchSize) * rh)));
    const srcRow = sy * srcWidth;
    const dstRow = py * patchSize;
    for (let px = 0; px < patchSize; px++) {
      const sx = Math.min(srcWidth - 1, Math.max(0, Math.floor(rx0 + ((px + 0.5) / patchSize) * rw)));
      const idx = (srcRow + sx) * 4;
      const luma = 0.299 * rgba[idx] + 0.587 * rgba[idx + 1] + 0.114 * rgba[idx + 2];
      out[dstRow + px] = Math.round(luma);
    }
  }
  return out;
}

export function extractGrayscalePatchFromRgb(
  rgb: Uint8Array,
  srcWidth: number,
  srcHeight: number,
  channels = 3,
  boxRaw?: [number, number, number, number] | null,
  patchSize = FACE_PATCH_SIZE,
): Uint8Array {
  const out = new Uint8Array(patchSize * patchSize);
  const stride = Math.max(1, channels);
  if (srcWidth <= 0 || srcHeight <= 0 || rgb.length < srcWidth * srcHeight * stride) {
    return out;
  }

  const rx0 = boxRaw ? Math.max(0, Math.min(0.95, boxRaw[0])) * srcWidth : 0;
  const ry0 = boxRaw ? Math.max(0, Math.min(0.95, boxRaw[1])) * srcHeight : 0;
  const rw = boxRaw
    ? Math.max(8, Math.min(srcWidth - rx0, boxRaw[2] * srcWidth))
    : srcWidth;
  const rh = boxRaw
    ? Math.max(8, Math.min(srcHeight - ry0, boxRaw[3] * srcHeight))
    : srcHeight;

  for (let py = 0; py < patchSize; py++) {
    const sy = Math.min(srcHeight - 1, Math.max(0, Math.floor(ry0 + ((py + 0.5) / patchSize) * rh)));
    const srcRow = sy * srcWidth;
    const dstRow = py * patchSize;
    for (let px = 0; px < patchSize; px++) {
      const sx = Math.min(srcWidth - 1, Math.max(0, Math.floor(rx0 + ((px + 0.5) / patchSize) * rw)));
      const idx = (srcRow + sx) * stride;
      if (stride >= 3) {
        const luma = 0.299 * rgb[idx] + 0.587 * rgb[idx + 1] + 0.114 * rgb[idx + 2];
        out[dstRow + px] = Math.round(luma);
      } else {
        out[dstRow + px] = rgb[idx];
      }
    }
  }
  return out;
}

export function evaluateFaceQuality(input: EvaluateFaceQualityInput): FaceQualityReport {
  const patchW = input.patchWidth ?? FACE_PATCH_SIZE;
  const patchH = input.patchHeight ?? FACE_PATCH_SIZE;
  const metrics = measureGrayPatchClarity(input.grayPatch, patchW, patchH);
  const strict = input.strictness ?? (input.source === 'camera' ? 'live' : 'server');

  // 1. Lighting & basic signal checks (applies even before face check)
  const tooDark = metrics.meanLuma < 40 || metrics.darkClipRatio > 0.62;
  const tooBright = metrics.meanLuma > 230 || metrics.brightClipRatio > 0.58;
  const lowContrast = metrics.stdLuma < 12;
  const lightingOk = !tooDark && !tooBright && !lowContrast;

  if (tooDark) {
    return {
      ok: false,
      positionOk: false,
      poseOk: false,
      clarityOk: false,
      lightingOk: false,
      primaryIssue: 'Lighting is too dark. Face a window or turn on a front light.',
      issueCode: 'too_dark',
      faceCount: input.faceCount,
      boxRaw: input.primaryFace?.boxRaw ?? null,
      poseDeg: input.primaryFace
        ? {
            yaw: input.primaryFace.yawDeg,
            pitch: input.primaryFace.pitchDeg,
            roll: input.primaryFace.rollDeg,
          }
        : null,
      metrics,
    };
  }

  if (tooBright) {
    return {
      ok: false,
      positionOk: false,
      poseOk: false,
      clarityOk: false,
      lightingOk: false,
      primaryIssue: 'Image is overexposed or washed out by glare. Move out of direct bright light.',
      issueCode: 'too_bright',
      faceCount: input.faceCount,
      boxRaw: input.primaryFace?.boxRaw ?? null,
      poseDeg: input.primaryFace
        ? {
            yaw: input.primaryFace.yawDeg,
            pitch: input.primaryFace.pitchDeg,
            roll: input.primaryFace.rollDeg,
          }
        : null,
      metrics,
    };
  }

  if (lowContrast) {
    return {
      ok: false,
      positionOk: false,
      poseOk: false,
      clarityOk: false,
      lightingOk: false,
      primaryIssue: 'Picture looks unclear or hazy. Clean the camera lens and face even lighting.',
      issueCode: 'low_contrast',
      faceCount: input.faceCount,
      boxRaw: input.primaryFace?.boxRaw ?? null,
      poseDeg: input.primaryFace
        ? {
            yaw: input.primaryFace.yawDeg,
            pitch: input.primaryFace.pitchDeg,
            roll: input.primaryFace.rollDeg,
          }
        : null,
      metrics,
    };
  }

  // 2. Face presence & count
  if (input.faceCount === 0 || !input.primaryFace) {
    return {
      ok: false,
      positionOk: false,
      poseOk: false,
      clarityOk: false,
      lightingOk: true,
      primaryIssue:
        input.source === 'camera'
          ? 'No clear face detected. Position your face inside the oval and look at the camera.'
          : 'No clear front-facing face found in this photo. Choose a clear portrait photo.',
      issueCode: 'no_face',
      faceCount: input.faceCount,
      boxRaw: null,
      poseDeg: null,
      metrics,
    };
  }

  if (input.faceCount > 1) {
    return {
      ok: false,
      positionOk: false,
      poseOk: false,
      clarityOk: false,
      lightingOk: true,
      primaryIssue: 'Multiple faces detected. Only one person should appear in the picture.',
      issueCode: 'multiple_faces',
      faceCount: input.faceCount,
      boxRaw: input.primaryFace.boxRaw,
      poseDeg: {
        yaw: input.primaryFace.yawDeg,
        pitch: input.primaryFace.pitchDeg,
        roll: input.primaryFace.rollDeg,
      },
      metrics,
    };
  }

  const face = input.primaryFace;
  const poseDeg = {yaw: face.yawDeg, pitch: face.pitchDeg, roll: face.rollDeg};
  const [nx, ny, nw, nh] = face.boxRaw;
  const cx = nx + nw / 2;
  const cy = ny + nh / 2;
  const visualCx = input.mirrored ? 1 - cx : cx;

  // 3. Position / framing evaluation
  let positionIssue: {code: FaceQualityIssueCode; text: string} | null = null;
  const edgePadX = strict === 'live' ? 0.025 : 0.015;
  const edgePadY = strict === 'live' ? 0.02 : 0.012;
  const minW = input.source === 'camera' ? (strict === 'live' ? 0.21 : 0.17) : 0.14;
  const minH = input.source === 'camera' ? (strict === 'live' ? 0.25 : 0.21) : 0.18;
  const maxW = input.source === 'camera' ? (strict === 'live' ? 0.72 : 0.80) : 0.86;
  const maxH = input.source === 'camera' ? (strict === 'live' ? 0.84 : 0.90) : 0.92;

  if (nx < edgePadX || nx + nw > 1 - edgePadX || ny < edgePadY || ny + nh > 1 - edgePadY) {
    positionIssue = {
      code: 'edge_clipped',
      text: 'Your face is too close to the edge. Center your full head inside the guide.',
    };
  } else if (nw < minW || nh < minH) {
    positionIssue = {
      code: 'too_far',
      text:
        input.source === 'camera'
          ? 'Move closer so your face fills the guide oval.'
          : 'Face appears too small or distant. Upload a closer portrait photo.',
    };
  } else if (nw > maxW || nh > maxH) {
    positionIssue = {
      code: 'too_close',
      text:
        input.source === 'camera'
          ? 'Move slightly back so your whole face fits comfortably inside the oval.'
          : 'Face is cropped too closely. Choose a photo showing your full head.',
    };
  } else if (input.source === 'camera') {
    const tolX = strict === 'live' ? 0.16 : 0.22;
    const tolY = strict === 'live' ? 0.18 : 0.24;
    if (visualCx < 0.5 - tolX) {
      positionIssue = {
        code: 'off_center_right',
        text: 'Move slightly right to center your face inside the oval.',
      };
    } else if (visualCx > 0.5 + tolX) {
      positionIssue = {
        code: 'off_center_left',
        text: 'Move slightly left to center your face inside the oval.',
      };
    } else if (cy < 0.47 - tolY) {
      positionIssue = {
        code: 'off_center_down',
        text: 'Lower your face or camera slightly into the oval.',
      };
    } else if (cy > 0.47 + tolY) {
      positionIssue = {
        code: 'off_center_up',
        text: 'Raise your face or camera slightly into the oval.',
      };
    }
  } else if (Math.abs(cx - 0.5) > 0.26 || Math.abs(cy - 0.47) > 0.26) {
    positionIssue = {
      code: 'off_center_left',
      text: 'Face is off-center in the photo. Choose a centered front-facing portrait.',
    };
  }

  // 4. Head pose evaluation (Yaw, Pitch, Roll)
  const maxYaw = strict === 'live' ? 15 : 19;
  const maxPitch = strict === 'live' ? 15 : 19;
  const maxRoll = strict === 'live' ? 13 : 17;

  let poseIssue: {code: FaceQualityIssueCode; text: string} | null = null;
  if (!face.hasMesh || face.faceScore < 0.55 || face.boxScore < 0.45) {
    poseIssue = {
      code: 'low_confidence',
      text: 'Facial features are partly hidden or unclear. Remove sunglasses, masks, or hats and face forward.',
    };
  } else if (Math.abs(face.yawDeg) > maxYaw) {
    poseIssue = {
      code: 'pose_yaw',
      text: 'Look straight ahead — your head is turned to the side.',
    };
  } else if (Math.abs(face.pitchDeg) > maxPitch) {
    poseIssue = {
      code: 'pose_pitch',
      text: 'Look level at the camera — keep your chin straight, not tilted up or down.',
    };
  } else if (Math.abs(face.rollDeg) > maxRoll) {
    poseIssue = {
      code: 'pose_roll',
      text: 'Keep your head upright and level without tilting sideways.',
    };
  }

  // 5. Sharpness & blur evaluation on the face crop
  // Both smoothed Laplacian variance and 95th-percentile gradient must clear focus floor.
  const minLapVar = strict === 'live' ? 38 : 34;
  const minP95Grad = strict === 'live' ? 10 : 8;
  const isBlurry =
    metrics.lapVariance < minLapVar ||
    metrics.p95Gradient < minP95Grad ||
    (metrics.lapVariance < 45 && metrics.p95Gradient < 12);

  let clarityIssue: {code: FaceQualityIssueCode; text: string} | null = null;
  if (face.faceScore < 0.52 || face.boxScore < 0.45) {
    clarityIssue = {
      code: 'low_confidence',
      text: 'Face picture is unclear or obscured. Ensure your full face is visible in even light.',
    };
  } else if (isBlurry) {
    clarityIssue = {
      code: 'blurry',
      text:
        input.source === 'camera'
          ? 'Picture looks blurry or out of focus. Hold steady in good lighting.'
          : 'Selected photo is blurry or out of focus. Please choose a sharp, clear portrait.',
    };
  }

  const positionOk = positionIssue === null;
  const poseOk = poseIssue === null;
  const clarityOk = clarityIssue === null;
  const primary = positionIssue || poseIssue || clarityIssue;

  return {
    ok: positionOk && poseOk && clarityOk && lightingOk,
    positionOk,
    poseOk,
    clarityOk,
    lightingOk,
    primaryIssue: primary ? primary.text : null,
    issueCode: primary ? primary.code : null,
    faceCount: input.faceCount,
    boxRaw: face.boxRaw,
    poseDeg,
    metrics,
  };
}
