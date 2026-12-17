import React from 'react';

export interface InlineEditorStyle {
  bold?: boolean;
  italic?: boolean;
  strike?: boolean;
  code?: boolean;
  dim?: boolean;
  link?: boolean;
  quote?: boolean;
  heading?: boolean;
  codeBlock?: boolean;
}

export interface InlineEditorSegment {
  text: string;
  style: InlineEditorStyle;
}

export interface RenderMarkdownOptions {
  /** Renders plain text outside inline code and markdown links (e.g. bare URLs and @mentions). */
  renderPlain: (chunk: string, keyPrefix: string) => React.ReactNode;
  /** Renders a validated [label](url) link. Return null to fall back to literal text. */
  renderLink: (label: React.ReactNode, href: string, key: string) => React.ReactNode | null;
  /** Optional inline trailing node (such as "(edited)") attached to the final text block when possible. */
  trailing?: React.ReactNode;
}

const ESCAPABLE_CHARS = new Set(['*', '_', '~', '`', '\\', '[', ']', '(', ')', '>']);
const MAX_INLINE_DEPTH = 4;

function isWhitespace(ch: string | undefined): boolean {
  return !ch || ch === ' ' || ch === '\t' || ch === '\n' || ch === '\r';
}

function isWordChar(ch: string | undefined): boolean {
  if (!ch) return false;
  const code = ch.charCodeAt(0);
  return (
    (code >= 48 && code <= 57) ||
    (code >= 65 && code <= 90) ||
    (code >= 97 && code <= 122)
  );
}

function countRun(src: string, start: number, end: number, ch: string): number {
  let i = start;
  while (i < end && src[i] === ch) i++;
  return i - start;
}

/** Validates a markdown link destination so only safe http(s) URLs are accepted. */
export function normalizeSafeMarkdownUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 2048) return null;
  // Reject ASCII control characters that could smuggle schemes in loose parsers.
  for (let i = 0; i < trimmed.length; i++) {
    const c = trimmed.charCodeAt(i);
    if (c <= 0x1f || c === 0x7f) return null;
  }
  if (!/^https?:\/\//i.test(trimmed)) return null;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:' ? parsed.toString() : null;
  } catch {
    return null;
  }
}

/** Returns the end index of a bare http(s):// URL starting at `start`, or -1. */
function matchBareUrlEnd(src: string, start: number, end: number, stopAtParen = false): number {
  const prev = start > 0 ? src[start - 1] : '';
  if (prev && !isWhitespace(prev) && prev !== '(' && prev !== '[' && prev !== '<') return -1;
  const slice = src.slice(start, Math.min(end, start + 8)).toLowerCase();
  if (!slice.startsWith('http://') && !slice.startsWith('https://')) return -1;
  let i = start;
  let openParens = 0;
  while (i < end) {
    const ch = src[i];
    if (isWhitespace(ch) || ch === '<' || ch === '>' || ch === '"' || ch === "'") break;
    if (ch === '(') {
      openParens++;
    } else if (ch === ')') {
      if (stopAtParen && openParens === 0) break;
      if (openParens > 0) openParens--;
    }
    i++;
  }
  // Leave trailing markdown emphasis markers outside the URL so `*see https://x.com*` closes cleanly.
  while (i > start + 8) {
    const tail = src[i - 1];
    if (tail === '*' || tail === '~' || tail === '`' || (tail === '_' && !isWordChar(src[i]))) {
      i--;
    } else {
      break;
    }
  }
  return i > start + 8 ? i : -1;
}

/**
 * Matches an inline markdown link `[label](url)` starting at `start` within `[start, end)`.
 * Returns null if malformed or if the destination is not a safe http(s) URL.
 */
function matchMarkdownLink(
  src: string,
  start: number,
  end: number,
): {labelStart: number; labelEnd: number; urlStart: number; urlEnd: number; next: number; href: string} | null {
  if (src[start] !== '[') return null;
  let i = start + 1;
  while (i < end) {
    const ch = src[i];
    if (ch === '\\' && i + 1 < end) {
      i += 2;
      continue;
    }
    if (ch === '[' || ch === '\n' || ch === '\r') return null;
    if (ch === ']') break;
    i++;
  }
  if (i >= end || src[i] !== ']' || i === start + 1) return null;
  const labelEnd = i;
  if (labelEnd + 1 >= end || src[labelEnd + 1] !== '(') return null;
  const urlStart = labelEnd + 2;
  let j = urlStart;
  let parenDepth = 0;
  while (j < end) {
    const ch = src[j];
    if (ch === '\\' && j + 1 < end) {
      j += 2;
      continue;
    }
    if (isWhitespace(ch)) return null;
    if (ch === '(') {
      parenDepth++;
    } else if (ch === ')') {
      if (parenDepth === 0) break;
      parenDepth--;
    }
    j++;
  }
  if (j >= end || src[j] !== ')' || j === urlStart) return null;
  const rawUrl = src.slice(urlStart, j);
  const href = normalizeSafeMarkdownUrl(rawUrl);
  if (!href) return null;
  return {labelStart: start + 1, labelEnd, urlStart, urlEnd: j, next: j + 1, href};
}

