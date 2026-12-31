import { expect, it } from 'vitest';
import { analyzePhoto } from '../../apps/creator/src/photo/analyze';
import { patchFrom } from '../../apps/creator/src/photo/character';
import { selectOutfit } from '../../apps/creator/src/photo/outfitSelection';
import { applyCharacter } from '../../apps/creator/src/photo/photoCharacter';
import { useCreatorStore } from '../../apps/creator/src/store/useCreatorStore';
import { drawFace } from '../fixtures/drawn-face';

function detected() {
  const patch = patchFrom(analyzePhoto(drawFace({ fullBody: true })).analysis, 'male');
  patch.faceDesign.earrings = { color: '#FFDD88', side: 'left', count: 3 };
  patch.outfitDesign.top = {
    kind: 'jacket', color: '#25163A', accentColor: '#998877', innerColor: '#FFFFFF',
    sashColor: '#223300', collar: 'stand', collarHeight: .2, sleeve: 1, fit: .6, length: .3, closure: 'open',
  };
  patch.outfitDesign.equipment = [0, .1, .2].map(offset => ({
    kind: 'sheathedSword', side: 'right', offset, grip: '#332211', trim: '#FFEEDD',
    color: '#231922', size: 1, angle: 0,
  }));
  return patch;
}

it('keeps selection keyed to the original equipment and restores the full detection', () => {
  const original = detected();
  const next = selectOutfit(original, new Set(['equipment-1','earrings','sash','inner']));
  expect(next.outfitDesign.equipment?.map(s => s.offset)).toEqual([0, .2]);
  expect(next.faceDesign.earrings).toBeUndefined();
  expect(next.outfitDesign.top?.underlayer).toBe('none');
  expect(next.outfitDesign.top?.sashColor).toBeUndefined();
  expect(selectOutfit(original, new Set(['top'])).outfitDesign.top?.outerOff).toBe(true);
  expect(selectOutfit(original, new Set())).toEqual(original);
  expect(original.outfitDesign.equipment).toHaveLength(3);
});

it('clears removed slots on apply and restores the previous character with one undo', async () => {
  const store = useCreatorStore.getState;
  store().createNewCharacter('male');
  useCreatorStore.setState({ hasEnteredStudio: true, isLoadingCharacter: false });
  const before = structuredClone(store().config);
  const removed = new Set(['top','inner','hair','shoes','equipment-0','equipment-2']);
  await applyCharacter({body:'male', patch:selectOutfit(detected(),removed), clothing:{}}, { removed });
  const { appearance, slots } = store().config;
  expect([slots.hair,slots.upperClothing,slots.footwear]).toEqual([null,null,null]);
  expect(appearance.hairDesign).toBeUndefined();
  expect(appearance.outfitDesign?.top).toBeUndefined();
  expect(appearance.outfitDesign?.equipment?.map(v => v.offset)).toEqual([.1]);
  store().undo();
  expect(store().config).toEqual(before);
});
