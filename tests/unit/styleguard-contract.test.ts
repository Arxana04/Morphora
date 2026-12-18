import { expect, it } from "vitest";
import { BODY_PRESETS } from "@character-studio/shared-types";
import {
  HUMANOID_V1_PARENTS,
  HUMANOID_V1_SOCKETS,
} from "@character-studio/rigging";
import { legacyAssets, previewAssets, runtimeAssets } from "../../scripts/runtime-assets";
import catalog from "../../styleguard/reference-assets/base-bodies/catalog.json";
import rig from "../../styleguard/standards/rig.standard.json";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

it("matches every runtime joint, socket and preset to the standalone validation snapshot", () => {
  expect(rig.hierarchy).toEqual(HUMANOID_V1_PARENTS);
  expect(rig.sockets).toEqual(HUMANOID_V1_SOCKETS);
  for (const gender of ["male", "female"] as const) {
    expect(catalog[gender].presets).toEqual(
      BODY_PRESETS.filter((p) => p.gender === gender).map(
        ({ id, morphs, proportions, defaultHeight }) => ({
          id,
          morphs,
          proportions,
          defaultHeight,
        }),
      ),
    );
  }
});
it("keeps private work out of builds and rejects metadata, byte and link replacement", () => {
  const files = legacyAssets(process.cwd());
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "runtime-contract-"));
  try {
    for (const [file, data] of files) {
      const name = path.join(tmp, file);
      fs.mkdirSync(path.dirname(name), { recursive: true });
      fs.writeFileSync(name, data);
    }
    const registry = path.join(tmp, "assets/registry.json");
    const meta = JSON.parse(fs.readFileSync(registry, "utf8"));
    expect(meta.assets).toHaveLength(4);
    meta.assets.push({
      ...meta.assets[0],
      id: "private",
      assetQuality: "temporary_dev",
    });
    fs.writeFileSync(registry, JSON.stringify(meta));
    expect(
      legacyAssets(tmp).get("assets/registry.json")?.toString(),
    ).not.toContain("private");
    meta.assets[4].assetQuality = "production";
    fs.writeFileSync(registry, JSON.stringify(meta));
    expect(() => legacyAssets(tmp)).toThrow(/Unverified registry/);
    fs.writeFileSync(registry, files.get("assets/registry.json")!);
    const model = path.join(tmp, meta.assets[0].modelUrl);
    fs.writeFileSync(model, "replaced");
    expect(() => legacyAssets(tmp)).toThrow(/mismatch/);
    fs.unlinkSync(model);
    fs.symlinkSync(registry, model);
    expect(() => legacyAssets(tmp)).toThrow(/link/);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

it("serves in-review models only as pinned previews beside the signed legacy channel", () => {
  const files = runtimeAssets(process.cwd());
  const registry = JSON.parse(files.get("assets/registry.json")!.toString());
  const preview = registry.assets.filter((a: { assetQuality: string }) => a.assetQuality === "temporary_dev");
  expect(registry.assets.length - preview.length).toBe(4);
  expect(preview.map((a: { id: string }) => a.id)).toContain("body_female_anya_v2");
  for (const a of registry.assets) expect(files.has(a.modelUrl.slice(1))).toBe(true);
  expect(files.has("assets/alex-preview/male_base_v2.glb")).toBe(true);
  // Legacy bytes always win over the preview list.
  for (const [file, data] of legacyAssets(process.cwd()))
    if (file !== "assets/registry.json" && file !== "assets/library-provenance.json") expect(files.get(file)).toEqual(data);

  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "runtime-preview-"));
  try {
    const copy = (rel: string) => {
      fs.mkdirSync(path.dirname(path.join(tmp, rel)), { recursive: true });
      fs.copyFileSync(path.join(process.cwd(), rel), path.join(tmp, rel));
    };
    copy("assets/registry.json");
    const inventory = JSON.parse(fs.readFileSync("styleguard/standards/preview-inventory.json", "utf8"));
    for (const { source } of Object.values(inventory.files) as { source: string }[]) copy(source);
    expect(previewAssets(tmp).files.size).toBe(Object.keys(inventory.files).length);
    fs.writeFileSync(path.join(tmp, "assets/bodies/female/female_base_v2.glb"), "replaced");
    expect(() => previewAssets(tmp)).toThrow(/mismatch/);
    copy("assets/bodies/female/female_base_v2.glb");
    const meta = JSON.parse(fs.readFileSync(path.join(tmp, "assets/registry.json"), "utf8"));
    meta.assets.push({ ...meta.assets[0], id: "unpinned", assetQuality: "temporary_dev" });
    fs.writeFileSync(path.join(tmp, "assets/registry.json"), JSON.stringify(meta));
    expect(() => previewAssets(tmp)).toThrow(/Unpinned preview/);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}, 60_000);