/** Finds a matching closing run of `tickLen` backticks starting at or after `from`. */
function findClosingBackticks(src: string, from: number, end: number, tickLen: number): number {
  let i = from;
  while (i < end) {
    if (src[i] === '`') {
      const run = countRun(src, i, end, '`');
      if (run === tickLen && i > from) return i;
      i += run;
    } else {
      i++;
    }
  }
  return -1;
}

/**
 * Finds the closing index for an inline emphasis delimiter (`*`, `**`, `***`, `_`, `__`, `~~`)
 * opened at `openStart` (whose content begins at `openStart + delimLen`).
 */
function findClosingDelimiter(
  src: string,
  openStart: number,
  end: number,
  ch: '*' | '_' | '~',
  delimLen: number,
): number {
  const contentStart = openStart + delimLen;
  let i = contentStart;
  let pendingInnerDoubleStar = false;

  while (i < end) {
    const cur = src[i];
    if (cur === '\\' && i + 1 < end) {
      i += 2;
      continue;
    }
    if (cur === '`') {
      const tickRun = countRun(src, i, end, '`');
      const closeTick = findClosingBackticks(src, i + tickRun, end, tickRun);
      i = closeTick !== -1 ? closeTick + tickRun : i + tickRun;
      continue;
    }
    if (cur === 'h' || cur === 'H') {
      const urlEnd = matchBareUrlEnd(src, i, end);
      if (urlEnd !== -1) {
        i = urlEnd;
        continue;
      }
    }
    if (cur === '[') {
      const link = matchMarkdownLink(src, i, end);
      if (link) {
        i = link.next;
        continue;
      }
    }
    if (cur === ch) {
      const run = countRun(src, i, end, ch);
      const prev = src[i - 1];
      const afterRun = i + run < end ? src[i + run] : '';
      const canClose = i > contentStart && !isWhitespace(prev) && (ch !== '_' || !isWordChar(afterRun));

      if (ch === '*') {
        if (run <= 3) {
          if (delimLen === 1) {
            if (run === 2 && !pendingInnerDoubleStar && afterRun && !isWhitespace(afterRun)) {
              pendingInnerDoubleStar = true;
              i += run;
              continue;
            }
            if (run === 2 && pendingInnerDoubleStar && canClose) {
              pendingInnerDoubleStar = false;
              i += run;
              continue;
            }
            if (canClose && run >= 1) {
              // For `*foo **bar***`, leave the leading `**` inside for the nested bold span.
              return i + (run - 1);
            }
          } else if (delimLen === 2) {
            if (canClose && run >= 2) {
              // For `**foo *bar***`, leave the leading `*` inside for the nested italic span.
              return i + (run - 2);
            }
          } else if (delimLen === 3) {
            if (canClose && run === 3) return i;
          }
        }
      } else {
        if (canClose && run === delimLen) return i;
      }
      i += run;
      continue;
    }
    i++;
  }
  return -1;
}

function canOpenDelimiter(
  src: string,
  start: number,
  end: number,
  ch: '*' | '_' | '~',
  run: number,
): boolean {
  const maxRun = ch === '*' ? 3 : 2;
  if (run < 1 || run > maxRun) return false;
  if (ch === '~' && run !== 2) return false;
  if (start + run >= end) return false;
  const next = src[start + run];
  if (isWhitespace(next)) return false;
  if (ch === '_') {
    const prev = start > 0 ? src[start - 1] : '';
    if (isWordChar(prev)) return false;
  }
  return true;
}

/** Matches a fenced code block line (``` or longer) and returns its tick length and optional info. */
function matchFenceLine(line: string): {ticks: number; lang: string} | null {
  const trimmed = line.replace(/\r$/, '');
  if (!trimmed.startsWith('```')) return null;
  const ticks = countRun(trimmed, 0, trimmed.length, '`');
  const rest = trimmed.slice(ticks).trim();
  // CommonMark: backtick info strings cannot contain backticks.
  if (rest.includes('`')) return null;
  return {ticks, lang: rest};
}

