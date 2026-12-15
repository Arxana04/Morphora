"""Build a deterministic, local-only source distribution from an explicit inventory."""
import argparse
import gzip
import hashlib
import io
import json
from pathlib import Path
import re
import subprocess
import tarfile
from tempfile import TemporaryDirectory


def digest(data):
    return hashlib.sha256(data).hexdigest()


def collect():
    inventory = {}
    sources = """
    .gitignore .prettierrc package.json package-lock.json tsconfig.json index.html
    README.md SECURITY.md CONTRIBUTING.md PROGRESS.md STYLEGUARD_AUDIT.md
    instructions.md instructions/*.md instructions/clothing/*.md
    bin.mjs audit-references.mjs scripts.mjs release.py vite.config.ts vitest.config.ts playwright.config.ts
    apps/validator-dashboard/*.ts apps/validator-dashboard/*.tsx apps/validator-dashboard/*.css
    packages/*/*.ts tests/*.ts docs/*.md standards/*.standard.json standards/*.md
    reference-assets/README.md reference-assets/CHARACTER-LIBRARY-LICENSE.txt
    reference-assets/base-bodies/catalog.json reference-assets/animations/locomotion.json
    reference-assets/animations/extract.mjs
    fixtures/generate.mjs fixtures/spring.mjs fixtures/invalid/metadata.json
    optional/vision/*.py optional/vision/setup.mjs optional/vision/requirements.txt
    .github/workflows/collect.py
    """.split()
    for model in ['valid/crew.glb', 'valid/humanoid.vrm', 'fit/intersecting.glb',
                  'invalid/corrupt.glb', 'invalid/weights.glb', 'invalid/metallic.glb', 'motion/strand.vrm']:
        sources += ['fixtures/' + model, 'fixtures/' + model[:-4] + '.json']
    for pattern in sources:
        matches = list(Path('.').glob(pattern))
        if not matches:
            raise ValueError(f'Missing release input {pattern}')
        for path in matches:
            if not path.is_file() or any(p.is_symlink() for p in [path, *path.parents]):
                raise ValueError(f'Unexpected release input {path}')
            inventory[path.as_posix()] = path.read_bytes()
    catalog = json.loads(inventory['reference-assets/base-bodies/catalog.json'])
    for gender in ['male', 'female']:
        data = Path(f'public/references/{gender}.glb').read_bytes()
        if digest(data) != catalog[gender]['sha256']:
            raise ValueError(f'Unpinned reference {gender}')
        inventory[f'reference-assets/base-bodies/{gender}.glb'] = data
    inventory['SHA256SUMS'] = ''.join(
        f'{digest(data)}  {name}\n' for name, data in sorted(inventory.items())
    ).encode()
    return inventory


def smoke(archive, files, name):
    # Reconstruct only expected regular files. A broken or stale package must fail the release.
    with TemporaryDirectory() as tmp:
        work = Path(tmp)
        with tarfile.open(archive) as tar:
            if tar.getnames() != [name + '/' + key for key in sorted(files)]:
                raise ValueError('Unexpected archive contents')
            for entry in tar:
                relative = entry.name.split('/', 1)[1]
                if not entry.isfile() or entry.size != len(files[relative]):
                    raise ValueError('Unexpected archive entry')
                data = tar.extractfile(entry).read()
                if data != files[relative]:
                    raise ValueError('Damaged archive entry')
                dest = work / relative
                dest.parent.mkdir(parents=True, exist_ok=True)
                dest.write_bytes(data)
                dest.chmod(entry.mode)
        subprocess.run(['npm', 'ci', '--ignore-scripts', '--no-audit', '--no-fund', '--prefer-offline'],
                       cwd=work, check=True, timeout=300)
        subprocess.run(['npm', 'run', 'build'], cwd=work, check=True, timeout=180)
        report = json.loads(subprocess.check_output(
            ['node', 'bin.mjs', 'render', 'fixtures/valid/crew.glb', '--json'], cwd=work, timeout=150))
        if report['outcome'] != 'REVIEW_REQUIRED' or len(report['renders']) != 12:
            raise ValueError('Standalone render failed')
        print('Standalone installation, type check, build and 12 previews passed.')


def build(check):
    files = collect()
    version = json.loads(files['package.json'])['version']
    if not re.fullmatch(r'\d+\.\d+\.\d+', version) or json.loads(files['package-lock.json'])['version'] != version:
        raise ValueError('Version mismatch')
    name = 'styleguard-' + version
    out = Path('release')
    out.mkdir(exist_ok=True)
    with TemporaryDirectory(dir=out) as tmp:
        archive = Path(tmp) / (name + '.tar.gz')
        with archive.open('wb') as dest, gzip.GzipFile(filename='', fileobj=dest, mode='wb', mtime=0) as gz:
            with tarfile.open(mode='w|', fileobj=gz, format=tarfile.USTAR_FORMAT) as tar:
                for filename, data in sorted(files.items()):
                    info = tarfile.TarInfo(name + '/' + filename)
                    info.mode = 0o755 if filename == 'bin.mjs' else 0o644
                    info.size = len(data)
                    tar.addfile(info, io.BytesIO(data))
        if check:
            smoke(archive, files, name)
        checksum = digest(archive.read_bytes()) + '  ' + archive.name
        manifest = archive.with_suffix('.gz.sha256')
        manifest.write_text(checksum + '\n')
        archive.replace(out / archive.name)
        manifest.replace(out / manifest.name)
        print(checksum)


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--smoke', action='store_true')
    build(parser.parse_args().smoke)
