"""Collect non-executable submission blobs from the PR tree without checking it out."""
import hashlib
import json
import os
from pathlib import Path
import re
from subprocess import check_output


def git(*args):
    return check_output(["git", "--no-replace-objects", "--literal-pathspecs", *args], timeout=45)


head = os.environ["HEAD_SHA"]
if not re.fullmatch("[0-9a-f]{40}", head):
    raise ValueError("Invalid commit")
if git("rev-parse", "refs/styleguard/submission").decode().strip() != head:
    raise ValueError("PR changed during validation. Retry on the new revision.")
base = git("merge-base", "HEAD", head).strip().decode()
changes = git("diff", "--no-renames", "--name-only", "-z", base, head).split(b"\0")[:-1]
if len(changes) > 1000:
    raise ValueError("Split large changes for review")


def inventory(revision):
    tree = {}
    for entry in git("ls-tree", "-rz", revision).split(b"\0"):
        if entry:
            attrs, name = entry.split(b"\t", 1)
            mode, _, oid = attrs.split()
            tree[name] = (mode, oid)
    return tree


before, after = inventory(base), inventory(head)
models, removed, sensitive = set(), [], []
extensions = (b".glb", b".vrm")
lookup = {}
for name in before.keys() | after.keys():
    if name.lower().endswith(extensions):
        lookup.setdefault(name[:-4], []).append(name)
for name in changes:
    lower = name.lower()
    if lower.startswith((b"assets/", b"styleguard/registry/")):
        raise ValueError("Direct runtime library edits are blocked. Submit outside assets/ for signed publication.")
    if lower.startswith((b"styleguard/", b".github/", b"packages/", b"apps/", b"scripts/")) or lower in (
        b"package.json", b"pnpm-lock.yaml", b"pnpm-workspace.yaml", b"codeowners"
    ):
        sensitive.append(name)
        continue
    if lower.endswith(extensions):
        if name in after:
            models.add(name)
        else:
            removed.append(name)
    if lower.endswith(b".json"):
        models.update(p for p in lookup.get(name[:-5], []) if p in after)
    if name in after and after[name][0] != b"100644" and lower.startswith(b"submissions/"):
        raise ValueError("Non-regular submission file")

if len(models) > 30:
    raise ValueError("Limit contributions to 30 models")
if (models or removed) and (sensitive or any(
    not p.lower().endswith((*extensions, b".json", b".png", b".jpg", b".jpeg", b".md", b".txt")) for p in changes
)):
    raise ValueError("Submit assets separately from validation policy, workflows and executable code")

staging = Path(os.environ["RUNNER_TEMP"]) / "incoming"
staging.mkdir()
total = 0
manifest = {"commit": head, "validatorCommit": git("rev-parse", "HEAD").decode().strip(), "files": [],
            "removed": [p.decode() for p in removed], "protectedChanges": [p.decode() for p in sensitive]}
for i, name in enumerate(sorted(models)):
    for p in (name, name[:-4] + b".json"):
        if p not in after:
            raise ValueError("Missing or deleted metadata sidecar")
        mode, oid = after[p]
        if mode != b"100644":
            raise ValueError("Expected a non-executable regular file")
        ext = p.rsplit(b".", 1)[1].lower().decode()
        size = int(git("cat-file", "-s", oid))
        total += size
        if size > (65536 if ext == "json" else 32 * 1024**2) or total > 128 * 1024**2:
            raise ValueError("Contribution size limit exceeded")
        data = git("cat-file", "blob", oid)
        staged = f"asset-{i:03}.{ext}"
        (staging / staged).write_bytes(data)
        manifest["files"].append({"source": p.decode(), "staged": staged,
                                  "sha256": hashlib.sha256(data).hexdigest()})
(staging / "submission.json").write_text(json.dumps(manifest, indent=2))
with open(os.environ["GITHUB_OUTPUT"], "a") as out:
    print(f"count={len(models)}", file=out)
    print(f"review={str(bool(models or removed or sensitive)).lower()}", file=out)