function isClosingFenceLine(line: string, ticks: number): boolean {
  const trimmed = line.replace(/\r$/, '').trimEnd();
  if (!trimmed.startsWith('`'.repeat(ticks))) return false;
  return countRun(trimmed, 0, trimmed.length, '`') >= ticks && trimmed.replace(/`/g, '') === '';
}

function stylesEqual(a: InlineEditorStyle, b: InlineEditorStyle): boolean {
  return (
    Boolean(a.bold) === Boolean(b.bold) &&
    Boolean(a.italic) === Boolean(b.italic) &&
    Boolean(a.strike) === Boolean(b.strike) &&
    Boolean(a.code) === Boolean(b.code) &&
    Boolean(a.dim) === Boolean(b.dim) &&
    Boolean(a.link) === Boolean(b.link) &&
    Boolean(a.quote) === Boolean(b.quote) &&
    Boolean(a.heading) === Boolean(b.heading) &&
    Boolean(a.codeBlock) === Boolean(b.codeBlock)
  );
}

function pushSegment(out: InlineEditorSegment[], text: string, style: InlineEditorStyle): void {
  if (!text) return;
  const last = out[out.length - 1];
  if (last && stylesEqual(last.style, style)) {
    last.text += text;
  } else {
    out.push({text, style});
  }
}

function scanInlineSegments(
  src: string,
  start: number,
  end: number,
  base: InlineEditorStyle,
  out: InlineEditorSegment[],
  depth: number,
): void {
  let i = start;
  let plainStart = start;

  const flushPlain = (to: number) => {
    if (to > plainStart) {
      pushSegment(out, src.slice(plainStart, to), base);
    }
  };

  while (i < end) {
    const ch = src[i];

    if (ch === '\\' && i + 1 < end && ESCAPABLE_CHARS.has(src[i + 1])) {
      flushPlain(i);
      pushSegment(out, '\\', {dim: true});
      pushSegment(out, src[i + 1], base);
      i += 2;
      plainStart = i;
      continue;
    }

    if (ch === 'h' || ch === 'H') {
      const urlEnd = matchBareUrlEnd(src, i, end);
      if (urlEnd !== -1) {
        flushPlain(i);
        pushSegment(out, src.slice(i, urlEnd), {...base, link: true});
        i = urlEnd;
        plainStart = i;
        continue;
      }
    }

    if (ch === '`') {
      const tickRun = countRun(src, i, end, '`');
      const closeTick = findClosingBackticks(src, i + tickRun, end, tickRun);
      if (closeTick !== -1) {
        flushPlain(i);
        pushSegment(out, src.slice(i, i + tickRun), {dim: true});
        pushSegment(out, src.slice(i + tickRun, closeTick), {code: true});
        pushSegment(out, src.slice(closeTick, closeTick + tickRun), {dim: true});
        i = closeTick + tickRun;
        plainStart = i;
        continue;
      }
      i += tickRun;
      continue;
    }

    if (ch === '[' && depth < MAX_INLINE_DEPTH) {
      const link = matchMarkdownLink(src, i, end);
      if (link) {
        flushPlain(i);
        pushSegment(out, '[', {dim: true});
        scanInlineSegments(src, link.labelStart, link.labelEnd, {...base, link: true}, out, depth + 1);
        pushSegment(out, src.slice(link.labelEnd, link.next), {dim: true});
        i = link.next;
        plainStart = i;
        continue;
      }
    }

    if ((ch === '*' || ch === '_' || ch === '~') && depth < MAX_INLINE_DEPTH) {
      const run = countRun(src, i, end, ch);
      if (canOpenDelimiter(src, i, end, ch, run)) {
        const closePos = findClosingDelimiter(src, i, end, ch, run);
        if (closePos !== -1) {
          flushPlain(i);
          const nextStyle: InlineEditorStyle = {...base};
          if (ch === '~') {
            nextStyle.strike = true;
          } else if (run === 1) {
            nextStyle.italic = true;
          } else if (run === 2) {
            nextStyle.bold = true;
          } else if (run === 3) {
            nextStyle.bold = true;
            nextStyle.italic = true;
          }
          pushSegment(out, src.slice(i, i + run), {dim: true});
          scanInlineSegments(src, i + run, closePos, nextStyle, out, depth + 1);
          pushSegment(out, src.slice(closePos, closePos + run), {dim: true});
          i = closePos + run;
          plainStart = i;
          continue;
        }
      }
      i += run;
      continue;
    }

    i++;
  }

  flushPlain(end);
}

/**
 * Splits `text` into styled segments for the live inline-formatted composer mirror.
 * Guaranteed lossless: `segments.map(s => s.text).join('') === text`.
 */
