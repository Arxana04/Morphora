import {
  emptyHead,
  type AssetMetadata,
  type CharacterConfig,
  type EquippedSlotRef,
} from '@character-studio/shared-types';
import { accessories, identify, nativeId, version } from './nativeProfiles';

// Upgrade a copy. Older native projects stored belts and pouches inside the lower garment.
export function migrateLook(config: CharacterConfig) {
  const c = structuredClone(config);
  if (c.sharedLook) return c;
  const donor = identify(c.body.assetId);
  if (donor) {
    for (const key of accessories(donor)) {
      if (['mask', 'protector'].includes(key) || donor === 'Sakura') continue;
      const source =
        key === 'ties'
          ? 'hair'
          : ['gloves', 'bracers', 'neckPlate', 'outerwear'].includes(key) || (key === 'belt' && donor !== 'Sasuke')
            ? 'upperClothing'
            : 'lowerClothing';
      const old = c.slots[source];
      if (old?.assetId !== nativeId(donor, source)) continue;
      const assetId = nativeId(donor, key);
      if (!c.slots.accessories.some((x) => x.assetId === assetId))
        c.slots.accessories.push({ assetId, assetVersion: version, tint: old.tint });
    }
  }
  c.sharedLook = { version: 1 };
  return c;
}
export function equipped(c: CharacterConfig, item: AssetMetadata) {
  const category = item.shared!.category;
  return (category === 'accessories' ? c.slots.accessories : [c.slots[category]]).find(
    (ref) => ref?.assetId === item.id && ref.assetVersion === item.version,
  );
}
export function equipShared(
  config: CharacterConfig,
  item: AssetMetadata,
  action: 'equip' | 'remove' | 'reset' = 'equip',
  tint?: string,
) {
  const c = migrateLook(config),
    s = item.shared;
  if (
    !s ||
    s.id !== item.id ||
    s.version !== item.version ||
    !s.targets.includes(c.body.assetId) ||
    s.validation === 'unavailable'
  )
    throw Error(s?.reason || 'No fitted variant');
  const remove = action === 'remove',
    key = s.category;
  const ref: EquippedSlotRef = { assetId: item.id, assetVersion: item.version };
  if (tint) Object.assign(ref, equipped(c, item), { tint });
  if (remove && !equipped(c, item)) return config;
  if (key === 'accessories') {
    const list = c.slots.accessories.filter((v) => v.assetId !== item.id);
    if (!remove) list.push(ref);
    if (list.length > 16) throw Error('Remove an accessory before adding another.');
    c.slots.accessories = list;
  } else c.slots[key] = remove ? null : ref;
  if (key === 'face') c.head = { ...(c.head ?? emptyHead()), cut: remove ? 'Original' : s.donor, strength: 1 };
  if (key === 'upperClothing') c.sharedLook!.bareUpper = remove;
  if (key === 'hair') c.sharedLook!.bareHair = remove;
  return c;
}
