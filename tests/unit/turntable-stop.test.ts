import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { registerViewport } from '../../apps/creator/src/agent/viewportHandle';
import { saveTurntable, stopTurntable, useCapture } from '../../apps/creator/src/runtime/capture';
import { usePosing } from '../../apps/creator/src/runtime/posing';
import { useCreatorStore } from '../../apps/creator/src/store/useCreatorStore';

const HOME = [0, 1, 3] as const;
const FRAME = 100;
let clock = 0;
let frames: Array<() => void> = [];
let downloads: string[] = [];
let camera: THREE.PerspectiveCamera;
let unregister: () => void;
const orbit = { target: new THREE.Vector3(0, 0.9, 0), enabled: true, update: () => {} };

class FakeRecorder {
  static isTypeSupported = () => true;
  state = 'inactive';
  ondataavailable: ((event: { data: Blob }) => void) | null = null;
  onstop: (() => void) | null = null;
  start() { this.state = 'recording'; }
  stop() {
    this.state = 'inactive';
    this.ondataavailable?.({ data: new Blob(['film']) });
    this.onstop?.();
  }
}

async function film(ms: number): Promise<void> {
  for (const end = clock + ms; clock < end; ) {
    clock += FRAME;
    for (const draw of frames.splice(0)) draw();
    for (let i = 0; i < 5; i++) await Promise.resolve();
  }
}

const expectAsBefore = () => {
  camera.position.toArray().forEach((value, axis) => expect(value).toBeCloseTo(HOME[axis]!, 6));
  expect(orbit.enabled).toBe(true);
  expect(useCreatorStore.getState().showGrid).toBe(true);
  expect(usePosing.getState().open).toBe(true);
  expect(useCapture.getState().busy).toBeNull();
  expect(useCapture.getState().progress).toBeNull();
  expect(useCapture.getState().stop).toBeNull();
};

beforeEach(() => {
  clock = 0;
  frames = [];
  downloads = [];
  camera = new THREE.PerspectiveCamera();
  camera.position.set(...HOME);
  orbit.enabled = true;
  const canvas = Object.assign(document.createElement('canvas'), {
    captureStream: () => ({ getTracks: () => [] }),
  });
  const gl = {
    domElement: canvas,
    getPixelRatio: () => 1,
    setPixelRatio() {},
    getClearAlpha: () => 1,
    setClearAlpha() {},
    render() {},
  };
  unregister = registerViewport({
    gl: gl as unknown as THREE.WebGLRenderer,
    scene: new THREE.Scene(),
    camera: () => camera,
    controls: () => orbit,
    isCameraMoving: () => false,
  });
  useCreatorStore.setState({ showGrid: true });
  usePosing.setState({ open: true });
  vi.stubGlobal('MediaRecorder', FakeRecorder);
  vi.stubGlobal('requestAnimationFrame', (draw: () => void) => frames.push(draw));
  vi.spyOn(performance, 'now').mockImplementation(() => clock);
  URL.createObjectURL = () => 'blob:capture';
  URL.revokeObjectURL = () => {};
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
    downloads.push(this.download);
  });
});

afterEach(() => {
  unregister();
  usePosing.setState({ open: false });
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('turntable stop and tab visibility', () => {
  it('stops filming cleanly without saving and restores studio state', async () => {
    const filming = saveTurntable();
    await film(1500);
    expect(useCapture.getState().busy).toBe('Filming…');
    expect(useCapture.getState().progress).toBeGreaterThan(0);

    stopTurntable();
    await film(FRAME);
    await filming;

    expect(downloads).toEqual([]);
    expectAsBefore();

    const next = saveTurntable();
    await film(6500);
    await next;
    expect(downloads.length).toBe(1);
    expectAsBefore();
  });

  it('stops and throws a clear message when the tab becomes hidden', async () => {
    const filming = saveTurntable();
    const caught = expect(filming).rejects.toThrow('switched tabs');
    await film(1000);

    vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);
    document.dispatchEvent(new Event('visibilitychange'));
    await caught; // at once: a hidden tab draws no more frames

    expect(downloads).toEqual([]);
    expectAsBefore();
  });
});
