fn main() {
    // Only these can be called by the page, and only by the page this app serves. See src/main.rs.
    let commands = tauri_build::AppManifest::new().commands(&[
        "start",
        "opened",
        "open_file",
        "save_file",
        "keep",
        "ask_unsaved",
        "quit",
        "live_request",
        "stop_live",
    ]);
    tauri_build::try_build(tauri_build::Attributes::new().app_manifest(commands)).expect("tauri build");
}
