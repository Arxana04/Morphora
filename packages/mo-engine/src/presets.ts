import { DEFAULT_PARAMS, type TissueParams } from './tissue.js';

/** The five simple controls, 0 to 1. 0.5 everywhere is the natural preset. */
export interface TissueControls { amount: number; firmness: number; weight: number; settle: number; contactSoftness: number }

const five = (amount: number, firmness: number, weight: number, settle: number): TissueControls => ({ amount, firmness, weight, settle, contactSoftness: 0.5 });
export const tissuePresets = {
  subtle: { label: 'Subtle', note: 'Small, quick movement', controls: five(0.3, 0.65, 0.4, 0.65) },
  natural: { label: 'Natural', note: 'Settles in two or three swings', controls: five(0.5, 0.5, 0.5, 0.5) },
  athletic: { label: 'Athletic', note: 'Firm and quick to settle', controls: five(0.4, 0.75, 0.4, 0.7) },
  heavy: { label: 'Heavy', note: 'Slower, with more weight', controls: five(0.6, 0.4, 0.85, 0.5) },
  supported: { label: 'Supported by clothing', note: 'Held by a fitted top', controls: five(0.25, 0.85, 0.5, 0.85) },
  stylised: { label: 'Stylised', note: 'Larger, for expressive animation', controls: five(0.75, 0.35, 0.5, 0.35) },
} as const satisfies Record<string, { label: string; note: string; controls: TissueControls }>;
export type TissuePresetId = keyof typeof tissuePresets;

export function controlsToParams({ amount, firmness, weight, settle }: TissueControls): TissueParams {
  return {
    ...DEFAULT_PARAMS,
    frequency: 3.4 * 2 ** (1.4 * (firmness - 0.5) - 0.7 * (weight - 0.5)),
    damping: 0.2 + 0.5 * settle,
    gain: 1.6 * amount,
  };
}
