import postcssCascadeLayers from '@csstools/postcss-cascade-layers';
import postcssColorMixFunction from '@csstools/postcss-color-mix-function';
import postcssOklabFunction from '@csstools/postcss-oklab-function';
import autoprefixer from 'autoprefixer';
import postcss, {type AtRule, type Declaration, type Plugin, type Root} from 'postcss';
import postcssLogical from 'postcss-logical';
import type {Plugin as VitePlugin} from 'vite';

export const LEGACY_BROWSERSLIST = [
  'chrome >= 70',
  'safari >= 13',
  'ios_saf >= 13',
  'firefox >= 78',
  'android >= 7',
  'samsung >= 10',
  'edge >= 79',
  'opera >= 57',
];

function splitTopLevelCommas(input: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let start = 0;
  let quote: string | null = null;
  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    if (ch === '\\') {
      i++;
      continue;
    }
    if (quote) {
      if (ch === quote) quote = null;
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      continue;
    }
    if (ch === '(' || ch === '[') depth++;
    else if (ch === ')' || ch === ']') depth = Math.max(0, depth - 1);
    else if (ch === ',' && depth === 0) {
      parts.push(input.slice(start, i).trim());
      start = i + 1;
    }
  }
  parts.push(input.slice(start).trim());
  return parts.filter(Boolean);
}

function findMatchingParen(input: string, openIndex: number): number {
  let depth = 0;
  let quote: string | null = null;
  for (let i = openIndex; i < input.length; i++) {
    const ch = input[i];
    if (ch === '\\') {
      i++;
      continue;
    }
    if (quote) {
      if (ch === quote) quote = null;
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      continue;
    }
    if (ch === '(') depth++;
    else if (ch === ')') {
      depth--;
      if (depth === 0) return i;
    }
  }
  return -1;
}

/**
 * Expands a single CSS selector containing `:where(...)` or `:is(...)` into
 * legacy-compatible selector list equivalents (supported in Chrome 70+,
 * Safari 13+, Firefox 78+, Android WebView 70+).
 */
