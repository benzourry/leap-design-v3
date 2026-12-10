import { IconLookup, icon as faIcon } from '@fortawesome/fontawesome-svg-core';
import type { IconProp } from '@fortawesome/fontawesome-svg-core';

const ESCAPES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;'
};

export function escapeHtml(value: unknown): string {
  return String(value ?? '').replace(/[&<>"']/g, character => ESCAPES[character]);
}

/** Previews live in their own document, so FontAwesome icons are rendered to SVG strings. */
export function iconHtml(icon: IconProp): string {
  const lookup: IconLookup = Array.isArray(icon)
    ? { prefix: icon[0], iconName: icon[1] }
    : typeof icon === 'string' ? { prefix: 'fas', iconName: icon } : icon;
  const rendered = faIcon(lookup);
  return rendered ? rendered.html.join('') : '';
}

/** Keeps user supplied CSS from closing the `<style>` element it is injected into. */
export function cssText(declarations: string): string {
  return (declarations ?? '').replace(/<\/?style/gi, '');
}

const BASE_CSS = `
/* The app's global stylesheet contains the document scroll, which stalls the replica mid-scroll. */
html, body { height: 100%; margin: 0; overscroll-behavior: auto; }
.svg-inline--fa { display: inline-block; width: 1em; height: 1em; vertical-align: -0.125em; }
`;

/** Global stylesheets are copied into the frame so previews keep the app's Bootstrap styling. */
function collectHostStyles(): string {
  return Array.from(document.querySelectorAll<HTMLLinkElement | HTMLStyleElement>('link[rel="stylesheet"], style'))
    // Component styles are scoped with generated attributes, so they never match inside the frame.
    .filter(element => element.tagName === 'LINK'
      || (!element.hasAttribute('ng-app-id')
        && !element.textContent?.includes('_ngcontent')
        && !element.textContent?.includes('_nghost')))
    .map(element => element.outerHTML)
    .join('\n');
}

interface PreviewDocumentOptions {
  /** Markup rendered inside `<body>`. */
  body: string;
  /** Extra CSS, appended after the app's own stylesheets. */
  css?: string;
}

export function buildPreviewDocument({ body, css = '' }: PreviewDocumentOptions): string {
  const theme = escapeHtml(document.documentElement.getAttribute('data-bs-theme') ?? 'light');
  return `<!doctype html>
<html data-bs-theme="${theme}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<base href="${escapeHtml(document.baseURI)}">
${collectHostStyles()}
<style>${BASE_CSS}${css}</style>
</head>
<body>
${body}
</body>
</html>`;
}