export function parseInlineEditorSegments(text: string): InlineEditorSegment[] {
  if (!text) return [];
  const out: InlineEditorSegment[] = [];

  // Collect exact line ranges including trailing `\n` characters so nothing is ever lost.
  const lines: Array<{start: number; contentEnd: number; end: number}> = [];
  let pos = 0;
  while (pos < text.length) {
    const nl = text.indexOf('\n', pos);
    if (nl === -1) {
      lines.push({start: pos, contentEnd: text.length, end: text.length});
      break;
    }
    lines.push({start: pos, contentEnd: nl, end: nl + 1});
    pos = nl + 1;
  }

  // Pre-match only closed fenced code blocks so unclosed fences stay plain until completed.
  const closedFenceRanges = new Map<number, number>();
  for (let li = 0; li < lines.length; li++) {
    const lineText = text.slice(lines[li].start, lines[li].contentEnd);
    const fence = matchFenceLine(lineText);
    if (!fence) continue;
    for (let lj = li + 1; lj < lines.length; lj++) {
      if (isClosingFenceLine(text.slice(lines[lj].start, lines[lj].contentEnd), fence.ticks)) {
        closedFenceRanges.set(li, lj);
        li = lj;
        break;
      }
    }
  }

  for (let li = 0; li < lines.length; li++) {
    const {start, contentEnd, end} = lines[li];
    const fenceClose = closedFenceRanges.get(li);
    if (fenceClose !== undefined) {
      pushSegment(out, text.slice(start, contentEnd), {dim: true, codeBlock: true});
      pushSegment(out, text.slice(contentEnd, end), {});
      for (let lj = li + 1; lj < fenceClose; lj++) {
        pushSegment(out, text.slice(lines[lj].start, lines[lj].contentEnd), {codeBlock: true});
        pushSegment(out, text.slice(lines[lj].contentEnd, lines[lj].end), {});
      }
      const closeLine = lines[fenceClose];
      pushSegment(out, text.slice(closeLine.start, closeLine.contentEnd), {dim: true, codeBlock: true});
      pushSegment(out, text.slice(closeLine.contentEnd, closeLine.end), {});
      li = fenceClose;
      continue;
    }

    const lineText = text.slice(start, contentEnd);
    let bodyStart = start;
    let base: InlineEditorStyle = {};

    const headingMatch = /^(#{1,3}[ \t]+)/.exec(lineText);
    const quoteMatch = !headingMatch ? /^(>[ \t]?)/.exec(lineText) : null;
    const ulMatch = !headingMatch && !quoteMatch ? /^([-*][ \t]+)/.exec(lineText) : null;
    const olMatch = !headingMatch && !quoteMatch && !ulMatch ? /^(\d{1,3}\.[ \t]+)/.exec(lineText) : null;

    if (headingMatch && headingMatch[1].length < lineText.length) {
      pushSegment(out, headingMatch[1], {dim: true});
      bodyStart = start + headingMatch[1].length;
      base = {heading: true};
    } else if (quoteMatch) {
      pushSegment(out, quoteMatch[1], {dim: true});
      bodyStart = start + quoteMatch[1].length;
      base = {quote: true};
    } else if (ulMatch) {
      pushSegment(out, ulMatch[1], {dim: true});
      bodyStart = start + ulMatch[1].length;
    } else if (olMatch) {
      pushSegment(out, olMatch[1], {dim: true});
      bodyStart = start + olMatch[1].length;
    }

    if (bodyStart < contentEnd) {
      scanInlineSegments(text, bodyStart, contentEnd, base, out, 0);
    }
    if (contentEnd < end) {
      pushSegment(out, text.slice(contentEnd, end), {});
    }
  }

  return out;
}

interface OpenDelimiterEntry {
  delim: string;
  ch: '*' | '_' | '~' | '`' | ')';
  contentStart: number;
}

/**
 * Returns the faint ghost-text closing delimiter suggested at `caret` (for `Tab` autocomplete),
 * or `null` when nothing should be suggested.
 */
export function getMarkdownClosingSuggestion(text: string, caret: number): string | null {
  if (!text) return null;
  const pos = Math.max(0, Math.min(caret, text.length));
  const before = text.slice(0, pos);
  const after = text.slice(pos);

  const lineEndRel = after.indexOf('\n');
  const lineAfter = lineEndRel === -1 ? after : after.slice(0, lineEndRel);
  const lineStart = before.lastIndexOf('\n') + 1;
  const lineBefore = before.slice(lineStart);

  // 1. Check whether the caret is inside an unclosed fenced code block.
  const prevLines = before.slice(0, lineStart > 0 ? lineStart - 1 : 0).split('\n');
  let openFenceTicks = 0;
  if (lineStart > 0) {
    for (const ln of prevLines) {
      if (openFenceTicks === 0) {
        const fence = matchFenceLine(ln);
        if (fence) openFenceTicks = fence.ticks;
      } else if (isClosingFenceLine(ln, openFenceTicks)) {
        openFenceTicks = 0;
      }
    }
  }

  if (openFenceTicks > 0) {
    // Only suggest closing the fence when already on a blank line or typing backticks at line start,
    // so the ghost text renders visibly on the current line without clipping.
    if (lineAfter.length > 0) return null;
    const afterLines = lineEndRel === -1 ? [] : after.slice(lineEndRel + 1).split('\n');
    for (const ln of afterLines) {
      if (isClosingFenceLine(ln, openFenceTicks)) return null;
    }
    const clean = lineBefore.replace(/\r$/, '');
    if (clean === '') return '`'.repeat(openFenceTicks);
    if (/^`+$/.test(clean) && clean.length < openFenceTicks) {
      return '`'.repeat(openFenceTicks - clean.length);
    }
    return null;
  }

  // Only show inline suggestions when there is no trailing text on the current line
  // (avoids shifting text after the caret or duplicating an existing closing marker).
  if (!lineBefore || lineAfter.length > 0) return null;

  // Don't suggest inline backticks while starting a fenced code block (``` or ```lang).
  if (/^`{3,}/.test(lineBefore)) return null;

  // Skip leading block markers so `* item` isn't mistaken for an italic opener.
  let scanStart = 0;
  const blockPrefix = /^(?:#{1,3}[ \t]+|>[ \t]?|[-*][ \t]+|\d{1,3}\.[ \t]+)/.exec(lineBefore);
  if (blockPrefix) scanStart = blockPrefix[0].length;
  if (scanStart >= lineBefore.length) return null;

  const stack: OpenDelimiterEntry[] = [];
  let i = scanStart;
  const len = lineBefore.length;

  while (i < len) {
    const top = stack[stack.length - 1];
    const ch = lineBefore[i];

    // Inside inline code, only matching backticks close the span.
    if (top && top.ch === '`') {
      if (ch === '`') {
        const run = countRun(lineBefore, i, len, '`');
        if (run === top.delim.length && i > top.contentStart) {
          stack.pop();
        } else if (i + run === len && run < top.delim.length && i > top.contentStart) {
          const inner = lineBefore.slice(top.contentStart, i);
          return inner.trim().length > 0 ? '`'.repeat(top.delim.length - run) : null;
        }
        i += run;
      } else {
        i++;
      }
      continue;
    }

    // Inside a markdown link destination `[label](url`.
    if (top && top.ch === ')') {
      if (ch === ')') {
        stack.pop();
        i++;
        continue;
      }
      if (isWhitespace(ch)) {
        stack.pop();
        i++;
        continue;
      }
      i++;
      continue;
    }

    if (ch === '\\' && i + 1 < len) {
      i += 2;
      continue;
    }

    if (ch === 'h' || ch === 'H') {
      const urlEnd = matchBareUrlEnd(lineBefore, i, len);
      if (urlEnd !== -1) {
        i = urlEnd;
        continue;
      }
    }

    if (ch === '[') {
      const complete = matchMarkdownLink(lineBefore, i, len);
      if (complete) {
        i = complete.next;
        continue;
      }
      // Check for an in-progress `[label](https://...`
      let closeBracket = i + 1;
      while (closeBracket < len) {
        const bc = lineBefore[closeBracket];
        if (bc === '\\' && closeBracket + 1 < len) {
          closeBracket += 2;
          continue;
        }
        if (bc === '[') {
          closeBracket = len;
          break;
        }
        if (bc === ']') break;
        closeBracket++;
      }
      if (closeBracket < len && closeBracket > i + 1 && lineBefore[closeBracket + 1] === '(') {
        stack.push({delim: ')', ch: ')', contentStart: closeBracket + 2});
        i = closeBracket + 2;
        continue;
      }
      i++;
      continue;
    }

    if (ch === '`') {
      const run = countRun(lineBefore, i, len, '`');
      if (run <= 2) {
        stack.push({delim: '`'.repeat(run), ch: '`', contentStart: i + run});
      }
      i += run;
      continue;
    }

    if (ch === '*' || ch === '_' || ch === '~') {
      const run = countRun(lineBefore, i, len, ch);
      const maxRun = ch === '*' ? 3 : 2;
      if (run > maxRun || (ch === '~' && run === 1 && (!top || top.ch !== '~'))) {
        i += run;
        continue;
      }
      const prev = i > 0 ? lineBefore[i - 1] : '';
      const next = i + run < len ? lineBefore[i + run] : '';
      const canClose = !isWhitespace(prev) && (ch !== '_' || !isWordChar(next));
      const atEnd = i + run === len;

      // Try closing matching open delimiters from the top of the stack.
      if (canClose) {
        if (ch === '*') {
          let remaining = run;
          let matchedAny = false;
          // First check if a single `*` run can pop/partially close matching top `*` entries.
          while (remaining > 0 && stack.length > 0) {
            const curTop = stack[stack.length - 1];
            if (curTop.ch !== '*' || i <= curTop.contentStart) break;
            if (remaining >= curTop.delim.length) {
              remaining -= curTop.delim.length;
              stack.pop();
              matchedAny = true;
            } else if (atEnd) {
              return '*'.repeat(curTop.delim.length - remaining);
            } else {
              break;
            }
          }
          if (matchedAny) {
            // If leftover `*` remain and precede non-space text, ignore or treat as plain.
            i += run;
            continue;
          }
          // Also check if `run` matches a deeper `*` entry when an inner marker was abandoned.
          if (atEnd) {
            for (let si = stack.length - 1; si >= 0; si--) {
              const entry = stack[si];
              if (entry.ch === '*' && i > entry.contentStart) {
                if (run === entry.delim.length) {
                  stack.length = si;
                  matchedAny = true;
                  break;
                }
                if (run < entry.delim.length) {
                  return '*'.repeat(entry.delim.length - run);
                }
              }
            }
            if (matchedAny) {
              i += run;
              continue;
            }
          }
        } else {
          // `_`, `__`, `~~`
          let matchedIdx = -1;
          for (let si = stack.length - 1; si >= 0; si--) {
            if (stack[si].ch === ch && i > stack[si].contentStart) {
              matchedIdx = si;
              break;
            }
          }
          if (matchedIdx !== -1) {
            const entry = stack[matchedIdx];
            if (run === entry.delim.length) {
              stack.length = matchedIdx;
              i += run;
              continue;
            }
            if (atEnd && run < entry.delim.length) {
              return ch.repeat(entry.delim.length - run);
            }
          }
        }
      }

      // Otherwise try opening a new delimiter.
      const canOpen =
        next !== '' &&
        !isWhitespace(next) &&
        (ch !== '~' || run === 2) &&
        (ch !== '_' || !isWordChar(prev));
      if (canOpen) {
        stack.push({delim: ch.repeat(run), ch, contentStart: i + run});
      }
      i += run;
      continue;
    }

    i++;
  }

  if (stack.length === 0) return null;
  const top = stack[stack.length - 1];
  const inner = lineBefore.slice(top.contentStart);
  if (!inner) return null;

  if (top.ch === '`') {
    return inner.trim().length > 0 ? top.delim : null;
  }
  if (top.ch === ')') {
    return /^https?:\/\/\S+$/i.test(inner) ? ')' : null;
  }
  // Closing `*`, `_`, `~` is only valid when not directly preceded by whitespace.
  if (isWhitespace(lineBefore[len - 1])) return null;
  return top.delim;
}

