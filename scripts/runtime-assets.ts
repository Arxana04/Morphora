import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import inventory from "../styleguard/standards/legacy-inventory.json" with { type: "json" };

const digest = (data: Buffer | string) =>
  createHash("sha256").update(data).digest("hex");

// Only the four recorded pre-StyleGuard entries are grandfathered. No approval is implied.
export function legacyAssets(root: string) {
  function read(url: string) {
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
  }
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

export function stageRuntimeAssets(root: string, outDir: string) {
  for (const [file, data] of legacyAssets(root)) {
    const dest = path.join(outDir, file);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.writeFileSync(dest, data, { flag: "wx" });
  }
  fs.cpSync(path.join(root, "presets"), path.join(outDir, "presets"), {
    recursive: true,
  });
}
