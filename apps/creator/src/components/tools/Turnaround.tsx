import { useState } from 'react';
import { photoProblem, sizeProblem } from '../../photo/readPhoto';
import type { Picture, PictureView } from '../../photo/pictures';
import { useCreatorStore } from '../../store/useCreatorStore';

const angles = ['Front', 'Front left ¾', 'Left', 'Back', 'Right', 'Front right ¾'] as const;
const hints: Record<typeof angles[number], PictureView | undefined> = {
  Front: 'body', Back: 'bodyBack', Left: 'side', Right: 'side',
  'Front left ¾': undefined, 'Front right ¾': undefined,
};
const cuts = (n: number) => Array.from({ length: n + 1 }, (_, i) => Math.round(100 * i / n));

export function Turnaround({ source }: { source: Picture & { id: string; url: string } }) {
  const [axes, setAxes] = useState([cuts(6), cuts(1)]);
  const [order, setOrder] = useState([...angles]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const columns = axes[0]!.length - 1;
  const boxes = order.map((angle, i) => {
    const x = i % columns, y = Math.floor(i / columns);
    const left = axes[0]![x]!, top = axes[1]![y]!;
    return { angle, left, top, width: axes[0]![x + 1]! - left, height: axes[1]![y + 1]! - top };
  });
  async function split() {
    setBusy(true);
    setError('');
    let image: ImageBitmap | undefined;
    try {
      const problem = photoProblem(new Uint8Array(await source.blob.slice(0, 32).arrayBuffer()), source.blob.size);
      if (problem) throw new Error(problem);
      image = await createImageBitmap(source.blob);
      const { width: w, height: h } = image;
      const invalid = sizeProblem(w, h);
      if (invalid) throw new Error(invalid);
      // Encode the six pictures side by side: browsers save a canvas when the page is idle, and the
      // live 3D view leaves little of that, so one after another could take many seconds.
      const sheet = image;
      const pictures = await Promise.all(boxes.map(async ({ angle, left, top, width, height }): Promise<Picture> => {
        const sw = w * width / 100, sh = h * height / 100;
        const scale = Math.min(1, 1600 / Math.max(sw, sh));
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(sw * scale);
        canvas.height = Math.round(sh * scale);
        const issue = sizeProblem(canvas.width, canvas.height);
        if (issue) throw new Error(angle + ' — ' + issue);
        const ctx = canvas.getContext('2d');
        if (!ctx) throw new Error('Cannot open the image editor.');
        ctx.drawImage(sheet, w * left / 100, h * top / 100, sw, sh, 0, 0, canvas.width, canvas.height);
        const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve));
        if (!blob) throw new Error('Could not extract ' + angle);
        return { name: angle + '.png', blob, view: hints[angle] };
      }));
      const store = useCreatorStore.getState();
      if (store.pictures.length !== 1 || store.pictures[0]?.id !== source.id) return;
      store.addPictures(pictures);
      store.removePicture(source.id);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Cannot split this image.');
    } finally {
      image?.close();
      setBusy(false);
    }
  }
  return <details className="text-[11px]">
    <summary className="cursor-pointer">Split a six-view sheet</summary>
    <fieldset disabled={busy} className="mt-2 space-y-2">
      <label>Layout <select value={columns} onChange={(e) => {
        const n = Number(e.target.value);
        setAxes([cuts(n), cuts(6 / n)]);
      }}>{[6, 3, 2, 1].map((n) => <option key={n} value={n}>{n} × {6 / n}</option>)}</select></label>
      <div className="relative">
        <img src={source.url} alt="Sheet boundaries" className="w-full" />
        {boxes.map(({ left, top, width, height }, i) =>
          <span key={i} className="absolute border border-violet-400 text-white" style={{ left: left+'%', top: top+'%', width: width+'%', height: height+'%' }}>
            <span className="bg-black/75 px-1">{i+1}</span>
          </span>)}
      </div>
      {axes.map((axis, a) => axis.slice(1, -1).map((v, j) =>
        <label key={a+'-'+j} className="flex gap-2">{a ? 'Row' : 'Column'} {j+1}
          <input type="range" className="min-w-0 flex-1" min={axis[j]!+2} max={axis[j+2]!-2} value={v}
            onChange={(e) => setAxes(axes.map((arr, k) => k !== a ? arr : arr.map((n, i) => i === j+1 ? Number(e.target.value) : n)))} />
          {v}%
        </label>))}
      <div className="grid grid-cols-2 gap-1">
        {order.map((angle, i) => <label key={i}>{i+1} <select value={angle} className="max-w-[85%]" onChange={(e) => {
          const next = [...order], j = angles[e.target.selectedIndex]!;
          next[order.indexOf(j)] = angle;
          next[i] = j;
          setOrder(next);
        }}>{angles.map((name) => <option key={name}>{name}</option>)}</select></label>)}
      </div>
      <button type="button" className="rounded-md bg-[#6433b7] px-3 py-2 text-white" onClick={() => void split()}>
        {busy ? 'Splitting…' : 'Replace sheet with six pictures'}
      </button>
      {error && <p role="alert">{error}</p>}
    </fieldset>
  </details>;
}