/** Renders a single line of inline markdown into safe React nodes (zero raw HTML). */
function renderInlineLine(
  src: string,
  start: number,
  end: number,
  options: RenderMarkdownOptions,
  keyPrefix: string,
  depth: number,
): React.ReactNode[] {
  const out: React.ReactNode[] = [];
  let i = start;
  let plainBuf = '';
  let k = 0;

  const flushPlain = () => {
    if (!plainBuf) return;
    out.push(
      <React.Fragment key={`${keyPrefix}p${k++}`}>
        {options.renderPlain(plainBuf, `${keyPrefix}p${k}_`)}
      </React.Fragment>,
    );
    plainBuf = '';
  };

  while (i < end) {
    const ch = src[i];

    if (ch === '\\' && i + 1 < end && ESCAPABLE_CHARS.has(src[i + 1])) {
      plainBuf += src[i + 1];
      i += 2;
      continue;
    }

    if (ch === 'h' || ch === 'H') {
      const urlEnd = matchBareUrlEnd(src, i, end);
      if (urlEnd !== -1) {
        plainBuf += src.slice(i, urlEnd);
        i = urlEnd;
        continue;
      }
    }

    if (ch === '`') {
      const tickRun = countRun(src, i, end, '`');
      const closeTick = findClosingBackticks(src, i + tickRun, end, tickRun);
      if (closeTick !== -1) {
        flushPlain();
        let code = src.slice(i + tickRun, closeTick);
        // CommonMark strips one leading & trailing space when both exist and code isn't all spaces.
        if (code.length >= 2 && code.startsWith(' ') && code.endsWith(' ') && code.trim().length > 0) {
          code = code.slice(1, -1);
        }
        out.push(
          <code
            key={`${keyPrefix}c${k++}`}
            className="rounded bg-neutral-200/75 px-1 py-px font-mono text-[0.86em] text-red-700 dark:bg-neutral-800 dark:text-red-300"
          >
            {code}
          </code>,
        );
        i = closeTick + tickRun;
        continue;
      }
      plainBuf += src.slice(i, i + tickRun);
      i += tickRun;
      continue;
    }

    if (ch === '[' && depth < MAX_INLINE_DEPTH) {
      const link = matchMarkdownLink(src, i, end);
      if (link) {
        const labelNodes = renderInlineLine(
          src,
          link.labelStart,
          link.labelEnd,
          {
            ...options,
            // Avoid nesting bare URL anchors inside an explicit markdown link label.
            renderPlain: (chunk, kp) => <React.Fragment key={kp}>{chunk}</React.Fragment>,
          },
          `${keyPrefix}l${k}_`,
          depth + 1,
        );
        const rendered = options.renderLink(labelNodes, link.href, `${keyPrefix}l${k++}`);
        if (rendered !== null) {
          flushPlain();
          out.push(rendered);
          i = link.next;
          continue;
        }
      }
    }

    if ((ch === '*' || ch === '_' || ch === '~') && depth < MAX_INLINE_DEPTH) {
      const run = countRun(src, i, end, ch);
      if (canOpenDelimiter(src, i, end, ch, run)) {
        const closePos = findClosingDelimiter(src, i, end, ch, run);
        if (closePos !== -1) {
          flushPlain();
          const inner = renderInlineLine(src, i + run, closePos, options, `${keyPrefix}e${k}_`, depth + 1);
          const key = `${keyPrefix}e${k++}`;
          if (ch === '~') {
            out.push(
              <del key={key} className="line-through decoration-current">
                {inner}
              </del>,
            );
          } else if (run === 1) {
            out.push(
              <em key={key} className="italic">
                {inner}
              </em>,
            );
          } else if (run === 2) {
            out.push(
              <strong key={key} className="font-semibold">
                {inner}
              </strong>,
            );
          } else {
            out.push(
              <strong key={key} className="font-semibold italic">
                <em>{inner}</em>
              </strong>,
            );
          }
          i = closePos + run;
          continue;
        }
      }
      plainBuf += src.slice(i, i + run);
      i += run;
      continue;
    }

    plainBuf += ch;
    i++;
  }

  flushPlain();
  return out;
}

