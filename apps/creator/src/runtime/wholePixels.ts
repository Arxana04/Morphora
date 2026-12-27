import type * as THREE from 'three';

type Renderer = Pick<THREE.WebGLRenderer, 'setSize' | 'setViewport' | 'getPixelRatio'> & { domElement: { width: number; height: number } };

/**
 * Draws on exactly the pixels the canvas has. A page can give the canvas a height such as 720.6 pixels. three.js rounds
 * that down for the canvas and, since r188, to the nearest pixel for the picture, which then sits half a pixel off and
 * loses a row. `setPixelRatio` goes through `setSize`, so this covers both.
 */
export function keepWholePixels(gl: Renderer): void {
  const fit = () => {
    const ratio = gl.getPixelRatio(), { width, height } = gl.domElement;
    gl.setViewport(0, 0, width / ratio, height / ratio);
  };
  const setSize = gl.setSize.bind(gl);
  gl.setSize = (width, height, updateStyle) => { setSize(width, height, updateStyle); fit(); };
  fit();
}
