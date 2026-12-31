export type LightingPreset = 'neutralStudio' | 'outdoorDaylight' | 'warmIndoor' | 'nighttime';
export type CameraProjection = 'perspective' | 'orthographic';
export type GridColor = 'default' | 'white' | 'black';

export const STUDIO_PREFERENCES_KEY = 'morphora.studio.preferences';

export const LEFT_PANEL_MIN = 170;
export const LEFT_PANEL_MAX = 320;
export const LEFT_PANEL_DEFAULT = 210;

export const RIGHT_PANEL_MIN = 270;
export const RIGHT_PANEL_MAX = 440;
export const RIGHT_PANEL_DEFAULT = 320;

export const DPR_MIN = 0.75;
export const DPR_MAX = 2;

const LIGHTING_PRESETS = new Set<string>(['neutralStudio', 'outdoorDaylight', 'warmIndoor', 'nighttime']);
const CAMERA_PROJECTIONS = new Set<string>(['perspective', 'orthographic']);
const GRID_COLORS = new Set<string>(['default', 'white', 'black']);
const HEX_COLOR_RX = /^#[0-9a-fA-F]{6}$/;

export interface StudioPreferences {
  leftWidth: number;
  rightWidth: number;
  viewportBackground: string;
  showGrid: boolean;
  gridColor: GridColor;
  lightingPreset: LightingPreset;
  showShadows: boolean;
  showStats: boolean;
  cameraProjection: CameraProjection;
  dpr: number;
}

export function defaultDpr(): number {
  return typeof window !== 'undefined' ? Math.min(DPR_MAX, Math.max(DPR_MIN, window.devicePixelRatio || 1)) : 1;
}

export function defaultStudioPreferences(): StudioPreferences {
  return {
    leftWidth: LEFT_PANEL_DEFAULT,
    rightWidth: RIGHT_PANEL_DEFAULT,
    viewportBackground: '#0A0910',
    showGrid: true,
    gridColor: 'default',
    lightingPreset: 'neutralStudio',
    showShadows: true,
    showStats: true,
    cameraProjection: 'perspective',
    dpr: defaultDpr(),
  };
}

export function clampPanelWidth(value: unknown, min: number, max: number, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, Math.round(value)));
}

export function clampDpr(value: unknown, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.min(DPR_MAX, Math.max(DPR_MIN, value));
}

export function isHexColor(value: unknown): value is string {
  return typeof value === 'string' && HEX_COLOR_RX.test(value.trim());
}

/** Validates each preference field individually so old or damaged entries fall back safely. */
export function sanitizeStudioPreferences(
  raw: unknown,
  defaults: StudioPreferences = defaultStudioPreferences(),
): StudioPreferences {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    return { ...defaults };
  }
  const obj = raw as Record<string, unknown>;
  const bg = isHexColor(obj.viewportBackground) ? obj.viewportBackground.trim() : defaults.viewportBackground;
  return {
    leftWidth: clampPanelWidth(obj.leftWidth, LEFT_PANEL_MIN, LEFT_PANEL_MAX, defaults.leftWidth),
    rightWidth: clampPanelWidth(obj.rightWidth, RIGHT_PANEL_MIN, RIGHT_PANEL_MAX, defaults.rightWidth),
    viewportBackground: bg,
    showGrid: typeof obj.showGrid === 'boolean' ? obj.showGrid : defaults.showGrid,
    gridColor:
      typeof obj.gridColor === 'string' && GRID_COLORS.has(obj.gridColor)
        ? (obj.gridColor as GridColor)
        : defaults.gridColor,
    lightingPreset:
      typeof obj.lightingPreset === 'string' && LIGHTING_PRESETS.has(obj.lightingPreset)
        ? (obj.lightingPreset as LightingPreset)
        : defaults.lightingPreset,
    showShadows: typeof obj.showShadows === 'boolean' ? obj.showShadows : defaults.showShadows,
    showStats: typeof obj.showStats === 'boolean' ? obj.showStats : defaults.showStats,
    cameraProjection:
      typeof obj.cameraProjection === 'string' && CAMERA_PROJECTIONS.has(obj.cameraProjection)
        ? (obj.cameraProjection as CameraProjection)
        : defaults.cameraProjection,
    dpr: clampDpr(obj.dpr, defaults.dpr),
  };
}

function resolveStorage<T>(provided: T | null | undefined): Storage | T | null {
  if (provided !== undefined) return provided;
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
}

export function loadStudioPreferences(storage?: Pick<Storage, 'getItem'> | null): StudioPreferences {
  const defaults = defaultStudioPreferences();
  try {
    const store = resolveStorage(storage);
    if (!store) return defaults;
    const raw = store.getItem(STUDIO_PREFERENCES_KEY);
    if (!raw) return defaults;
    return sanitizeStudioPreferences(JSON.parse(raw), defaults);
  } catch {
    return defaults;
  }
}

export function saveStudioPreferences(
  prefs: StudioPreferences,
  storage?: Pick<Storage, 'setItem'> | null,
): void {
  try {
    const store = resolveStorage(storage);
    if (!store) return;
    store.setItem(STUDIO_PREFERENCES_KEY, JSON.stringify(prefs));
  } catch {
    // Session only when storage is blocked or full.
  }
}

export function clearStudioPreferences(storage?: Pick<Storage, 'removeItem'> | null): void {
  try {
    const store = resolveStorage(storage);
    if (!store) return;
    store.removeItem(STUDIO_PREFERENCES_KEY);
  } catch {
    // Session only when storage is blocked.
  }
}