function renderLinesInline(
  lines: string[],
  options: RenderMarkdownOptions,
  keyPrefix: string,
): React.ReactNode[] {
  const out: React.ReactNode[] = [];
  for (let i = 0; i < lines.length; i++) {
    if (i > 0) out.push('\n');
    const line = lines[i];
    if (line) {
      out.push(...renderInlineLine(line, 0, line.length, options, `${keyPrefix}ln${i}_`, 0));
    }
  }
  return out;
}

type MarkdownBlock =
  | {type: 'paragraph'; lines: string[]}
  | {type: 'code'; lang: string; lines: string[]}
  | {type: 'quote'; lines: string[]}
  | {type: 'heading'; level: 1 | 2 | 3; text: string}
  | {type: 'ul'; items: string[]}
  | {type: 'ol'; start: number; items: string[]};

function isBlockStarter(lines: string[], index: number): boolean {
  const line = lines[index];
  if (!line.trim()) return true;
  if (matchFenceLine(line)) return true;
  if (/^#{1,3}[ \t]+\S/.test(line)) return true;
  if (/^>(?:[ \t]|$)/.test(line)) return true;
  if (/^[-*][ \t]+\S/.test(line) && !/^(?:---+|\*\*\*+)$/.test(line.trim())) return true;
  if (/^\d{1,3}\.[ \t]+\S/.test(line)) return true;
  return false;
}

/**
 * Safely parses and renders chat Markdown into React nodes.
 * Uses a linear-time scanner and never injects raw HTML.
 */
export function renderMarkdown(text: string, options: RenderMarkdownOptions): React.ReactNode {
  if (!text) return null;
  const normalized = text.replace(/\r\n?/g, '\n');
  const lines = normalized.split('\n');
  const blocks: MarkdownBlock[] = [];

  let i = 0;
  while (i < lines.length) {
    const line = lines[i];

    if (!line.trim()) {
      i++;
      continue;
    }

    const fence = matchFenceLine(line);
    if (fence) {
      const codeLines: string[] = [];
      let j = i + 1;
      let closed = false;
      while (j < lines.length) {
        if (isClosingFenceLine(lines[j], fence.ticks)) {
          closed = true;
          j++;
          break;
        }
        codeLines.push(lines[j]);
        j++;
      }
      if (closed || codeLines.length > 0) {
        blocks.push({type: 'code', lang: fence.lang, lines: codeLines});
        i = j;
        continue;
      }
    }

    const headingMatch = /^(#{1,3})[ \t]+(.+)$/.exec(line);
    if (headingMatch) {
      blocks.push({
        type: 'heading',
        level: headingMatch[1].length as 1 | 2 | 3,
        text: headingMatch[2],
      });
      i++;
      continue;
    }

    if (/^>(?:[ \t]|$)/.test(line)) {
      const quoteLines: string[] = [];
      while (i < lines.length && /^>(?:[ \t]|$)/.test(lines[i])) {
        quoteLines.push(lines[i].replace(/^>[ \t]?/, ''));
        i++;
      }
      blocks.push({type: 'quote', lines: quoteLines});
      continue;
    }

    if (/^[-*][ \t]+\S/.test(line) && !/^(?:---+|\*\*\*+)$/.test(line.trim())) {
      const items: string[] = [];
      while (
        i < lines.length &&
        /^[-*][ \t]+\S/.test(lines[i]) &&
        !/^(?:---+|\*\*\*+)$/.test(lines[i].trim())
      ) {
        items.push(lines[i].replace(/^[-*][ \t]+/, ''));
        i++;
      }
      blocks.push({type: 'ul', items});
      continue;
    }

    const olStart = /^(\d{1,3})\.[ \t]+\S/.exec(line);
    if (olStart) {
      const items: string[] = [];
      const startNum = Number(olStart[1]) || 1;
      while (i < lines.length && /^\d{1,3}\.[ \t]+\S/.test(lines[i])) {
        items.push(lines[i].replace(/^\d{1,3}\.[ \t]+/, ''));
        i++;
      }
      blocks.push({type: 'ol', start: startNum, items});
      continue;
    }

    const paraLines: string[] = [line];
    i++;
    while (i < lines.length && !isBlockStarter(lines, i)) {
      paraLines.push(lines[i]);
      i++;
    }
    blocks.push({type: 'paragraph', lines: paraLines});
  }

  if (blocks.length === 0) return options.trailing ?? null;

  // Fast path for normal single-paragraph chat messages so trailing tags sit strictly inline.
  if (blocks.length === 1 && blocks[0].type === 'paragraph') {
    return (
      <>
        {renderLinesInline(blocks[0].lines, options, 'b0_')}
        {options.trailing}
      </>
    );
  }

  const lastIdx = blocks.length - 1;
  return (
    <>
      {blocks.map((block, idx) => {
        const isLast = idx === lastIdx;
        const kp = `b${idx}_`;
        switch (block.type) {
          case 'paragraph':
            return (
              <div key={kp} className={idx > 0 ? 'mt-1.5' : undefined}>
                {renderLinesInline(block.lines, options, kp)}
                {isLast ? options.trailing : null}
              </div>
            );
          case 'heading': {
            const cls =
              block.level === 1
                ? 'text-[17px] font-bold leading-snug'
                : block.level === 2
                  ? 'text-[16px] font-bold leading-snug'
                  : 'text-[15px] font-semibold leading-snug';
            return (
              <div key={kp} className={`${cls} ${idx > 0 ? 'mt-2' : ''}`}>
                {renderInlineLine(block.text, 0, block.text.length, options, kp, 0)}
                {isLast ? options.trailing : null}
              </div>
            );
          }
          case 'quote':
            return (
              <blockquote
                key={kp}
                className={`border-l-2 border-neutral-300 pl-2.5 text-neutral-600 dark:border-neutral-600 dark:text-neutral-400 ${idx > 0 ? 'mt-1.5' : ''}`}
              >
                {renderLinesInline(block.lines, options, kp)}
              </blockquote>
            );
          case 'ul':
            return (
              <ul key={kp} className={`list-disc space-y-0.5 pl-5 ${idx > 0 ? 'mt-1.5' : ''}`}>
                {block.items.map((item, itemIdx) => (
                  <li key={`${kp}i${itemIdx}`} className="whitespace-pre-wrap">
                    {renderInlineLine(item, 0, item.length, options, `${kp}i${itemIdx}_`, 0)}
                  </li>
                ))}
              </ul>
            );
          case 'ol':
            return (
              <ol
                key={kp}
                start={block.start}
                className={`list-decimal space-y-0.5 pl-5 ${idx > 0 ? 'mt-1.5' : ''}`}
              >
                {block.items.map((item, itemIdx) => (
                  <li key={`${kp}i${itemIdx}`} className="whitespace-pre-wrap">
                    {renderInlineLine(item, 0, item.length, options, `${kp}i${itemIdx}_`, 0)}
                  </li>
                ))}
              </ol>
            );
          case 'code': {
            const safeLang = /^[A-Za-z0-9_+#.-]{1,20}$/.test(block.lang) ? block.lang : '';
            return (
              <pre
                key={kp}
                className={`overflow-x-auto rounded-lg border border-neutral-200 bg-neutral-100/90 px-3 py-2 font-mono text-[13px] leading-[1.45] text-neutral-900 dark:border-neutral-800 dark:bg-neutral-950/90 dark:text-neutral-100 ${idx > 0 ? 'mt-1.5' : ''}`}
              >
                {safeLang && (
                  <span className="mb-1 block select-none text-[10px] font-sans font-medium uppercase tracking-wider text-neutral-400 dark:text-neutral-500">
                    {safeLang}
                  </span>
                )}
                <code className="whitespace-pre">{block.lines.join('\n')}</code>
              </pre>
            );
          }
        }
      })}
      {blocks[lastIdx].type !== 'paragraph' && blocks[lastIdx].type !== 'heading' && options.trailing ? (
        <div className="mt-0.5">{options.trailing}</div>
      ) : null}
    </>
  );
}
