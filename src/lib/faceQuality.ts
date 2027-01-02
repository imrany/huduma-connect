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

export type FaceTargetPose = 'front' | 'left' | 'right' | 'up' | 'down' | 'flexible';

export type FaceLightingCondition =
  | 'ok'
  | 'dim'
  | 'bright'
  | 'uneven'
  | 'too_dark'
  | 'too_bright'
  | 'low_contrast';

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
  /** Desired head angle for enrollment or flexible natural poses for verification. */
  targetPose?: FaceTargetPose;
}

export interface FaceQualityReport {
  ok: boolean;
  positionOk: boolean;
  poseOk: boolean;
  clarityOk: boolean;
  lightingOk: boolean;
  lightingCondition: FaceLightingCondition;
  /** 0..1 indicator of how close head pose is to the target angle zone. */
  poseProgress: number;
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
  const targetPose: FaceTargetPose = input.targetPose ?? 'front';
  const isFlexible = targetPose === 'flexible';
  const isAngledTarget =
    targetPose === 'left' ||
    targetPose === 'right' ||
    targetPose === 'up' ||
    targetPose === 'down';

  // 1. Lighting & basic signal checks (more tolerant in flexible verification mode
  //    so dim rooms, backlit windows, and overhead glare still verify via server normalization)
  const darkFloor = isFlexible ? 22 : strict === 'live' ? 32 : 26;
  const darkClipFloor = isFlexible ? 0.78 : strict === 'live' ? 0.68 : 0.74;
  const brightCeil = isFlexible ? 242 : strict === 'live' ? 235 : 240;
  const brightClipCeil = isFlexible ? 0.72 : strict === 'live' ? 0.62 : 0.68;
  const contrastFloor = isFlexible ? 9 : 11;

  const tooDark = metrics.meanLuma < darkFloor || metrics.darkClipRatio > darkClipFloor;
  const tooBright = metrics.meanLuma > brightCeil || metrics.brightClipRatio > brightClipCeil;
  const lowContrast = metrics.stdLuma < contrastFloor;
  const lightingOk = !tooDark && !tooBright && !lowContrast;
  const lightingCondition: FaceLightingCondition = tooDark
    ? 'too_dark'
    : tooBright
      ? 'too_bright'
      : lowContrast
        ? 'low_contrast'
        : metrics.meanLuma < 82
          ? 'dim'
          : metrics.meanLuma > 188
            ? 'bright'
            : metrics.stdLuma < 34
              ? 'uneven'
              : 'ok';

