import { mountStudioEffects } from '@character-studio/material-system';
import * as T from 'three';
import {
  expressionIds, resolveExpression, blendFace, type FacePose,
  loadTemplate,
  restHairGeometry,
  HairAnimation,
  FacialBones, FacialAnimation,
  hairProfiles,
  type PortableCharacter,
} from '@character-studio/character-runtime';

export class EngineError extends Error {
  constructor(
    public readonly code: 'INVALID' | 'LOAD' | 'DISPOSED' | 'UNAVAILABLE',
    message: string,
    cause?: unknown,
  ) {
    super(message, { cause });
    this.name = 'EngineError';
  }
}
type Bytes = Uint8Array | ArrayBuffer;
export type Source = string | Bytes | Blob | { glb: Bytes; manifest: unknown };
export interface Asset {
  id: string;
  version: string;
  type: 'character';
  source: Source;
  sha256?: string;
  rigVersion?: 'humanoid_v1';
  dependencies?: readonly string[];
}
export interface LoadOptions {
  id: string;
  source?: Source;
  sha256?: string;
  version?: string;
}
export interface AnimationOptions {
  loop?: boolean;
  fadeDuration?: number;
}
export interface CharacterHandle {
  readonly id: string;
  readonly object3D: T.Group;
  readonly capabilities: {
    readonly rendering: 'StudioEffects';
    readonly blink: boolean;
    readonly secondaryMotion: boolean;
    readonly morphs: readonly string[];
    readonly rootMotion: readonly string[];
  };
  readonly animations: readonly string[];
  setPosition(x: number, y: number, z: number): void;
  setRotation(x: number, y: number, z: number): void;
  animationDuration(name: string): number;
  playAnimation(name: string, options?: AnimationOptions): void;
  stopAnimation(name?: string): void;
  pause(): void;
  resume(): void;
  resetPose(): void;
  setAnimationSpeed(speed: number): void;
  onFinished(callback: (name: string) => void): () => void;
  getBone(name: string): T.Bone | undefined;
  getSocket(name: string): T.Object3D | undefined;
  setMorph(name: string, value: number): void;
  getMorph(name: string): number | undefined;
  readonly expressions: readonly string[];
  /** Blend from the current face. Duration is in seconds. Neutral clears the expression. */
  setExpression(name: string, intensity?: number, duration?: number): void;
  blink(side?: 'left' | 'right' | 'both'): void;
  setSecondaryMotion(enabled: boolean, wind?: T.Vector3): void;
  dispose(): void;
}
function requireValid(ok: unknown, message: string): asserts ok {
  if (!ok) throw new EngineError('INVALID', message);
}
function instance(id: string, a: PortableCharacter, release: () => void) {
  const root = new T.Group();
  root.add(a.object3D);
  let studio = mountStudioEffects(a.object3D, root);
  const listeners = new Set<(name: string) => void>();
  let disposed = false,
    paused = false,
    current: string | undefined;
  let face: FacialAnimation | undefined, hair: HairAnimation | undefined;
  const capabilities = {
    rendering: 'StudioEffects' as const,
    morphs: [...a.morphTargets.keys()],
    blink: a.meshes.some(FacialAnimation.supportsBlink),
    secondaryMotion: a.meshes.some(
      (m) =>
        Object.hasOwn(hairProfiles, m.userData.hairAnimation?.profile) &&
        m.userData.hairAnimation.enabled !== false,
    ),
    rootMotion: a.capabilities.rootMotion,
  };
  function live() {
    if (disposed) throw new EngineError('DISPOSED', 'Character disposed');
  }
  function finished(e: { action: T.AnimationAction }) {
    const name = e.action.getClip().name;
    if (name === current) for (const fn of listeners) fn(name);
  }
  a.mixer.addEventListener('finished', finished);
  function clip(name: string) {
    live();
    const c = a.animations.find((c) => c.name === name);
    if (!c) throw new EngineError('UNAVAILABLE', 'Unknown animation ' + name);
    return c;
  }
  function transform(x: number, y: number, z: number) {
    live();
    requireValid([x, y, z].every(Number.isFinite), 'Invalid transform');
  }
  const facialBones = new FacialBones(a.boneMap);
  let ownsFace = false;
  let held: FacePose = {};
  let fade: { from: FacePose; to: FacePose; elapsed: number; duration: number } | undefined;
  function facialAnimation() {
      if (!face) {
        // Studio wraps the facial shader. Install hooks in that order, even on lazy activation.
        studio.dispose();
        face = new FacialAnimation(
          a.object3D,
          '',
          Math.random,
          a.meshes.some((m) => m.userData.blinkComposed === true),
        );
        studio = mountStudioEffects(a.object3D, root);
      }
    return face;
  }
  const handle: CharacterHandle = {
    id,
    object3D: root,
    capabilities,
    animations: a.animations.map((c) => c.name),
    setPosition(x, y, z) {
      transform(x, y, z);
      root.position.set(x, y, z);
    },
    setRotation(x, y, z) {
      transform(x, y, z);
      root.rotation.set(x, y, z);
    },
    animationDuration(name) {
      return clip(name).duration;
    },
    playAnimation(name, { loop = true, fadeDuration = 0 } = {}) {
      const c = clip(name);
      if (a.capabilities.rootMotion.includes(name))
        throw new EngineError('UNAVAILABLE', 'World translation is owned by the game');
      requireValid(Number.isFinite(fadeDuration) && fadeDuration >= 0, 'Invalid fade');
      if (current && current !== name && fadeDuration) a.crossFade(name, fadeDuration);
      else a.play(name);
      const action = a.mixer.clipAction(c);
      action.setLoop(loop ? T.LoopRepeat : T.LoopOnce, loop ? Infinity : 1);
      action.clampWhenFinished = !loop;
      current = name;
      paused = false;
    },
    stopAnimation(name) {
      live();
      if (name !== undefined) {
        clip(name);
        if (name !== current) {
          a.mixer.clipAction(clip(name)).stop();
          return;
        }
      }
      a.stop();
      current = undefined;
      paused = false;
    },
    pause() {
      live();
      paused = true;
      a.pause();
    },
    resume() {
      live();
      paused = false;
      a.resume();
    },
    resetPose() {
      live();
      a.resetPose();
      current = undefined;
      paused = false;
      ownsFace = false;
      held = {};
      fade = undefined;
      face?.reset();
      hair?.reset();
      studio.update(0);
    },
    setAnimationSpeed(speed) {
      live();
      requireValid(Number.isFinite(speed) && speed >= 0, 'Invalid speed');
      a.setAnimationSpeed(speed);
    },
    onFinished(fn) {
      live();
      listeners.add(fn);
      return () => {
        listeners.delete(fn);
      };
    },
    getBone(name) {
      live();
      return a.getBone(name);
    },
    getSocket(name) {
      live();
      return a.getSocket(name);
    },
    setMorph(name, value) {
      live();
      requireValid(
        a.morphTargets.has(name) && Number.isFinite(value) && value >= 0 && value <= 1,
        'Invalid morph ' + name,
      );
      a.setMorph(name, value);
    },
    getMorph(name) {
      live();
      return a.getMorph(name);
    },
    expressions: capabilities.blink ? [...expressionIds] : [],
    setExpression(name, intensity = 1, duration = 0) {
      live();
      const preset = expressionIds.find(id => id === name);
      requireValid(preset && intensity >= 0 && intensity <= 1 && Number.isFinite(intensity)
        && Number.isFinite(duration) && duration >= 0, 'Invalid expression or blend');
      if (!capabilities.blink) throw new EngineError('UNAVAILABLE', 'No facial controls');
      ownsFace = true;
      const target = resolveExpression(preset, intensity);
      const rig = facialAnimation();
      if (duration > 0) {
        fade = { from: held, to: target, elapsed: 0, duration };
      } else {
        fade = undefined;
        held = target;
        rig.pose(held);
        facialBones.face(held);
        ownsFace = Object.keys(held).length > 0;
      }
    },
    blink(side) {
      live();
      if (!capabilities.blink) throw new EngineError('UNAVAILABLE', 'No eyelid controls');
      facialAnimation().blink(side);
    },
    setSecondaryMotion(enabled, wind) {
      live();
      if (!capabilities.secondaryMotion) throw new EngineError('UNAVAILABLE', 'No hair profile');
      if (wind) requireValid(wind.toArray().every(Number.isFinite), 'Invalid wind');
      if (!enabled) {
        hair?.dispose();
        hair = undefined;
        return;
      }
      hair ??= new HairAnimation(a.object3D);
      if (!a.meshes.some((mesh) => restHairGeometry(mesh.geometry))) {
        hair.dispose();
        hair = undefined;
        capabilities.secondaryMotion = false;
        throw new EngineError('UNAVAILABLE', 'No movable locks');
      }
      hair.wind = wind
        ? {
            sample: (_, out) => {
              out.copy(wind);
            },
          }
        : undefined;
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      listeners.clear();
      a.mixer.removeEventListener('finished', finished);
      studio.dispose();
      face?.dispose();
      hair?.dispose();
      root.removeFromParent();
      a.dispose();
      release();
    },
  };
  return {
    handle,
    update(dt: number) {
      if (disposed) return;
      if (paused) return studio.update(0);
      root.updateWorldMatrix(true, false);
      a.update(dt);
      if (fade && face) {
        fade.elapsed += dt;
        const t = Math.min(1, fade.elapsed / fade.duration);
        held = blendFace(fade.from, fade.to, t * t * (3 - 2 * t));
        face.pose(held);
        if (t === 1) fade = undefined;
      }
      if (ownsFace) {
        facialBones.face(held);
        if (!fade && !Object.keys(held).length) ownsFace = false;
      }
      face?.update(dt);
      hair?.update(dt);
      studio.update(dt);
    },
  };
}

