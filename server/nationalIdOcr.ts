import fs from 'fs';
import path from 'path';
import sharp from 'sharp';
import {createWorker, OEM, PSM, type Worker} from 'tesseract.js';
import {
  validateKenyanNationalId,
  type NationalIdKind,
} from '../src/lib/nationalId.ts';

export interface KenyanIdOcrExtraction {
  extractedIdNumber: string | null;
  idKind: NationalIdKind | null;
  confidence: 'high' | 'medium' | 'low' | 'none';
  matchedLabel: 'id_number' | 'maisha_namba' | 'unlabeled' | null;
  candidates: string[];
  durationMs: number;
}

const OCR_TIMEOUT_MS = 10_000;
const OCR_TARGET_WIDTH = 1200;

let workerPromise: Promise<Worker> | null = null;
let ocrQueue: Promise<void> = Promise.resolve();

function enqueueOcr<T>(task: () => Promise<T>): Promise<T> {
  const next = ocrQueue.then(task, task);
  ocrQueue = next.then(
    () => undefined,
    () => undefined,
  );
  return next;
}

function resolveLocalTrainedDataDir(): string {
  const fastDir = path.resolve(
    process.cwd(),
    'node_modules/@tesseract.js-data/eng/4.0.0_best_int',
  );
  if (fs.existsSync(path.join(fastDir, 'eng.traineddata.gz'))) {
    return fastDir;
  }
  const standardDir = path.resolve(
    process.cwd(),
    'node_modules/@tesseract.js-data/eng/4.0.0',
  );
  return standardDir;
}

async function getWarmOcrWorker(): Promise<Worker> {
  if (workerPromise) return workerPromise;

  workerPromise = (async () => {
    const langPath = resolveLocalTrainedDataDir();
    if (!fs.existsSync(path.join(langPath, 'eng.traineddata.gz'))) {
      throw new Error('Local English OCR language model is missing.');
    }

    const worker = await createWorker('eng', OEM.LSTM_ONLY, {
      langPath,
      gzip: true,
      cacheMethod: 'none',
      logger: () => {},
      errorHandler: () => {},
    });

    await worker.setParameters({
      tessedit_pageseg_mode: PSM.AUTO,
      preserve_interword_spaces: '1',
      user_defined_dpi: '220',
    });

    return worker;
  })().catch((err) => {
    workerPromise = null;
    throw err;
  });

  return workerPromise;
}

/** Pre-warms the local Tesseract WASM worker at server startup so first ID upload is instant. */
export async function warmOcrEngine(): Promise<void> {
  const worker = await getWarmOcrWorker();
  await enqueueOcr(async () => {
    const blank = await sharp({
      create: {
        width: 120,
        height: 40,
        channels: 3,
        background: {r: 255, g: 255, b: 255},
      },
    })
      .png()
      .toBuffer();
    await worker.recognize(blank, {}, {text: true});
  });
}

function normalizeNumericTokenConfusables(raw: string): string {
  return raw
    .replace(/[OoQD]/g, '0')
    .replace(/[Il|!]/g, '1')
    .replace(/[Zz]/g, '2')
    .replace(/[Ss$]/g, '5')
    .replace(/B/g, '8');
}

function stripDatesAndPhones(text: string): string {
  return text
    // Strip dates like 14.05.1995, 14/05/1995, 14-05-1995
    .replace(/\b\d{1,2}[./-]\d{1,2}[./-](?:19|20)\d{2}\b/g, ' ')
    // Strip spaced dates like 14 05 1995
    .replace(/\b(?:0?[1-9]|[12]\d|3[01])\s+(?:0?[1-9]|1[0-2])\s+(?:19|20)\d{2}\b/g, ' ')
    // Strip Kenyan phone numbers (+2547..., 2547..., 07..., 01...)
    .replace(/(?:\+?254|0)[17]\d{8}\b/g, ' ');
}

interface CandidateMatch {
  normalized: string;
  idKind: NationalIdKind;
  score: number;
  matchedLabel: 'id_number' | 'maisha_namba' | 'unlabeled';
}

const ID_LABEL_RE =
  /\b(?:[1I]D\s*(?:NO|NUM|NUMB?ER|N0)|IDENTITY\s*(?:NO|NUMBER)|N[1I]D\s*(?:NO|NUMBER)|ID\s*N[0O])\b/i;
const MAISHA_LABEL_RE = /\bMA[1I]SHA\s*(?:NO|NUM|NUMBER|NAMBA)?\b/i;
const SERIAL_LABEL_RE = /\b(?:SER[1I]AL\s*(?:NO|NUM|NUMBER)?|S\s*\/\s*NO|SERIAL)\b/i;
const DOB_OR_ISSUE_RE = /\b(?:DATE\s*OF|BIRTH|ISSUE|EXPIRY|DISTRICT|SEX)\b/i;

