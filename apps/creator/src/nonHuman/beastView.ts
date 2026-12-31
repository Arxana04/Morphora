export const BEAST_BODY = 'beast_hybrid_v1';

/** Zoom that shows the whole Beast. Its arms hang wide, so in a narrow viewport the width is the limit. */
export function beastZoom(viewport: { width: number; height: number }, bodyHeight: number): number {
  return Math.min(viewport.height / (bodyHeight * 1.23), viewport.width / (bodyHeight * 0.75));
}