  if (tooDark) {
    return {
      ok: false,
      positionOk: false,
      poseOk: false,
      clarityOk: false,
      lightingOk: false,
      lightingCondition,
      poseProgress: 0,
      primaryIssue: 'Lighting is too dark to read your face. Turn on a soft front light or move closer to a window.',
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
      lightingCondition,
      poseProgress: 0,
      primaryIssue: 'Image is washed out by glare. Angle slightly away from direct bright light.',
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
      lightingCondition,
      poseProgress: 0,
      primaryIssue: 'Picture looks hazy or flat. Clean the camera lens and face a gentle light source.',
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
      lightingCondition,
      poseProgress: 0,
      primaryIssue:
        input.source === 'camera'
          ? 'No clear face detected. Position your face inside the oval.'
          : 'No clear face found in this photo. Choose a clear portrait photo.',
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
      lightingCondition,
      poseProgress: 0,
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
  const edgePadX = isFlexible || isAngledTarget ? 0.015 : strict === 'live' ? 0.025 : 0.015;
  const edgePadY = isFlexible || isAngledTarget ? 0.012 : strict === 'live' ? 0.02 : 0.012;
  const minW =
    input.source === 'camera'
      ? isFlexible
        ? 0.16
        : isAngledTarget
          ? 0.18
          : strict === 'live'
            ? 0.21
            : 0.17
      : 0.14;
  const minH =
    input.source === 'camera'
      ? isFlexible
        ? 0.20
        : isAngledTarget
          ? 0.22
          : strict === 'live'
            ? 0.25
            : 0.21
      : 0.18;
  const maxW = input.source === 'camera' ? (strict === 'live' && !isFlexible ? 0.74 : 0.82) : 0.86;
  const maxH = input.source === 'camera' ? (strict === 'live' && !isFlexible ? 0.85 : 0.91) : 0.92;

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
    const tolX = isFlexible ? 0.24 : isAngledTarget ? 0.21 : strict === 'live' ? 0.17 : 0.22;
    const tolY = isFlexible ? 0.25 : isAngledTarget ? 0.22 : strict === 'live' ? 0.19 : 0.24;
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

  // 4. Head pose evaluation (supports front, guided angles, and flexible natural verification)
  // Verified against @vladmandic/human Euler angles on unmirrored frame:
  // - Turn physical LEFT (toward left side of mirrored preview): yawDeg < 0
  // - Turn physical RIGHT (toward right side of mirrored preview): yawDeg > 0
  // - Tilt UP (chin raised): pitchDeg < 0
  // - Tilt DOWN (chin lowered): pitchDeg > 0
  const minFaceScore = isAngledTarget ? 0.44 : isFlexible ? 0.42 : 0.52;
  const minBoxScore = isAngledTarget || isFlexible ? 0.40 : 0.45;
  let poseIssue: {code: FaceQualityIssueCode; text: string} | null = null;
  let poseProgress = 0;

  if (!face.hasMesh || face.faceScore < minFaceScore || face.boxScore < minBoxScore) {
    poseIssue = {
      code: 'low_confidence',
      text: 'Facial features are partly hidden or unclear. Remove sunglasses, masks, or hats.',
    };
    poseProgress = 0;
  } else if (targetPose === 'flexible') {
    const maxYaw = strict === 'live' ? 34 : 38;
    const maxPitch = strict === 'live' ? 28 : 32;
    const maxRoll = strict === 'live' ? 24 : 28;
    if (Math.abs(face.yawDeg) > maxYaw) {
      poseIssue = {
        code: 'pose_yaw',
        text: 'Turn slightly closer toward the camera so both eyes are visible.',
      };
      poseProgress = Math.max(0.2, 1 - (Math.abs(face.yawDeg) - maxYaw) / 25);
    } else if (Math.abs(face.pitchDeg) > maxPitch) {
      poseIssue = {
        code: 'pose_pitch',
        text: 'Tilt your head slightly closer to level with the camera.',
      };
      poseProgress = Math.max(0.2, 1 - (Math.abs(face.pitchDeg) - maxPitch) / 25);
    } else if (Math.abs(face.rollDeg) > maxRoll) {
      poseIssue = {
        code: 'pose_roll',
        text: 'Straighten your head tilt slightly for a clearer check.',
      };
      poseProgress = Math.max(0.2, 1 - (Math.abs(face.rollDeg) - maxRoll) / 25);
    } else {
      poseProgress = 1;
    }
  } else if (targetPose === 'left') {
    const minTurn = strict === 'live' ? 10 : 7;
    const maxTurn = strict === 'live' ? 36 : 42;
    const maxPitch = strict === 'live' ? 22 : 26;
    const maxRoll = strict === 'live' ? 20 : 24;
    const turnedLeft = -face.yawDeg;
    if (turnedLeft < minTurn) {
      poseIssue = {
        code: 'pose_yaw',
        text: 'Slowly turn your head slightly to your left.',
      };
      poseProgress = Math.max(0.08, Math.min(0.92, Math.max(0, turnedLeft) / minTurn));
    } else if (turnedLeft > maxTurn) {
      poseIssue = {
        code: 'pose_yaw',
        text: 'Turn slightly back toward the center — just a gentle angle left.',
      };
      poseProgress = 0.65;
    } else if (Math.abs(face.pitchDeg) > maxPitch) {
      poseIssue = {
        code: 'pose_pitch',
        text: 'Keep your chin level while turning slightly left.',
      };
      poseProgress = 0.7;
    } else if (Math.abs(face.rollDeg) > maxRoll) {
      poseIssue = {
        code: 'pose_roll',
        text: 'Keep your head upright while turning slightly left.',
      };
      poseProgress = 0.7;
    } else {
      poseProgress = 1;
    }
  } else if (targetPose === 'right') {
    const minTurn = strict === 'live' ? 10 : 7;
    const maxTurn = strict === 'live' ? 36 : 42;
    const maxPitch = strict === 'live' ? 22 : 26;
    const maxRoll = strict === 'live' ? 20 : 24;
    const turnedRight = face.yawDeg;
    if (turnedRight < minTurn) {
      poseIssue = {
        code: 'pose_yaw',
        text: 'Slowly turn your head slightly to your right.',
      };
      poseProgress = Math.max(0.08, Math.min(0.92, Math.max(0, turnedRight) / minTurn));
    } else if (turnedRight > maxTurn) {
      poseIssue = {
        code: 'pose_yaw',
        text: 'Turn slightly back toward the center — just a gentle angle right.',
      };
      poseProgress = 0.65;
    } else if (Math.abs(face.pitchDeg) > maxPitch) {
      poseIssue = {
        code: 'pose_pitch',
        text: 'Keep your chin level while turning slightly right.',
      };
      poseProgress = 0.7;
    } else if (Math.abs(face.rollDeg) > maxRoll) {
      poseIssue = {
        code: 'pose_roll',
        text: 'Keep your head upright while turning slightly right.',
      };
      poseProgress = 0.7;
    } else {
      poseProgress = 1;
    }
  } else if (targetPose === 'up') {
    const minTilt = strict === 'live' ? 8 : 5;
    const maxTilt = strict === 'live' ? 30 : 36;
    const maxYaw = strict === 'live' ? 20 : 24;
    const tiltedUp = -face.pitchDeg;
    if (tiltedUp < minTilt) {
      poseIssue = {
        code: 'pose_pitch',
        text: 'Gently raise your chin slightly upward.',
      };
      poseProgress = Math.max(0.08, Math.min(0.92, Math.max(0, tiltedUp) / minTilt));
    } else if (tiltedUp > maxTilt) {
      poseIssue = {
        code: 'pose_pitch',
        text: 'Lower your chin slightly — just a gentle upward tilt.',
      };
      poseProgress = 0.65;
    } else if (Math.abs(face.yawDeg) > maxYaw) {
      poseIssue = {
        code: 'pose_yaw',
        text: 'Face forward while tilting your chin slightly up.',
      };
      poseProgress = 0.7;
    } else {
      poseProgress = 1;
    }
  } else if (targetPose === 'down') {
    const minTilt = strict === 'live' ? 8 : 5;
    const maxTilt = strict === 'live' ? 30 : 36;
    const maxYaw = strict === 'live' ? 20 : 24;
    const tiltedDown = face.pitchDeg;
    if (tiltedDown < minTilt) {
      poseIssue = {
        code: 'pose_pitch',
        text: 'Gently lower your chin slightly downward.',
      };
      poseProgress = Math.max(0.08, Math.min(0.92, Math.max(0, tiltedDown) / minTilt));
    } else if (tiltedDown > maxTilt) {
      poseIssue = {
        code: 'pose_pitch',
        text: 'Raise your chin slightly — just a gentle downward tilt.',
      };
      poseProgress = 0.65;
    } else if (Math.abs(face.yawDeg) > maxYaw) {
      poseIssue = {
        code: 'pose_yaw',
        text: 'Face forward while tilting your chin slightly down.',
      };
      poseProgress = 0.7;
    } else {
      poseProgress = 1;
    }
  } else {
    // 'front'
    const maxYaw = strict === 'live' ? 15 : 19;
    const maxPitch = strict === 'live' ? 15 : 19;
    const maxRoll = strict === 'live' ? 13 : 17;
    if (Math.abs(face.yawDeg) > maxYaw) {
      poseIssue = {
        code: 'pose_yaw',
        text: 'Look straight ahead — your head is turned to the side.',
      };
      poseProgress = Math.max(0.2, 1 - (Math.abs(face.yawDeg) - maxYaw) / 20);
    } else if (Math.abs(face.pitchDeg) > maxPitch) {
      poseIssue = {
        code: 'pose_pitch',
        text: 'Look level at the camera — keep your chin straight.',
      };
      poseProgress = Math.max(0.2, 1 - (Math.abs(face.pitchDeg) - maxPitch) / 20);
    } else if (Math.abs(face.rollDeg) > maxRoll) {
      poseIssue = {
        code: 'pose_roll',
        text: 'Keep your head upright and level without tilting sideways.',
      };
      poseProgress = Math.max(0.2, 1 - (Math.abs(face.rollDeg) - maxRoll) / 20);
    } else {
      poseProgress = 1;
    }
  }

  // 5. Sharpness & blur evaluation on the face crop
  // Slightly relaxed in flexible / dim-light conditions so low-light smoothing doesn't block valid users.
  const minLapVar = isFlexible ? 26 : strict === 'live' ? 32 : 28;
  const minP95Grad = isFlexible ? 7 : strict === 'live' ? 9 : 7;
  const isBlurry =
    metrics.lapVariance < minLapVar ||
    metrics.p95Gradient < minP95Grad ||
    (metrics.lapVariance < (isFlexible ? 32 : 40) && metrics.p95Gradient < (isFlexible ? 9 : 11));

  let clarityIssue: {code: FaceQualityIssueCode; text: string} | null = null;
  if (face.faceScore < minFaceScore || face.boxScore < minBoxScore) {
    clarityIssue = {
      code: 'low_confidence',
      text: 'Face picture is unclear or obscured. Ensure your full face is visible.',
    };
  } else if (isBlurry) {
    clarityIssue = {
      code: 'blurry',
      text:
        input.source === 'camera'
          ? 'Picture looks blurry or out of focus. Hold steady for a moment.'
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
    lightingCondition,
    poseProgress,
    primaryIssue: primary ? primary.text : null,
    issueCode: primary ? primary.code : null,
    faceCount: input.faceCount,
    boxRaw: face.boxRaw,
    poseDeg,
    metrics,
  };
}