function extractDigitCandidatesFromSegment(segment: string): string[] {
  const cleaned = stripDatesAndPhones(segment);
  const found: string[] = [];

  // 1) Pure contiguous digit runs (7-9 digits)
  const directMatches = cleaned.matchAll(/\b(\d{7,9})\b/g);
  for (const m of directMatches) {
    if (m[1]) found.push(m[1]);
  }

  // 2) Grouped digits common on Maisha cards or OCR splits (e.g. "3456 7890" or "123 456 789")
  const groupedMatches = cleaned.matchAll(/\b(\d{3,5}[\s-]\d{3,5}(?:[\s-]\d{3})?)\b/g);
  for (const m of groupedMatches) {
    const compact = m[1].replace(/[\s-]/g, '');
    if (compact.length >= 7 && compact.length <= 9) {
      found.push(compact);
    }
  }

  // 3) Mixed confusable OCR digit runs (at least 5 genuine digits out of 7-9 chars)
  const mixedMatches = cleaned.matchAll(/\b([0-9OoQDIl|!ZzSs$B]{7,9})\b/g);
  for (const m of mixedMatches) {
    const raw = m[1];
    const digitCount = (raw.match(/\d/g) || []).length;
    if (digitCount < 5) continue;
    const repaired = normalizeNumericTokenConfusables(raw);
    if (/^\d{7,9}$/.test(repaired)) {
      found.push(repaired);
    }
  }

  return found;
}

/**
 * Scores and picks the most likely Kenyan National ID (7-8 digits) or Maisha Namba (9 digits)
 * from raw OCR text recognized on the front of the card.
 */
export function parseKenyanIdFromOcrText(rawText: string): {
  best: CandidateMatch | null;
  candidates: string[];
} {
  if (!rawText || !rawText.trim()) {
    return {best: null, candidates: []};
  }

  const lines = rawText
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

  const scored = new Map<string, CandidateMatch>();

  const registerCandidate = (
    rawDigits: string,
    score: number,
    matchedLabel: CandidateMatch['matchedLabel'],
  ) => {
    const check = validateKenyanNationalId(rawDigits);
    if (!check.valid || !check.kind) return;

    // Older 7-8 digit National IDs almost never begin with 0; penalize unless explicitly labeled
    let adjustedScore = score;
    if (check.normalized.startsWith('0') && matchedLabel === 'unlabeled') {
      adjustedScore -= 18;
    }

    const prev = scored.get(check.normalized);
    if (!prev || adjustedScore > prev.score) {
      scored.set(check.normalized, {
        normalized: check.normalized,
        idKind: check.kind,
        score: adjustedScore,
        matchedLabel: prev && prev.score > adjustedScore ? prev.matchedLabel : matchedLabel,
      });
    }
  };

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    const prevLine = i > 0 ? lines[i - 1] : '';

    // Handle rows containing BOTH "SERIAL NUMBER: 234567890" and "ID NUMBER: 34567890"
    const idMatch = ID_LABEL_RE.exec(line);
    const maishaMatch = MAISHA_LABEL_RE.exec(line);
    const serialMatch = SERIAL_LABEL_RE.exec(line);

    if (maishaMatch) {
      const after = line.slice(maishaMatch.index + maishaMatch[0].length);
      const afterHits = extractDigitCandidatesFromSegment(after);
      for (const hit of afterHits) {
        const boost = hit.length === 9 ? 145 : 120;
        registerCandidate(hit, boost, 'maisha_namba');
      }
      if (afterHits.length === 0 && i + 1 < lines.length) {
        for (const hit of extractDigitCandidatesFromSegment(lines[i + 1])) {
          registerCandidate(hit, hit.length === 9 ? 130 : 105, 'maisha_namba');
        }
      }
    }

    if (idMatch) {
      const before = line.slice(0, idMatch.index);
      const after = line.slice(idMatch.index + idMatch[0].length);

      // Anything before "ID NUMBER" on a line with SERIAL is the serial number
      if (serialMatch && serialMatch.index < idMatch.index) {
        for (const hit of extractDigitCandidatesFromSegment(before)) {
          registerCandidate(hit, -70, 'unlabeled');
        }
      }

      const afterHits = extractDigitCandidatesFromSegment(after);
      for (const hit of afterHits) {
        const boost = hit.length === 8 || hit.length === 7 ? 140 : 125;
        registerCandidate(hit, boost, 'id_number');
      }

      // Label at end of line with digits on the very next line
      if (afterHits.length === 0 && i + 1 < lines.length) {
        for (const hit of extractDigitCandidatesFromSegment(lines[i + 1])) {
          registerCandidate(hit, 125, 'id_number');
        }
      }
    }

    // Penalize pure SERIAL lines so serial numbers never beat unlabeled/ID lines
    if (serialMatch && !idMatch && !maishaMatch) {
      for (const hit of extractDigitCandidatesFromSegment(line)) {
        registerCandidate(hit, -60, 'unlabeled');
      }
      if (extractDigitCandidatesFromSegment(line).length === 0 && i + 1 < lines.length) {
        for (const hit of extractDigitCandidatesFromSegment(lines[i + 1])) {
          registerCandidate(hit, -40, 'unlabeled');
        }
      }
      continue;
    }

    // Contextual scoring for standalone numeric lines near top of card
    const lineHits = extractDigitCandidatesFromSegment(line);
    if (lineHits.length > 0 && !idMatch && !maishaMatch) {
      const prevWasId = ID_LABEL_RE.test(prevLine);
      const prevWasMaisha = MAISHA_LABEL_RE.test(prevLine);
      const prevWasSerial = SERIAL_LABEL_RE.test(prevLine) && !prevWasId && !prevWasMaisha;

      for (const hit of lineHits) {
        if (prevWasMaisha) {
          registerCandidate(hit, hit.length === 9 ? 130 : 105, 'maisha_namba');
        } else if (prevWasId) {
          registerCandidate(hit, 125, 'id_number');
        } else if (prevWasSerial) {
          registerCandidate(hit, -40, 'unlabeled');
        } else if (DOB_OR_ISSUE_RE.test(line)) {
          registerCandidate(hit, -20, 'unlabeled');
        } else {
          // Positional heuristic: ID number usually prints higher on card & is 8 digits (or 9 for Maisha)
          const posBonus = Math.max(0, 28 - i * 4);
          const lenBonus = hit.length === 8 ? 35 : hit.length === 7 ? 24 : 20;
          registerCandidate(hit, lenBonus + posBonus, 'unlabeled');
        }
      }
    }
  }

  const ranked = Array.from(scored.values()).sort((a, b) => b.score - a.score);
  const positiveRanked = ranked.filter((item) => item.score > 0);
  const best = positiveRanked[0] ?? null;

  return {
    best,
    candidates: positiveRanked.map((item) => item.normalized),
  };
}

