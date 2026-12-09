// Minimal DOMParser-based HTML sanitizer for rendered markdown (showdown output).
// Allowlist-based: unknown elements are unwrapped (children kept), dangerous
// elements are dropped with their content, and only safe attributes survive.

// Elements removed together with all of their content.
const DROP_TAGS = new Set([
  'script', 'style', 'iframe', 'frame', 'frameset', 'object', 'embed', 'applet',
  'form', 'textarea', 'select', 'option', 'button', 'link', 'meta', 'base',
  'svg', 'math', 'template', 'noscript', 'audio', 'video', 'source', 'track',
  'canvas', 'title', 'head',
]);

// Elements kept as-is (attributes still filtered).
const ALLOWED_TAGS = new Set([
  'a', 'abbr', 'b', 'blockquote', 'br', 'caption', 'cite', 'code', 'col',
  'colgroup', 'dd', 'del', 'details', 'div', 'dl', 'dt', 'em', 'figcaption',
  'figure', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'hr', 'i', 'img', 'input',
  'ins', 'kbd', 'li', 'mark', 'ol', 'p', 'pre', 'q', 's', 'samp', 'small',
  'span', 'strike', 'strong', 'sub', 'summary', 'sup', 'table', 'tbody', 'td',
  'tfoot', 'th', 'thead', 'tr', 'u', 'ul', 'var',
]);

const GLOBAL_ATTRS = new Set(['id', 'class', 'title', 'align', 'style']);

const TAG_ATTRS: Record<string, Set<string>> = {
  a: new Set(['href', 'name', 'target', 'rel']),
  img: new Set(['src', 'alt', 'width', 'height']),
  td: new Set(['colspan', 'rowspan']),
  th: new Set(['colspan', 'rowspan', 'scope']),
  col: new Set(['span']),
  colgroup: new Set(['span']),
  ol: new Set(['start', 'type']),
  li: new Set(['value']),
  input: new Set(['type', 'checked', 'disabled']),
  details: new Set(['open']),
};

const SAFE_SCHEMES = new Set(['http', 'https', 'mailto', 'ftp']);

// CSS properties showdown emits (table alignment, task lists).
const SAFE_STYLE_PROPS = new Set([
  'text-align', 'list-style-type', 'margin', 'vertical-align',
]);

function isSafeUrl(value: string, allowDataImage: boolean): boolean {
  // Browsers ignore control chars / whitespace inside the scheme.
  // eslint-disable-next-line no-control-regex
  const normalized = value.replace(/[\u0000- \u007f]/g, '').toLowerCase();
  const m = /^([a-z][a-z0-9+.-]*):/.exec(normalized);
  if (!m) return true; // relative URL or fragment
  const scheme = m[1];
  if (SAFE_SCHEMES.has(scheme)) return true;
  if (allowDataImage && scheme === 'data' && normalized.startsWith('data:image/')) return true;
  return false;
}

function sanitizeStyle(value: string): string {
  const kept: string[] = [];
  for (const decl of value.split(';')) {
    const idx = decl.indexOf(':');
    if (idx < 0) continue;
    const prop = decl.slice(0, idx).trim().toLowerCase();
    const val = decl.slice(idx + 1).trim();
    if (SAFE_STYLE_PROPS.has(prop) && /^[\w\s.,%#-]+$/.test(val)) {
      kept.push(`${prop}: ${val}`);
    }
  }
  return kept.join('; ');
}

function sanitizeElement(el: Element, tag: string) {
  const allowed = TAG_ATTRS[tag];
  for (const attr of Array.from(el.attributes)) {
    const name = attr.name.toLowerCase();
    if (!GLOBAL_ATTRS.has(name) && !(allowed && allowed.has(name))) {
      el.removeAttribute(attr.name);
      continue;
    }
    if (name === 'href' || name === 'src') {
      if (!isSafeUrl(attr.value, tag === 'img' && name === 'src')) {
        el.removeAttribute(attr.name);
      }
    } else if (name === 'style') {
      const style = sanitizeStyle(attr.value);
      if (style) el.setAttribute('style', style);
      else el.removeAttribute('style');
    }
  }
  if (tag === 'input') {
    // Only read-only checkboxes (task lists) are allowed.
    if ((el.getAttribute('type') || '').toLowerCase() !== 'checkbox') {
      el.remove();
      return;
    }
    el.setAttribute('disabled', '');
  }
  if (tag === 'a' && el.hasAttribute('target')) {
    el.setAttribute('rel', 'noopener noreferrer');
  }
}

function sanitizeNode(parent: Node) {
  for (const node of Array.from(parent.childNodes)) {
    if (node.nodeType === Node.TEXT_NODE) continue;
    if (node.nodeType !== Node.ELEMENT_NODE) {
      // comments, processing instructions, etc.
      parent.removeChild(node);
      continue;
    }
    const el = node as Element;
    const tag = el.tagName.toLowerCase();
    if (DROP_TAGS.has(tag)) {
      parent.removeChild(el);
      continue;
    }
    // Recurse first so unwrapped children are already clean.
    sanitizeNode(el);
    if (!ALLOWED_TAGS.has(tag)) {
      // Unknown element: keep its (sanitized) children, drop the element.
      while (el.firstChild) parent.insertBefore(el.firstChild, el);
      parent.removeChild(el);
      continue;
    }
    sanitizeElement(el, tag);
  }
}

export function sanitizeHtml(html: string): string {
  if (!html) return '';
  if (typeof DOMParser === 'undefined') return ''; // fail closed
  // DOMParser documents are inert: no script execution, no resource loading.
  const doc = new DOMParser().parseFromString(html, 'text/html');
  sanitizeNode(doc.body);
  return doc.body.innerHTML;
}

// Showdown output extension that sanitizes the generated HTML.
export const sanitizeShowdownExtension = {
  type: 'output' as const,
  filter: (text: string) => sanitizeHtml(text),
};

// Stable array to pass as `:extensions` to <VueShowdown>.
export const showdownSanitizeExtensions = [sanitizeShowdownExtension];
