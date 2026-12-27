# Morphora for Mac

The studio in its own window, written in Rust with [Tauri](https://tauri.app). It shows the same studio as the website and
adds Mac menus, character files, export windows and recovery after a crash. It works without the internet, except for
photo reading, which downloads its models as on the website.

## Build it

Needs macOS 13 or later, Rust (version in `rust-toolchain.toml`), Node and pnpm. From the repository root:

```bash
pnpm build
node scripts/mac-app.mjs
```

The app is then at `apps/desktop/target/app/Morphora.app`, for the kind of Mac it was built on.

**Sharing it.** Without a certificate the app is signed for this Mac only, and other Macs refuse a downloaded copy. To
share it, set `MORPHORA_SIGN_ID` to a Developer ID certificate, then have Apple notarise the result.

## How it works

| File | What it does |
| --- | --- |
| `src/main.rs` | Window, menus, unsaved changes, downloads |
| `src/server.rs` | Serves the studio from `127.0.0.1:47653`, only from its own folder and only to its own address |
| `src/files.rs` | Reads and writes character files. A failed save leaves the old file whole |
| `src/dialogs.rs` | The Mac's file and question windows |
| `apps/creator/src/desktop` | The studio's side. Loaded only inside the app |

- The port never changes, because the web view stores the library under the page's address. If another program uses it, the
  app says so and quits.
- The page never sees file paths. It gets a number for each file the user picked, and can only call the seven commands
  named in `build.rs`.
- Unsaved work is copied to `~/Library/Application Support/dev.morphora.studio/unsaved.json` and removed once it is saved.
- Links open in the user's browser, and only `https` links.

## Not in it yet

Signing and notarising, updates, one app for both Intel and Apple chips, native fitting jobs, and the connection for AI
assistants, which still needs `pnpm dev:creator`.
