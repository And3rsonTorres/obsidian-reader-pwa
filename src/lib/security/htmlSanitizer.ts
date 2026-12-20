/**
 * Client-side HTML sanitization utilities following the native Sanitizer API
 * (`Element.prototype.setHTML()`) with a lazy-loaded DOMPurify fallback for
 * browsers without native support (such as Safari).
 */

export type SanitizerProfile = 'epub' | 'markdown';

const EPUB_ALLOWED_ELEMENTS = [
  'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
  'p', 'div', 'span', 'br', 'hr',
  'blockquote', 'pre', 'code',
  'strong', 'b', 'em', 'i', 'u', 's', 'del', 'ins', 'small', 'sub', 'sup', 'mark', 'abbr', 'cite', 'q',
  'ul', 'ol', 'li', 'dl', 'dt', 'dd',
  'table', 'thead', 'tbody', 'tfoot', 'tr', 'th', 'td', 'caption', 'colgroup', 'col',
  'figure', 'figcaption', 'img', 'a',
  'section', 'article', 'aside', 'header', 'footer', 'nav', 'main', 'details', 'summary',
];

const EPUB_ALLOWED_ATTRS = [
  'id', 'class', 'title', 'alt', 'src', 'href', 'colspan', 'rowspan', 'lang', 'dir',
];

const MARKDOWN_ALLOWED_ELEMENTS = [
  'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
  'p', 'div', 'span', 'br', 'hr',
  'blockquote', 'pre', 'code',
  'strong', 'b', 'em', 'i', 'del',
  'ul', 'ol', 'li',
  'a', 'input',
];

const MARKDOWN_ALLOWED_ATTRS = [
  'class', 'href', 'type', 'checked', 'disabled',
];

const FORBIDDEN_PARSE_TAGS = new Set([
  'SCRIPT', 'STYLE', 'IFRAME', 'FRAME', 'FRAMESET', 'OBJECT', 'EMBED', 'APPLET',
  'FORM', 'INPUT', 'TEXTAREA', 'SELECT', 'BUTTON', 'BASE', 'META', 'LINK',
  'SVG', 'MATH', 'TEMPLATE', 'NOSCRIPT', 'AUDIO', 'VIDEO', 'SOURCE', 'TRACK',
]);

let domPurifyPromise: Promise<typeof import('dompurify').default> | null = null;

function loadDOMPurify() {
  // Code-split DOMPurify so browsers with native Sanitizer API never download it
  domPurifyPromise ??= import('dompurify').then((mod) => mod.default ?? (mod as unknown as typeof import('dompurify').default));
  return domPurifyPromise;
}

/**
 * Escapes HTML special characters including both double and single quotes.
 */