async function recognizeBufferText(imgBuf: Buffer, psm: PSM = PSM.AUTO): Promise<string> {
  const worker = await getWarmOcrWorker();
  return await enqueueOcr(async () => {
    await worker.setParameters({
      tessedit_pageseg_mode: psm,
      preserve_interword_spaces: '1',
    });
    const result = await Promise.race([
      worker.recognize(imgBuf, {}, {text: true}),
      new Promise<never>((_resolve, reject) =>
        setTimeout(() => reject(new Error('OCR recognition timeout')), OCR_TIMEOUT_MS),
      ),
    ]);
    return result.data.text || '';
  });
}

async function preprocessCardBand(
  uprightPngBuffer: Buffer,
  width: number,
  height: number,
  mode: 'top_band' | 'full' | 'high_contrast_top',
): Promise<Buffer> {
  const pipeline = sharp(uprightPngBuffer);
  if (mode === 'top_band' || mode === 'high_contrast_top') {
    const bandHeight = Math.max(80, Math.min(height, Math.round(height * 0.64)));
    pipeline.extract({left: 0, top: 0, width, height: bandHeight});
  }
  if (mode === 'high_contrast_top') {
    return await pipeline
      .normalise()
      .linear(1.22, -16)
      .png({compressionLevel: 1})
      .toBuffer();
  }
  return await pipeline.png({compressionLevel: 1}).toBuffer();
}

/**
 * Extracts the Kenyan National ID (7-8 digits) or Maisha Namba (9 digits) automatically
 * from an image buffer of the front of the physical ID card.
 * Optimizes speed by scanning the clean grayscale upper text band first.
 */
