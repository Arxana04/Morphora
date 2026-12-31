import { expect, it } from 'vitest';
import * as T from 'three';
import { FacialAnimation, blinkWeight } from '@character-studio/character-assembler';

function setup(random = () => 0.5) {
  const mesh = new T.Mesh();
  mesh.morphTargetDictionary = { blinkLeft: 0, blinkRight: 1, squintLeft: 2, smile: 3 };
  const weights = (mesh.morphTargetInfluences = [0, 0, 0, 0.3]);
  const face = new FacialAnimation(mesh, 'future', random);
  return { face, weights };
}

it('hits each authored key with no overshoot', () => {
  [0, 25, 50, 80, 100, 130, 160, 200].forEach((ms, i) => {
    expect(blinkWeight(ms / 200)).toBeCloseTo([0, 0.25, 0.7, 1, 1, 0.65, 0.25, 0][i]!);
  });
  for (let i = 0; i <= 200; i++) {
    const w = blinkWeight(i / 200);
    expect(w >= 0 && w <= 1).toBe(true);
  }
});

it.each([30, 60, 120])('uses elapsed time at %i fps', (fps) => {
  const { face, weights } = setup();
  face.blink('left');
  for (let i = 1; i <= fps / 5; i++) {
    face.update(1 / fps);
    expect(weights[0]).toBeCloseTo(blinkWeight((i * 5) / fps));
    expect(weights[1]).toBe(0);
  }
  expect(face.state).toBe('waiting');
});

it('reserves room for squint and external expressions and suppresses only automatic events', () => {
  const { face, weights } = setup();
  face.suppressed = true;
  face.update(10);
  expect(face.state).toBe('waiting');
  weights[2] = 0.4;
  face.blink();
  face.update(0.09);
  expect(face.state).toBe('closed');
  expect(weights).toEqual([0.6, 1, 0.4, 0.3]);
  face.blink('right');
  face.update(0.04);
  expect(face.state).toBe('opening');
  face.dispose();
  expect(weights).toEqual([0, 0, 0.4, 0.3]);
});

it('schedules a single follow-up and carries elapsed time across transitions', () => {
  const { face, weights } = setup(() => 0);
  face.update(2.55);
  expect(weights[0]).toBeCloseTo(0.7);
  face.update(0.29);
  expect(weights[1]).toBeCloseTo(0.7);
  face.update(0.29);
  expect(face.state).toBe('waiting');
});

it('keeps atlas declarations unique through a renderer wrapper', () => {
  const material = new T.MeshStandardMaterial({ map: new T.Texture() });
  material.name = 'mat_body_skin';
  const face = new FacialAnimation(new T.Mesh(new T.BufferGeometry(), material), 'body_male_alex_v2');
  const previous = material.onBeforeCompile;
  material.onBeforeCompile = (shader, renderer) => previous.call(material, shader, renderer);
  face.attachMaterials();
  const shader = { fragmentShader: '#include <map_fragment>', uniforms: {} } as T.WebGLProgramParametersWithUniforms;
  material.onBeforeCompile(shader, {} as T.WebGLRenderer);
  expect(shader.fragmentShader.match(/uniform vec2 blinkLR;/g)).toHaveLength(1);
  face.dispose();
});

it('restores relaxed morph lids after full closure without opening the jaw', async () => {
  const { expressions } = await import('@character-studio/shared-types');
  const { face, weights } = setup();
  const pose: import('@character-studio/shared-types').FacePose = expressions.relaxed.face;
  expect(pose.mouthOpen ?? 0).toBe(0);
  expect(pose.jawOpen ?? 0).toBe(0);
  face.pose(pose);
  const held = weights.slice(0, 2);
  expect(held[0]).toBeCloseTo(.15);
  face.blink();
  face.update(.09);
  expect(weights.slice(0, 2)).toEqual([1, 1]);
  face.update(.12);
  expect(weights.slice(0, 2)).toEqual(held);
});