function expandPseudoSelector(selector: string): string[] {
  const match = /:(where|is)\(/.exec(selector);
  if (!match) return [selector];

  const start = match.index;
  const openParen = start + match[0].length - 1;
  const closeParen = findMatchingParen(selector, openParen);
  if (closeParen === -1) return [selector];

  const prefix = selector.slice(0, start);
  const inner = selector.slice(openParen + 1, closeParen);
  const suffix = selector.slice(closeParen + 1);

  const innerParts = splitTopLevelCommas(inner);
  const expanded: string[] = [];

  for (const part of innerParts) {
    // Special case: Tailwind dark variant `&.dark, .dark *`
    // In `.foo:where(.dark, .dark *)`, we want `.dark.foo` and `.dark .foo`
    // so dark mode styles match correctly in browsers without :where().
    if (inner.replace(/\s+/g, ' ').trim() === '.dark, .dark *' && prefix.trim().length > 0) {
      const target = prefix.trim();
      if (part === '.dark') {
        expanded.push(`.dark${target}${suffix}`);
      } else if (part === '.dark *') {
        expanded.push(`.dark ${target}${suffix}`);
      } else {
        expanded.push(`${prefix}${part}${suffix}`);
      }
      continue;
    }

    // Standard expansion: `prefix + part + suffix`
    const combined = `${prefix}${part}${suffix}`.replace(/\s{2,}/g, ' ').trim();
    expanded.push(combined);
  }

  // Recursively expand any remaining :where()/:is() inside each expanded selector.
  const finalList: string[] = [];
  for (const candidate of expanded) {
    if (/:(where|is)\(/.test(candidate) && candidate !== selector) {
      finalList.push(...expandPseudoSelector(candidate));
    } else {
      finalList.push(candidate);
    }
  }
  return finalList;
}

function expandModernPseudosPlugin(): Plugin {
  return {
    postcssPlugin: 'huduma-expand-modern-pseudos',
    Rule(rule) {
      if (!rule.selector.includes(':where(') && !rule.selector.includes(':is(')) return;
      const out: string[] = [];
      for (const part of splitTopLevelCommas(rule.selector)) {
        out.push(...expandPseudoSelector(part));
      }
      const deduped = [...new Set(out.map((s) => s.trim()).filter(Boolean))];
      if (deduped.length > 0) {
        rule.selector = deduped.join(', ');
      }
    },
  };
}
expandModernPseudosPlugin.postcss = true;

/**
 * Tailwind v4 wraps `@property` fallback initial values inside a complex
 * `@supports (((-webkit-hyphens: none)) ...)` block. Some older WebViews fail
 * to evaluate nested/relative-color `@supports` conditions. Unwrapping that
 * block inside `@layer properties` guarantees safe defaults for Chrome 70–84,
 * Safari 13–15.3, and Firefox 78–127.
 */
function unwrapTailwindPropertyFallbacksPlugin(): Plugin {
  return {
    postcssPlugin: 'huduma-unwrap-tw-property-fallbacks',
    AtRule: {
      supports(atRule: AtRule) {
        const params = atRule.params.replace(/\s+/g, ' ').trim();
        const isTwPropertyFallback =
          params.includes('margin-trim') &&
          params.includes('rgb(from red r g b)') &&
          atRule.parent?.type === 'atrule' &&
          (atRule.parent as AtRule).name === 'layer' &&
          (atRule.parent as AtRule).params.trim() === 'properties';
        if (isTwPropertyFallback && atRule.nodes) {
          atRule.replaceWith(atRule.nodes);
        }
      },
    },
  };
}
unwrapTailwindPropertyFallbacksPlugin.postcss = true;

/**
 * Converts 4-digit (#rgba) and 8-digit (#rrggbbaa) hex colors to `rgba()`
 * for compatibility with Chrome < 62, Safari < 10, and older Android WebViews.
 */
function hexAlphaToRgba(hex: string): string {
  const clean = hex.slice(1);
  if (clean.length === 4) {
    const r = parseInt(clean[0] + clean[0], 16);
    const g = parseInt(clean[1] + clean[1], 16);
    const b = parseInt(clean[2] + clean[2], 16);
    const a = Number((parseInt(clean[3] + clean[3], 16) / 255).toFixed(4));
    return `rgba(${r}, ${g}, ${b}, ${a})`;
  }
  if (clean.length === 8) {
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    const a = Number((parseInt(clean.slice(6, 8), 16) / 255).toFixed(4));
    return `rgba(${r}, ${g}, ${b}, ${a})`;
  }
  return hex;
}

function hexAlphaFallbackPlugin(): Plugin {
  const hexAlphaRegex = /#([0-9a-fA-F]{8}|[0-9a-fA-F]{4})\b/g;
  return {
    postcssPlugin: 'huduma-hex-alpha-to-rgba',
    Declaration(decl: Declaration) {
      if (!decl.value.includes('#')) return;
      const updated = decl.value.replace(hexAlphaRegex, (match) => hexAlphaToRgba(match));
      if (updated !== decl.value) {
        decl.value = updated;
      }
    },
  };
}
hexAlphaFallbackPlugin.postcss = true;

/**
 * Expands CSS `inset`, `inset-inline`, and `inset-block` shorthands into
 * physical `top`/`right`/`bottom`/`left` properties (with the modern property
 * preserved after as progressive enhancement).
 */
function insetFallbackPlugin(): Plugin {
  return {
    postcssPlugin: 'huduma-inset-fallback',
    Declaration(decl: Declaration) {
      const prop = decl.prop.toLowerCase();
      if (prop === 'inset') {
        const parts = decl.value.trim().split(/\s+/);
        let top = parts[0];
        let right = parts[1] ?? top;
        let bottom = parts[2] ?? top;
        let left = parts[3] ?? right;
        if (parts.length >= 1 && parts.length <= 4) {
          decl.cloneBefore({prop: 'top', value: top});
          decl.cloneBefore({prop: 'right', value: right});
          decl.cloneBefore({prop: 'bottom', value: bottom});
          decl.cloneBefore({prop: 'left', value: left});
        }
      } else if (prop === 'inset-inline') {
        const parts = decl.value.trim().split(/\s+/);
        const start = parts[0];
        const end = parts[1] ?? start;
        if (parts.length >= 1 && parts.length <= 2) {
          decl.cloneBefore({prop: 'left', value: start});
          decl.cloneBefore({prop: 'right', value: end});
        }
      } else if (prop === 'inset-block') {
        const parts = decl.value.trim().split(/\s+/);
        const start = parts[0];
        const end = parts[1] ?? start;
        if (parts.length >= 1 && parts.length <= 2) {
          decl.cloneBefore({prop: 'top', value: start});
          decl.cloneBefore({prop: 'bottom', value: end});
        }
      }
    },
  };
}
insetFallbackPlugin.postcss = true;

/**
 * Ensures older browsers receive `-webkit-backdrop-filter` before every
 * `backdrop-filter`, and removes duplicate identical fallback declarations.
 */
function ensureWebkitBackdropPlugin(): Plugin {
  return {
    postcssPlugin: 'huduma-webkit-backdrop-filter',
    Declaration(decl: Declaration) {
      if (decl.prop !== 'backdrop-filter') return;
      const hasWebkit =
        decl.parent?.nodes?.some(
          (n) => n.type === 'decl' && n.prop === '-webkit-backdrop-filter' && n.value === decl.value
        ) ?? false;
      if (!hasWebkit) {
        decl.cloneBefore({prop: '-webkit-backdrop-filter', value: decl.value});
      }
    },
  };
}
ensureWebkitBackdropPlugin.postcss = true;

/**
 * Removes empty `@supports` blocks left over if any nested rules were unwrapped.
 */
function pruneEmptyAtRulesPlugin(): Plugin {
  return {
    postcssPlugin: 'huduma-prune-empty-at-rules',
    OnceExit(root: Root) {
      root.walkAtRules((atRule) => {
        if (atRule.nodes && atRule.nodes.length === 0) {
          atRule.remove();
        }
      });
    },
  };
}
pruneEmptyAtRulesPlugin.postcss = true;

/**
 * Replaces `color-mix(in oklab, currentcolor P%, transparent)` when used as a
 * placeholder color without an `@supports` wrapper by providing a crisp
 * legacy `rgba()` fallback right before it.
 */
function currentColorMixFallbackPlugin(): Plugin {
  const mixRegex = /color-mix\(\s*in\s+(?:oklab|srgb)\s*,\s*currentcolor\s+([\d.]+)%\s*,\s*transparent\s*\)/i;
  return {
    postcssPlugin: 'huduma-currentcolor-mix-fallback',
    Declaration(decl: Declaration) {
      if (!mixRegex.test(decl.value)) return;
      // Only add a fallback if we aren't already inside an @supports (color: color-mix(...)) block
      let parent = decl.parent;
      while (parent) {
        if (parent.type === 'atrule' && (parent as AtRule).name === 'supports' && (parent as AtRule).params.includes('color-mix')) {
          return;
        }
        parent = parent.parent as typeof parent;
      }
      const match = mixRegex.exec(decl.value);
      if (!match) return;
      const alpha = Math.max(0, Math.min(1, parseFloat(match[1]) / 100));
      decl.cloneBefore({value: `rgba(115, 115, 115, ${Number(alpha.toFixed(3))})`});
    },
  };
}
currentColorMixFallbackPlugin.postcss = true;

/**
 * Normalizes `oklch(L C none)` (used by Tailwind v4 for neutral grays) to
 * `oklch(L C 0)` so `@csstools/postcss-oklab-function` converts all 54 palette
 * shades cleanly to sRGB `rgb(...)`.
 *
 * Also avoids `preserve: true` on custom properties (`--color-*`), because CSS
 * custom properties do not validate token syntax at declaration time — leaving
 * a second `--color-red-500: oklch(...)` line after `--color-red-500: rgb(...)`
 * would overwrite the fallback and break colors in Chrome < 111 / Safari < 15.4
 * / Firefox < 113.
 */
function normalizeOklchNonePlugin(): Plugin {
  const noneHueRegex = /oklch\(([^)]*?)\bnone\b([^)]*)\)/gi;
  return {
    postcssPlugin: 'huduma-normalize-oklch-none',
    Declaration(decl: Declaration) {
      if (!decl.value.includes('oklch(')) return;
      const updated = decl.value.replace(noneHueRegex, (_m, before: string, after: string) => {
        return `oklch(${before}0${after})`;
      });
      if (updated !== decl.value) {
        decl.value = updated;
      }
    },
  };
}
normalizeOklchNonePlugin.postcss = true;