type Entry = {
  refs: number;
  promise: ReturnType<typeof loadTemplate>;
  template?: Awaited<ReturnType<typeof loadTemplate>>;
  abort: AbortController;
};
export class MorphoraEngine {
  private readonly assets = new Map<string, Asset>();
  private readonly cache = new Map<Source, Entry>();
  private readonly active = new Set<ReturnType<typeof instance>>();
  private disposed = false;
  private readonly scene: T.Scene;
  private readonly base?: string;
  constructor({
    scene,
    assetBaseUrl,
    assets = [],
  }: {
    scene: T.Scene;
    assetBaseUrl?: string;
    assets?: readonly Asset[];
  }) {
    this.scene = scene;
    this.base = assetBaseUrl;
    for (const asset of assets) this.register(asset);
  }
  private live() {
    if (this.disposed) throw new EngineError('DISPOSED', 'Engine disposed');
  }
  register(asset: Asset): void {
    this.live();
    requireValid(
      asset.id &&
        asset.type === 'character' &&
        /^\d+\.\d+\.\d+$/.test(asset.version) &&
        (!asset.rigVersion || asset.rigVersion === 'humanoid_v1'),
      'Invalid character registration',
    );
    const key = JSON.stringify([asset.id, asset.version]);
    requireValid(!this.assets.has(key), 'Duplicate asset revision');
    this.assets.set(key, { ...asset, dependencies: asset.dependencies?.slice() });
  }
  async loadCharacter(options: LoadOptions): Promise<CharacterHandle> {
    this.live();
    const { id, version } = options;
    requireValid(id?.trim(), 'Expected character id');
    const asset = options.source === undefined ? this.assets.get(JSON.stringify([id, version])) : undefined;
    const source = options.source ?? asset?.source;
    requireValid(
      !asset?.sha256 || !options.sha256 || asset.sha256 === options.sha256,
      'Conflicting integrity pin',
    );
    if (!source) throw new EngineError('UNAVAILABLE', 'Supply a source or registered id and version');
    const hash = asset?.sha256 ?? options.sha256;
    if (hash !== undefined) requireValid(/^[a-f0-9]{64}$/.test(hash), 'Invalid SHA-256');
    let key: Source = source;
    let url: string | undefined;
    if (typeof source === 'string') {
      requireValid(
        hash && !/[\\%]|(?:^|\/)\.{1,2}(?:\/|$)/.test(source),
        'URL requires SHA-256 and a safe path',
      );
      try {
        const base = this.base ? new URL(this.base, globalThis.location?.href) : globalThis.location?.href;
        url = new URL(source, base).href;
      } catch (e) {
        throw new EngineError('INVALID', 'Invalid asset URL', e);
      }
      const parsed = new URL(url);
      requireValid(
        parsed.protocol === 'https:' && !parsed.username && !parsed.password && !parsed.hash,
        'Expected a credential-free HTTPS URL',
      );
      key = JSON.stringify([url, hash]);
    }
    let entry = this.cache.get(key);
    if (!entry) {
      const abort = new AbortController();
      const promise = loadTemplate(
        typeof source === 'string' ? { url: url!, sha256: hash!, signal: abort.signal } : source,
      );
      entry = { refs: 0, abort, promise };
      this.cache.set(key, entry);
    }
    const lease = entry;
    lease.refs++;
    const release = () => {
      if (--lease.refs === 0) {
        this.cache.delete(key);
        lease.template?.dispose();
      }
    };
    let actor: PortableCharacter | undefined;
    let attached: ReturnType<typeof instance> | undefined;
    try {
      lease.template = await lease.promise;
      this.live();
      actor = lease.template.create();
      if (hash) requireValid(actor.validationReport.digest === hash, 'Character hash mismatch');
      if (asset?.rigVersion) requireValid(actor.metadata?.rig.id === asset.rigVersion, 'Rig mismatch');
      for (const dep of asset?.dependencies ?? [])
        requireValid(
          actor.metadata?.assets.some((a) => a.id === dep),
          'Missing embedded dependency ' + dep,
        );
      const item = instance(id, actor, () => {
        this.active.delete(item);
        release();
      });
      attached = item;
      this.active.add(item);
      this.scene.add(item.handle.object3D);
      this.live();
      return item.handle;
    } catch (e) {
      if (attached) attached.handle.dispose();
      else {
        actor?.dispose();
        release();
      }
      this.live();
      if (e instanceof EngineError) throw e;
      throw new EngineError('LOAD', String(e), e);
    }
  }
  update(deltaSeconds: number): void {
    this.live();
    requireValid(Number.isFinite(deltaSeconds) && deltaSeconds >= 0, 'Invalid delta seconds');
    for (const item of this.active) item.update(deltaSeconds);
  }
  diagnostics() {
    const entries = [...this.cache.values()];
    return {
      instances: this.active.size,
      controllers: this.active.size,
      cached: entries.filter((e) => e.template).length,
      pending: entries.filter((e) => !e.template).length,
      references: entries.reduce((n, e) => n + e.refs, 0),
      sourceBytes: entries.reduce((n, e) => n + (e.template?.bytes ?? 0), 0),
    };
  }
  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    for (const item of this.active) item.handle.dispose();
    for (const entry of this.cache.values()) entry.abort.abort();
    this.assets.clear();
  }
}
