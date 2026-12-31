// Puts the built studio and the Rust shell together as Morphora.app.
//   pnpm build && node scripts/mac-app.mjs [folder]     default folder: apps/desktop/target/app
// Needs macOS and Rust, see apps/desktop/rust-toolchain.toml.
// MORPHORA_SIGN_ID   name of a Developer ID certificate. Without it the app is signed for this Mac only, and other Macs
//                    will refuse to open a downloaded copy.
import { execFileSync } from 'node:child_process';
import { copyFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url)), desktop = path.join(root, 'apps/desktop'), studio = path.join(root, 'apps/creator/dist');
const target = process.env.CARGO_TARGET_DIR ?? path.join(desktop, 'target'), out = path.resolve(process.argv[2] ?? path.join(desktop, 'target/app'));
const run = (command, args, options = {}) => execFileSync(command, args, { cwd: desktop, stdio: 'inherit', ...options });
const read = (command, args) => execFileSync(command, args, { cwd: desktop, encoding: 'utf8', maxBuffer: 1 << 28 });

if (process.platform !== 'darwin') throw new Error('The Mac app can only be packaged on a Mac.');
if (!existsSync(path.join(studio, 'index.html'))) throw new Error('Build the studio first: pnpm build');
// The app serves the studio from the top of its address.
if (!readFileSync(path.join(studio, 'index.html'), 'utf8').includes('"/assets/')) throw new Error('The studio was built for a sub-path. Build it again without MORPHORA_BASE.');

run('cargo', ['build', '--release', '--locked']);
const { packages, resolve } = JSON.parse(read('cargo', ['metadata', '--format-version', '1', '--locked', '--filter-platform', `${process.arch === 'arm64' ? 'aarch64' : 'x86_64'}-apple-darwin`]));
const version = packages.find((p) => p.id === resolve.root).version;

/** Licence texts of everything in the app. Libraries that ship none get their licence's name and address. */
function licences() {
  const of = ({ name, version, license, repository, manifest_path }) => {
    const folder = path.dirname(manifest_path);
    const texts = readdirSync(folder, { withFileTypes: true }).filter((f) => f.isFile() && /^(licen[cs]e|copying|notice|copyright)/i.test(f.name)).map((f) => readFileSync(path.join(folder, f.name), 'utf8').trim());
    return `${name} ${version}\n${license}\n${repository ?? `https://crates.io/crates/${name}`}\n\n${texts.join('\n\n')}`.trim();
  };
  const own = ['LICENSE', 'THIRD_PARTY_NOTICES.md', 'apps/creator/THIRD_PARTY_NOTICES.md', 'node_modules/pngjs/LICENSE'].map((f) => readFileSync(path.join(root, f), 'utf8').trim());
  return [...own, ...packages.filter((p) => p.source).sort((a, b) => a.name.localeCompare(b.name)).map(of)].join(`\n\n${'='.repeat(80)}\n\n`) + '\n';
}

function icon(to) {
  const work = mkdtempSync(path.join(tmpdir(), 'morphora-icon-')), set = path.join(work, 'icon.iconset');
  mkdirSync(set);
  for (const size of [16, 32, 128, 256, 512]) for (const scale of [1, 2]) {
    run('sips', ['-z', `${size * scale}`, `${size * scale}`, 'icons/icon.png', '--out', path.join(set, `icon_${size}x${size}${scale === 2 ? '@2x' : ''}.png`)], { stdio: 'ignore' });
  }
  run('iconutil', ['-c', 'icns', set, '-o', to]);
  rmSync(work, { recursive: true });
}

