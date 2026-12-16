import { expect, it } from "vitest";
import { BODY_PRESETS } from "@character-studio/shared-types";
import {
  HUMANOID_V1_PARENTS,
  HUMANOID_V1_SOCKETS,
} from "@character-studio/rigging";
import { legacyAssets } from "../../scripts/runtime-assets";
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
