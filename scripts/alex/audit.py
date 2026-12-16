"""Verify that the checked-in evidence describes this exact review build."""

import base64
import hashlib
import json

from glb import out, root


def sha(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def read(name):
    return json.loads((out / name).read_text())


export = read("export-checks.json")
sg = read("styleguard_v2_report.json")
report = read("validation.json")
assert sha(out / "alex-v1.glb") == sha(root / "assets/bodies/male/alex_body.glb")
assert not any(
    a["id"] == "body_male_alex_v2"
    for a in json.loads((root / "assets/registry.json").read_text())["assets"]
)
assert sg["referenceSha256"] == sha(out / "male_base_v2.glb")
for key, digest in sg["assetHashes"].items():
    assert sha(out / (key + ".glb")) == digest
for data in (report, export):
    for key, meta in data["files"].items():
        assert sha(out / (key + ".glb")) == meta["sha256"], key
assert (
    base64.b64encode((out / "Alex-motion.glb").read_bytes())
    in (out / "Alex.html").read_bytes()
)
assert abs(export["height"] - 1.70) < 1e-5
assert len(export["animations"]) == 5
assert all(a["minY"] > -0.0001 for a in export["animations"].values())
assert all(
    not meta["errors"] and not meta["warnings"] for meta in export["files"].values()
)
tests = report["tests"]
groups = {
    "manual": tests[:10],
    "preset deltas": [t for t in tests if t["name"].startswith("morphs/")],
    "runtime": [t for t in tests if t["name"].startswith("runtime/")],
    "source": [
        t
        for t in tests
        if "/" in t["name"] and not t["name"].startswith(("runtime/", "morphs/"))
    ],
}
assert [len(g) for g in groups.values()] == [10, 5, 60, 204]
for k, group in groups.items():
    print(
        k,
        len(group),
        {
            field: sum(t[field] > 0 for t in group)
            for field in ["bodySelf", "shirt", "shorts", "layers"]
        },
    )
assert all(
    not any(t[k] for k in ["bodySelf", "shirt", "shorts", "layers"])
    for t in groups["manual"] + groups["runtime"]
)
manifest = {
    p.name: sha(p)
    for p in sorted(out.iterdir())
    if p.is_file() and p.name != "checksums.json"
}
(out / "checksums.json").write_text(json.dumps(manifest, indent=2))