const plist = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>CFBundleName</key><string>Morphora</string>
<key>CFBundleDisplayName</key><string>Morphora</string>
<key>CFBundleIdentifier</key><string>dev.morphora.studio</string>
<key>CFBundleExecutable</key><string>morphora</string>
<key>CFBundleIconFile</key><string>icon</string>
<key>CFBundlePackageType</key><string>APPL</string>
<key>CFBundleShortVersionString</key><string>${version}</string>
<key>CFBundleVersion</key><string>${version}</string>
<key>LSMinimumSystemVersion</key><string>13.0</string>
<key>LSApplicationCategoryType</key><string>public.app-category.graphics-design</string>
<key>NSHighResolutionCapable</key><true/>
<key>NSCameraUsageDescription</key><string>Animate your avatar from face movements when you start camera tracking. Processing stays on this Mac.</string>
<key>NSMicrophoneUsageDescription</key><string>Use microphone volume to move the puppet’s mouth when you turn on voice control.</string>
<key>CFBundleDocumentTypes</key><array><dict>
<key>CFBundleTypeName</key><string>Morphora character</string>
<key>CFBundleTypeRole</key><string>Editor</string>
<key>LSHandlerRank</key><string>Alternate</string>
<key>LSItemContentTypes</key><array><string>public.json</string></array>
</dict></array>
</dict></plist>
`;

const app = path.join(out, 'Morphora.app'), contents = path.join(app, 'Contents'), resources = path.join(contents, 'Resources');
rmSync(app, { recursive: true, force: true });
mkdirSync(path.join(contents, 'MacOS'), { recursive: true });
mkdirSync(resources);
copyFileSync(path.join(target, 'release/morphora'), path.join(contents, 'MacOS/morphora'));
cpSync(studio, path.join(resources, 'studio'), { recursive: true });
// Helpers stay outside the directory served over HTTP.
for (const dir of ['bin','lib']) {
  const src=path.join(root,'packages/morphora-mcp',dir), dst=path.join(resources,'packages/morphora-mcp',dir);
  mkdirSync(dst,{recursive:true});
  for (const file of readdirSync(src)) if (file.endsWith('.mjs')) copyFileSync(path.join(src,file),path.join(dst,file));
}
mkdirSync(path.join(resources,'scripts'),{recursive:true});
mkdirSync(path.join(resources,'packages/puppet/dist'),{recursive:true});
copyFileSync(path.join(root,'packages/puppet/dist/archive.js'),path.join(resources,'packages/puppet/dist/archive.js'));
writeFileSync(path.join(resources,'packages/puppet/package.json'),'{"type":"module"}');
for(const file of ['puppetloom-build.mjs','puppetloom-cubism.mjs']) copyFileSync(path.join(root,'scripts',file),path.join(resources,'scripts',file));
cpSync(path.join(root,'node_modules/pngjs'),path.join(resources,'node_modules/pngjs'),{recursive:true,dereference:true});
const examples=path.join(root,'.morphora/live-examples');
if (process.env.MORPHORA_INCLUDE_LIVE_EXAMPLES==='1' && existsSync(examples)) {
  const dir=path.join(resources,'studio/live-examples');
  mkdirSync(dir,{recursive:true});
  const names=readdirSync(examples,{withFileTypes:true}).filter(f=>f.isFile() && /^[a-zA-Z0-9 _-]{1,32}\.mopuppet$/.test(f.name)).map(f=>f.name.slice(0,-9)).sort().reverse().slice(0,8);
  for (const name of names) copyFileSync(path.join(examples,name+'.mopuppet'),path.join(dir,name+'.mopuppet'));
  writeFileSync(path.join(dir,'library.json'),JSON.stringify(names));
}
writeFileSync(path.join(contents, 'Info.plist'), plist);
writeFileSync(path.join(resources, 'LICENCES.txt'), licences());
icon(path.join(resources, 'icon.icns'));
const id = process.env.MORPHORA_SIGN_ID;
run('codesign', ['--force', '--options', 'runtime', '--entitlements', path.join(desktop, 'media.entitlements'), ...(id ? ['--timestamp'] : []), '--sign', id ?? '-', app]);
run('codesign', ['--verify', '--strict', app]);
console.log(app);
