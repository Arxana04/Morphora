import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { registerViewport } from '../../apps/creator/src/agent/viewportHandle';
import { savePicture, saveTurntable, useCapture } from '../../apps/creator/src/runtime/capture';
import { usePosing } from '../../apps/creator/src/runtime/posing';
import { useCreatorStore } from '../../apps/creator/src/store/useCreatorStore';

const HOME = [0, 1, 3] as const, TURN = 6000, FRAME = 100;
let clock = 0, frames: Array<() => void> = [], downloads: string[] = [], recordings = 0, failRecorder = false;
let camera: THREE.PerspectiveCamera, unregister: () => void;
const orbit = { target: new THREE.Vector3(0, 0.9, 0), enabled: true, update: () => {} };

class FakeRecorder {
  static isTypeSupported = () => true;
  state = 'inactive';
  ondataavailable: ((event: { data: Blob }) => void) | null = null;
  onstop: (() => void) | null = null;
  constructor() {
    if (failRecorder) throw new Error('No recorder.');
    recordings++;
  }
  start() { this.state = 'recording'; }
  stop() { this.state = 'inactive'; this.ondataavailable?.({ data: new Blob(['film']) }); this.onstop?.(); }
}

/** Draws frames until this much time has passed. */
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
};

beforeEach(() => {
  clock = 0; frames = []; downloads = []; recordings = 0; failRecorder = false;
  camera = new THREE.PerspectiveCamera();
  camera.position.set(...HOME);
  orbit.enabled = true;
  const canvas = Object.assign(document.createElement('canvas'), {
    captureStream: () => ({ getTracks: () => [] }),
    toBlob: (done: BlobCallback) => done(new Blob(['picture'])),
  });
  const gl = { domElement: canvas, getPixelRatio: () => 1, setPixelRatio() {}, getClearAlpha: () => 1, setClearAlpha() {}, render() {} };
  unregister = registerViewport({ gl: gl as unknown as THREE.WebGLRenderer, scene: new THREE.Scene(), camera: () => camera, controls: () => orbit, isCameraMoving: () => false });
  useCreatorStore.setState({ showGrid: true });
  usePosing.setState({ open: true });
  vi.stubGlobal('MediaRecorder', FakeRecorder);
  vi.stubGlobal('requestAnimationFrame', (draw: () => void) => frames.push(draw));
  vi.spyOn(performance, 'now').mockImplementation(() => clock);
  URL.createObjectURL = () => 'blob:capture';
  URL.revokeObjectURL = () => {};
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) { downloads.push(this.download); });
});
afterEach(() => {
  unregister();
  usePosing.setState({ open: false });
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('one picture or video at a time', () => {
  it('refuses a second turntable and leaves the studio as it was', async () => {
    const first = saveTurntable();
    await film(TURN / 2);
    expect(useCapture.getState().busy).toBe('Filming…');
    expect(camera.position.z).toBeLessThan(0);

    const second = expect(saveTurntable()).rejects.toThrow('Wait until');
    await film(TURN * 2);
    await second;
    await first;
    expect(recordings).toBe(1);
    expect(downloads).toHaveLength(1);
    expectAsBefore();
  });

  it('refuses a picture while a video is filmed, and a video while a picture is saved', async () => {
    const video = saveTurntable();
    await film(TURN / 2);
    await expect(savePicture()).rejects.toThrow('Wait until');
    await film(TURN);
    await video;

    const picture = savePicture();
    expect(useCapture.getState().busy).toBe('Saving…');
    await expect(saveTurntable()).rejects.toThrow('Wait until');
    await film(FRAME);
    await picture;
    expect(downloads).toHaveLength(2);
    expectAsBefore();
  });

  it('is free again, with everything put back, after a failed video', async () => {
    failRecorder = true;
    const failed = expect(saveTurntable()).rejects.toThrow('No recorder.');
    await film(FRAME);
    await failed;
    expectAsBefore();

    failRecorder = false;
    const next = saveTurntable();
    await film(TURN * 2);
    await next;
    expect(downloads).toHaveLength(1);
    expectAsBefore();
  });
});
