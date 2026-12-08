/** Distance from the end, in pixels, still counted as the end of the content. */
const END_THRESHOLD = 32;

/**
 * True while a scroll container shows its last content. Panes that append text use this so a
 * reader who scrolled up keeps their place instead of being pushed to the end on every update.
 */
export function atScrollEnd(element: HTMLElement): boolean {
  return element.scrollHeight - element.scrollTop - element.clientHeight <= END_THRESHOLD;
}