export async function transformCssForLegacyBrowsers(rawCss: string, from?: string): Promise<string> {
  const processor = postcss([
    unwrapTailwindPropertyFallbacksPlugin(),
    expandModernPseudosPlugin(),
    postcssCascadeLayers({onRevertLayerKeyword: 'warn'}),
    postcssLogical(),
    insetFallbackPlugin(),
    normalizeOklchNonePlugin(),
    postcssOklabFunction({preserve: false}),
    postcssColorMixFunction({preserve: true}),
    currentColorMixFallbackPlugin(),
    hexAlphaFallbackPlugin(),
    ensureWebkitBackdropPlugin(),
    autoprefixer({
      overrideBrowserslist: LEGACY_BROWSERSLIST,
      flexbox: 'no-2009',
    }),
    pruneEmptyAtRulesPlugin(),
  ]);

  const result = await processor.process(rawCss, {from});
  return result.css;
}

export function legacyCssCompatPlugin(): VitePlugin {
  let isBuild = true;
  return {
    name: 'huduma-legacy-css-compat',
    enforce: 'post',
    configResolved(config) {
      isBuild = config.command === 'build';
    },
    async transform(code, id) {
      if (isBuild) return null;
      const cleanId = id.split('?')[0];
      if (!cleanId.endsWith('.css')) return null;
      // Only transform raw CSS; skip Vite JS-wrapped CSS modules.
      const trimmed = code.trimStart();
      if (
        !trimmed ||
        trimmed.includes('__vite__css') ||
        trimmed.startsWith('import ') ||
        trimmed.startsWith('export ')
      ) {
        return null;
      }
      const transformed = await transformCssForLegacyBrowsers(code, cleanId);
      return {code: transformed, map: null};
    },
    async generateBundle(_options, bundle) {
      for (const [fileName, asset] of Object.entries(bundle)) {
        if (asset.type !== 'asset' || !fileName.endsWith('.css')) continue;
        const source =
          typeof asset.source === 'string'
            ? asset.source
            : Buffer.from(asset.source).toString('utf8');
        const transformed = await transformCssForLegacyBrowsers(source, fileName);
        asset.source = transformed;
      }
    },
  };
}
