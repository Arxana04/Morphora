"""Read only ordinary Git blobs. Never check out or execute the contribution."""
from pathlib import Path
from subprocess import check_output
import os
import re


def git(*args):
    return check_output(["git", *args])


head = os.environ["HEAD_SHA"]
if not re.fullmatch("[0-9a-f]{40}", head):
    raise ValueError("Invalid commit")
if git("rev-parse", "refs/styleguard/submission").decode().strip() != head:
    raise ValueError("PR changed during validation. Retry on the new revision.")
changes = git("diff", "--no-renames", "--name-only", "-z", "HEAD..." + head).split(b"\0")
tree = {}
for entry in git("ls-tree", "-rz", head).split(b"\0"):
    if entry:
        attrs, name = entry.split(b"\t", 1)
        mode, kind, oid = attrs.split()
        tree[name] = (mode, oid)

models = set()
for name in changes:
    if name.startswith(b"styleguard/fixtures/"):
        continue
    if name.lower().endswith((b".glb", b".vrm")) and name in tree:
        models.add(name)
    if name.lower().endswith(b".json"):
        models.update(n for n in tree if n.lower().endswith((b".glb", b".vrm"))
                      and n.rsplit(b".", 1)[0] == name[:-5])
if len(models) > 30:
    raise ValueError("Limit contributions to 30 models")
if models and any(p.startswith((b"styleguard/", b".github/")) for p in changes):
    raise ValueError("Submit assets separately from validation policy and workflows")

staging = Path(os.environ["RUNNER_TEMP"]) / "incoming"
staging.mkdir()
total = 0
for i, name in enumerate(sorted(models)):
    print(i, repr(name))
    for p in (name, name.rsplit(b".", 1)[0] + b".json"):
        if p not in tree:
            continue  # Missing metadata produces a blocking validation report.
        mode, oid = tree[p]
        if mode != b"100644":
            raise ValueError("Expected a non-executable regular file")
        ext = p.rsplit(b".", 1)[1].lower().decode()
        size = int(git("cat-file", "-s", oid))
        total += size
        if size > (65536 if ext == "json" else 32 * 1024**2) or total > 128 * 1024**2:
            raise ValueError("Contribution size limit exceeded")
        (staging / f"asset-{i:03}.{ext}").write_bytes(git("cat-file", "blob", oid))
with open(os.environ["GITHUB_OUTPUT"], "a") as out:
    print(f"count={len(models)}", file=out)
