import { studioCatalog } from './studio-catalog'
import { archive, animalFiles } from './cp9-preview.mjs'
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import inventory from "../styleguard/standards/legacy-inventory.json" with { type: "json" };
import preview from "../styleguard/standards/preview-inventory.json" with { type: "json" };

const digest = (data: Buffer | string) =>
  createHash("sha256").update(data).digest("hex");

// Only the four recorded pre-StyleGuard entries are grandfathered. No approval is implied.
function reader(root: string) {
  return function read(url: string) {
    const file = path.join(root, url);
    if (fs.realpathSync(file) !== path.join(fs.realpathSync(root), url))
      throw Error("Unexpected link in runtime assets: " + url);
    // Read through the opened handle so the checked file is the one we read.
    const fd = fs.openSync(file, fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW ?? 0));
    try {
      if (!fs.fstatSync(fd).isFile()) throw Error("Unexpected link in runtime assets: " + url);
      return fs.readFileSync(fd);
    } finally {
      fs.closeSync(fd);
    }
  };
}

export function legacyAssets(root: string) {
  const read = reader(root);
  const manifest = JSON.parse(read("/assets/registry.json").toString("utf8"));
  manifest.assets = manifest.assets.filter(
    (asset: { assetQuality: string }) => asset.assetQuality !== "temporary_dev",
  );
  const registry = JSON.stringify(manifest);
  if (digest(registry) !== inventory.manifest)
    throw Error("Unverified registry change. Use signed publication.");
  const files = new Map<string, Buffer>();
  files.set("assets/registry.json", Buffer.from(registry));
  files.set(
    "assets/library-provenance.json",
    Buffer.from(JSON.stringify(inventory)),
  );
  for (const [url, hash] of Object.entries(inventory.files)) {
    const bytes = read(url);
    if (digest(bytes) !== hash) throw Error("Legacy asset mismatch: " + url);
    files.set(url.slice(1), bytes);
  }
  return files;
}

// In-review models the website also serves, labelled as in review in the studio. Each record and
// file must match styleguard/standards/preview-inventory.json (regenerate it with
// scripts/pin-preview-assets.mjs). This is not a StyleGuard approval: approved assets stay in the
// signed legacy channel above.
export function previewReader(root: string) {
  const read = reader(root)
  let animals: Record<string, Uint8Array> | undefined
  return (url: string) => {
    const record = preview.files[url as keyof typeof preview.files]
    if (!record) return
    const {source, sha256} = record
    if (source === archive) animals ??= animalFiles(read('/' + archive))
    const bytes = source === archive ? Buffer.from(animals![path.basename(url)]!) : read('/' + source)
    if (digest(bytes) !== sha256) throw Error('Preview asset mismatch: ' + source)
    return bytes
  }
}

export function previewAssets(root: string) {
  const read = reader(root);
  const manifest = JSON.parse(read("/assets/registry.json").toString("utf8"));
  const records = manifest.assets.filter(
    (asset: { assetQuality: string }) => asset.assetQuality === "temporary_dev",
  );
  if (digest(JSON.stringify(records)) !== preview.records)
    throw Error("Unpinned preview record change. Run scripts/pin-preview-assets.mjs.");
  const files = new Map<string, Buffer>();
  const load = previewReader(root)
  for (const url of Object.keys(preview.files)) files.set(url.slice(1), load(url)!)
  return { records, files };
}

export function runtimeAssets(root: string) {
  const files = legacyAssets(root);
  const extra = previewAssets(root);
  const registry = JSON.parse(files.get("assets/registry.json")!.toString("utf8"));
  registry.assets.push(...extra.records);
  files.set("assets/registry.json", Buffer.from(JSON.stringify(registry)));
  files.set(
    "assets/library-provenance.json",
    Buffer.from(JSON.stringify({ ...inventory, preview: { channel: preview.channel, note: preview.note, files: preview.files } })),
  );
  for (const [file, data] of extra.files) if (!files.has(file)) files.set(file, data);
  return files;
}

export function studioDistribution(root: string) {
  const files = runtimeAssets(root)
  const registry = JSON.parse(files.get('assets/registry.json')!.toString())
  const active = studioCatalog(registry.assets)
  const urls = new Set(active.map(asset => asset.modelUrl))
  for (const asset of registry.assets)
    if (!urls.has(asset.modelUrl)) files.delete(asset.modelUrl.slice(1))
  files.set('assets/registry.json', Buffer.from(JSON.stringify({ ...registry, assets: active })))
  return files
}

export function stageRuntimeAssets(root: string, outDir: string) {
  for (const [file, data] of studioDistribution(root)) {
    const dest = path.join(outDir, file);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.writeFileSync(dest, data, { flag: "wx" });
  }
  fs.cpSync(path.join(root, "presets"), path.join(outDir, "presets"), {
    recursive: true,
  });
}
