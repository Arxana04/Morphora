# Non-human library

Creatures, mecha, demi-humans and robots that don't use the `humanoid_v1` rig.
The studio's start screen opens this library; each entry can be previewed in 3D
and downloaded as GLB.

## Adding a model

1. Export a **self-contained `.glb`** (textures embedded, no external files), ideally under 20 MB.
2. Put it in `apps/creator/public/non-human/`, plus an optional 3:4 preview image.
3. Add an entry to `NON_HUMAN_MODELS` in [`library.ts`](./library.ts):

```ts
{
  id: 'moth-sentinel',
  name: 'Moth Sentinel',
  kind: 'creature', // creature | mecha | demi-human | robot | other
  model: 'non-human/moth-sentinel.glb',
  thumbnail: 'non-human/moth-sentinel.jpg',
  description: 'Four-winged night guardian.',
  credit: 'Your name',
  license: 'CC BY 4.0',
},
```

4. Run `pnpm check`: a unit test validates every entry (ids, paths, credit and licence).

Only add models you made or are licensed to redistribute, and don't add
recognisable characters from games, anime or films.
