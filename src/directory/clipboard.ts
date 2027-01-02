/**
 * Legacy-safe clipboard helper.
 * Uses the async Clipboard API when available (modern HTTPS browsers) and
 * falls back to an off-screen textarea + document.execCommand('copy') for
 * older Android WebViews, Safari < 13.1, and non-secure HTTP origins.
 */
export async function copyTextToClipboard(text: string): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fall through to execCommand fallback below.
    }
  }

  if (typeof document === 'undefined') return false;
  let textarea: HTMLTextAreaElement | null = null;
  try {
    textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.top = '-9999px';
    textarea.style.left = '-9999px';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.focus();
    textarea.select();
    textarea.setSelectionRange(0, text.length);
    return document.execCommand('copy');
  } catch {
    return false;
  } finally {
    if (textarea && textarea.parentNode) {
      textarea.parentNode.removeChild(textarea);
    }
  }
}

export function buildWhatsAppShareUrl(text: string): string {
  return `https://wa.me/?text=${encodeURIComponent(text)}`;
}

export function buildSmsShareUrl(text: string): string {
  // Modern iOS & Android handle `sms:?&body=` or `sms:?body=`; `sms:?body=` is
  // the most widely supported across Android and newer iOS devices.
  return `sms:?body=${encodeURIComponent(text)}`;
}
