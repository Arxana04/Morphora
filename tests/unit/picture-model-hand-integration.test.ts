import { describe, expect, it, vi } from 'vitest';
import { drawFace, rgb } from '../fixtures/drawn-face';
import { findArm } from '../../apps/creator/src/pictureModel/limbs';
import { drawnHand, modelHand } from '../../apps/creator/src/pictureModel/hands';
import { rgbToLab } from '../../apps/creator/src/photo/color';

vi.mock('../../apps/creator/src/photo/models', () => ({}));

describe('hand pose on a full drawn character', () => {
  it.each(['spread', 'closed', 'pointing'] as const)('reads %s after finding the arm, bare or gloved', (pose) => {
    for (const glove of [undefined, '#263449']) {
      const skin = rgb('#E8B99A'), art = drawFace({ size: 700, fullBody: true, background: 'clear', hands: { left: pose, right: pose, glove } });
      const { width: w, height: h, data } = art, unit = h / 15.5, axis = Math.round(w / 2);
      const mask = Uint8Array.from({ length: w * h }, (_, i) => Number(data[4 * i + 3]! > 127));
      const skinMask = Uint8Array.from(mask, (v, i) => Number(v && skin.every((c, k) => data[4 * i + k] === c)));
      for (const side of [1, -1] as const) {
        const arm = findArm(mask, skinMask, w, h, axis, unit * 2.7, 0.3 * unit, unit, side);
        expect(arm).not.toBeNull();
        const hand = drawnHand(arm!, art, mask, rgbToLab(...skin), unit);
        expect(hand?.pose).toBe(pose);
        expect(hand?.glove).toBe(Boolean(glove));
        const start = arm!.line[hand!.at]!, tip = arm!.line.at(-1)!, long = Math.hypot(tip.x - start.x, tip.y - start.y);
        const { skin: surface } = modelHand({ wrist: [start.x, start.y, 0], along: [(tip.x - start.x) / long, (tip.y - start.y) / long], side, long, round: arm!.half[hand!.at]!, pose: hand!.pose });
        expect(surface.positions.every(Number.isFinite)).toBe(true);
      }
    }
  });
});
