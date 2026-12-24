import { useLayoutEffect, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import type { Object3D } from 'three';
import { illustrateWithoutBakedInk } from '@character-studio/material-system';

// Mount ink beside the model so it never enters selection, bounds or exports.
export function StudioEffects({root, enabled = true}: {root: Object3D; enabled?: boolean}) {
  const effect = useRef<ReturnType<typeof illustrateWithoutBakedInk> | null>(null);
  useLayoutEffect(() => {
    if (!enabled || !root.parent) return;
    const instance = illustrateWithoutBakedInk(root, root.parent);
    effect.current = instance;
    return () => {
      effect.current = null;
      instance.dispose();
    };
  }, [root, enabled]);
  useFrame(({size}, delta) => effect.current?.update(size.width, size.height, delta));
  return null;
}