export function escapeHtml(input: string): string {
  return String(input)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function isSafeEpubSrc(raw: string): boolean {
  const val = raw.trim().toLowerCase();
  if (!val) return false;
  // Allow only locally extracted EPUB blob URLs or safe raster data URIs (block remote tracking pixels & SVG)
  if (val.startsWith('blob:')) return true;
  if (/^data:image\/(png|jpe?g|gif|webp|avif);base64,/i.test(val)) return true;
  return false;
}

function isSafeHref(raw: string): boolean {
  const val = raw.trim().toLowerCase();
  if (!val) return false;
  if (val.startsWith('#')) return true;
  if (val.startsWith('https://') || val.startsWith('http://') || val.startsWith('mailto:')) return true;
  return false;
}

/**
 * Scrubs dangerous URLs and links post-sanitization inside a live DOM container
 * (defense-in-depth across both native Sanitizer API and DOMPurify).
 */
function hardenSanitizedContainer(container: HTMLElement, profile: SanitizerProfile): void {
  const imgs = container.querySelectorAll('img');
  imgs.forEach((img) => {
    const src = img.getAttribute('src') || '';
    if (!isSafeEpubSrc(src)) {
      img.removeAttribute('src');
    }
    img.setAttribute('loading', 'lazy');
    img.setAttribute('referrerpolicy', 'no-referrer');
  });

  const anchors = container.querySelectorAll('a');
  anchors.forEach((a) => {
    const rawHref = a.getAttribute('href') || '';
    const normHref = rawHref.trim().toLowerCase();
    if (!isSafeHref(rawHref)) {
      a.removeAttribute('href');
    } else if (normHref.startsWith('http://') || normHref.startsWith('https://')) {
      a.setAttribute('href', rawHref.trim());
      a.setAttribute('target', '_blank');
      a.setAttribute('rel', 'noopener noreferrer');
    }
  });

  if (profile === 'markdown') {
    const inputs = container.querySelectorAll('input');
    inputs.forEach((input) => {
      if (input.getAttribute('type') !== 'checkbox') {
        input.remove();
      } else {
        input.setAttribute('disabled', '');
      }
    });
  }
}

/**
 * Parse-time EPUB HTML sanitizer (defense-in-depth inside epubParser before chapter storage).
 * Strips active elements, event handlers, stylesheets, remote tracking URLs, and script URIs.
 */
export function sanitizeEpubHtmlDocument(rawHtml: string): string {
  if (!rawHtml) return '';
  if (typeof DOMParser === 'undefined') return escapeHtml(rawHtml);

  const parser = new DOMParser();
  const doc = parser.parseFromString(rawHtml, 'text/html');
  const body = doc.body;
  if (!body) return '';

  const walkAndClean = (root: Element) => {
    const children = Array.from(root.children);
    for (const child of children) {
      if (FORBIDDEN_PARSE_TAGS.has(child.tagName.toUpperCase())) {
        child.remove();
        continue;
      }

      // Clean attributes
      for (const attr of Array.from(child.attributes)) {
        const name = attr.name.toLowerCase();
        if (name.startsWith('on') || name === 'style' || name === 'srcdoc' || name === 'formaction') {
          child.removeAttribute(attr.name);
          continue;
        }
        if (name === 'src' && !isSafeEpubSrc(attr.value)) {
          child.removeAttribute(attr.name);
          continue;
        }
        if (name === 'href' && !isSafeHref(attr.value)) {
          child.removeAttribute(attr.name);
          continue;
        }
        if (!EPUB_ALLOWED_ATTRS.includes(name)) {
          child.removeAttribute(attr.name);
        }
      }

      walkAndClean(child);
    }
  };

  walkAndClean(body);
  return body.innerHTML;
}

/**
 * Safely renders untrusted HTML into an element using the native browser Sanitizer API
 * (`Element.prototype.setHTML`) when available, falling back to lazy-loaded DOMPurify
 * configured to match native Sanitizer stripping behavior.
 */
export async function safeSetHTML(
  el: HTMLElement,
  html: string,
  profile: SanitizerProfile
): Promise<void> {
  const elements = profile === 'epub' ? EPUB_ALLOWED_ELEMENTS : MARKDOWN_ALLOWED_ELEMENTS;
  const attributes = profile === 'epub' ? EPUB_ALLOWED_ATTRS : MARKDOWN_ALLOWED_ATTRS;

  if (!html) {
    el.textContent = '';
    return;
  }

  if (typeof Element !== 'undefined' && 'setHTML' in Element.prototype) {
    const target = el as HTMLElement & {
      setHTML: (
        input: string,
        options?: { sanitizer?: { elements?: string[]; attributes?: string[] } }
      ) => void;
    };
    target.setHTML(html, { sanitizer: { elements, attributes } });
  } else {
    const DOMPurify = await loadDOMPurify();
    el.innerHTML = DOMPurify.sanitize(html, {
      ALLOWED_TAGS: [...elements, '#text'],
      ALLOWED_ATTR: attributes,
      // Match native Sanitizer API: strip aria-*/data-* and disallowed element content
      ALLOW_ARIA_ATTR: false,
      ALLOW_DATA_ATTR: false,
      KEEP_CONTENT: false,
      ALLOWED_URI_REGEXP: /^(?:blob:|https?:|mailto:|#|data:image\/(?:png|jpe?g|gif|webp|avif);base64,)/i,
    });
  }

  hardenSanitizedContainer(el, profile);
}