export async function extractKenyanIdNumberFromCardBuffer(
  buffer: Buffer,
  options?: {knownRotationDeg?: 0 | 90 | 180 | 270},
): Promise<KenyanIdOcrExtraction> {
  const startedAt = Date.now();
  const baseAngles: Array<0 | 90 | 270 | 180> = options?.knownRotationDeg
    ? [options.knownRotationDeg, 0, 90, 270]
    : [0, 90, 270];
  const uniqueAngles = Array.from(new Set(baseAngles));

  try {
    // Normalize EXIF orientation once and keep clean un-sharpened grayscale so text edges don't form halos
    const baseGray = await sharp(buffer)
      .rotate()
      .resize({
        width: OCR_TARGET_WIDTH,
        height: OCR_TARGET_WIDTH,
        fit: 'inside',
        withoutEnlargement: false,
      })
      .grayscale()
      .png({compressionLevel: 1})
      .toBuffer({resolveWithObject: true});

    let fallbackBest: {
      best: CandidateMatch;
      candidates: string[];
    } | null = null;

    // Fast path: inspect upright orientation (or known portrait rotation) first
    for (let idx = 0; idx < uniqueAngles.length; idx += 1) {
      const angle = uniqueAngles[idx];
      const oriented =
        angle === 0
          ? baseGray
          : await sharp(baseGray.data)
              .rotate(angle)
              .png({compressionLevel: 1})
              .toBuffer({resolveWithObject: true});

      const w = oriented.info.width || OCR_TARGET_WIDTH;
      const h = oriented.info.height || Math.round(OCR_TARGET_WIDTH * 0.63);

      const topBuf = await preprocessCardBand(oriented.data, w, h, 'top_band');
      const topText = await recognizeBufferText(topBuf, PSM.AUTO);
      const topParsed = parseKenyanIdFromOcrText(topText);

      if (
        topParsed.best &&
        (topParsed.best.matchedLabel === 'id_number' ||
          topParsed.best.matchedLabel === 'maisha_namba')
      ) {
        return {
          extractedIdNumber: topParsed.best.normalized,
          idKind: topParsed.best.idKind,
          confidence: 'high',
          matchedLabel: topParsed.best.matchedLabel,
          candidates: topParsed.candidates,
          durationMs: Date.now() - startedAt,
        };
      }

      if (topParsed.best && (!fallbackBest || topParsed.best.score > fallbackBest.best.score)) {
        fallbackBest = {
          best: topParsed.best,
          candidates: topParsed.candidates,
        };
      }

      // On the primary angle (idx === 0), try high-contrast top band + full card if no labeled hit yet
      if (idx === 0) {
        const hiBuf = await preprocessCardBand(oriented.data, w, h, 'high_contrast_top');
        const hiText = await recognizeBufferText(hiBuf, PSM.SPARSE_TEXT);
        const hiParsed = parseKenyanIdFromOcrText(hiText);

        if (
          hiParsed.best &&
          (hiParsed.best.matchedLabel === 'id_number' ||
            hiParsed.best.matchedLabel === 'maisha_namba')
        ) {
          return {
            extractedIdNumber: hiParsed.best.normalized,
            idKind: hiParsed.best.idKind,
            confidence: 'high',
            matchedLabel: hiParsed.best.matchedLabel,
            candidates: hiParsed.candidates,
            durationMs: Date.now() - startedAt,
          };
        }
        if (hiParsed.best && (!fallbackBest || hiParsed.best.score > fallbackBest.best.score)) {
          fallbackBest = {best: hiParsed.best, candidates: hiParsed.candidates};
        }

        // Only run full-card scan on primary orientation if top band gave nothing usable
        if (!fallbackBest) {
          const fullBuf = await preprocessCardBand(oriented.data, w, h, 'full');
          const fullText = await recognizeBufferText(fullBuf, PSM.AUTO);
          const fullParsed = parseKenyanIdFromOcrText(fullText);
          if (fullParsed.best) {
            const isLabeled =
              fullParsed.best.matchedLabel === 'id_number' ||
              fullParsed.best.matchedLabel === 'maisha_namba';
            return {
              extractedIdNumber: fullParsed.best.normalized,
              idKind: fullParsed.best.idKind,
              confidence: isLabeled ? 'high' : 'medium',
              matchedLabel: fullParsed.best.matchedLabel,
              candidates: fullParsed.candidates,
              durationMs: Date.now() - startedAt,
            };
          }
        } else {
          // If primary upright pass already gave a clean unlabeled 7-9 digit ID, don't waste time rotating!
          break;
        }
      }
    }

    if (fallbackBest) {
      return {
        extractedIdNumber: fallbackBest.best.normalized,
        idKind: fallbackBest.best.idKind,
        confidence: fallbackBest.best.score >= 45 ? 'medium' : 'low',
        matchedLabel: fallbackBest.best.matchedLabel,
        candidates: fallbackBest.candidates,
        durationMs: Date.now() - startedAt,
      };
    }

    return {
      extractedIdNumber: null,
      idKind: null,
      confidence: 'none',
      matchedLabel: null,
      candidates: [],
      durationMs: Date.now() - startedAt,
    };
  } catch {
    return {
      extractedIdNumber: null,
      idKind: null,
      confidence: 'none',
      matchedLabel: null,
      candidates: [],
      durationMs: Date.now() - startedAt,
    };
  }
}
