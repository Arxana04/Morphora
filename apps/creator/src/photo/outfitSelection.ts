import type { PhotoPatch } from './character';
import type { GarmentMatch } from './wardrobe';

export function matchesWardrobe(item: GarmentMatch | null | undefined) {
  return item && item.color === 'close' && item.difference <= 8 && !item.differs.length;
}

// Keep the original detection intact so Restore works even for repeated items.
export function selectOutfit(source: PhotoPatch, removed: ReadonlySet<string>): PhotoPatch {
  const patch = { ...source, faceDesign: { ...source.faceDesign }, outfitDesign: structuredClone(source.outfitDesign) };
  const outfit = patch.outfitDesign;
  if (removed.has('earrings')) delete patch.faceDesign.earrings;
  const top = outfit.top;
  if (top) {
    if (removed.has('inner')) {
      delete top.innerColor;
      delete top.innerCrop;
      top.underlayer = 'none';
    }
    if (removed.has('sash')) {
      delete top.sashColor;
      delete top.sashTail;
      delete top.bandHeight;
    }
    if (removed.has('armband')) delete top.armband;
    if (removed.has('top') || top.outerOff) {
      if (top.innerColor) top.outerOff = true;
      else delete outfit.top;
    }
  }
  if (removed.has('bottom')) delete outfit.bottom;
  if (removed.has('socks') && outfit.bottom) {
    delete outfit.bottom.sockColor;
    delete outfit.bottom.sockHeight;
  }
  if (removed.has('shoes')) delete outfit.shoes;
  if (outfit.equipment) outfit.equipment = outfit.equipment.filter((_, i) => !removed.has('equipment-' + i));
  return patch;
}
