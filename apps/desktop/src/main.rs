//! Morphora for Mac. The same studio as the website, with menus, character files and exports of a Mac app.
mod dialogs;
mod files;
mod live;
mod server;

use serde::Serialize;
use std::{
    collections::HashMap,
    path::{Path, PathBuf},
    process::Command,
    sync::{Mutex, MutexGuard, PoisonError},
};
use tauri::{
    AppHandle, Manager, RunEvent, State, Url, WebviewUrl, WebviewWindowBuilder, WindowEvent, Wry,
    ipc::CapabilityBuilder,
    menu::{AboutMetadata, Menu, MenuBuilder, MenuItem, MenuItemBuilder, SubmenuBuilder},
    webview::{DownloadEvent, NewWindowResponse},
};

const REPOSITORY: &str = "https://github.com/Arxana04/Morphora";

/// The page never sees or names a path. It holds the number of a file the user picked.
#[derive(Default)]
struct Session(Mutex<Inner>);

#[derive(Default)]
struct Inner {
    files: Vec<PathBuf>,
    /// Asked for by Finder and not yet taken by the page.
    waiting: Option<PathBuf>,
    /// Name of the character with unsaved changes.
    unsaved: Option<String>,
    downloads: HashMap<String, (PathBuf, String)>,
    /// How many downloads there have been, so that no two share a temporary file.
    count: usize,
}

impl Session {
    fn lock(&self) -> MutexGuard<'_, Inner> {
        self.0.lock().unwrap_or_else(PoisonError::into_inner)
    }
}

#[derive(Serialize)]
struct Opened {
    file: usize,
    name: String,
    text: String,
}

#[derive(Serialize)]
struct Saved {
    file: usize,
    name: String,
}

#[derive(Serialize)]
struct Start {
    opened: Option<Opened>,
    recovered: Option<String>,
}

fn remember(inner: &mut Inner, path: PathBuf) -> usize {
    inner.files.iter().position(|p| *p == path).unwrap_or_else(|| {
        inner.files.push(path);
        inner.files.len() - 1
    })
}

fn load(session: &Session, path: PathBuf) -> Result<Opened, String> {
    let (text, name) = (files::read(&path)?, files::name(&path));
    Ok(Opened { file: remember(&mut session.lock(), path), name, text })
}

fn recovery(app: &AppHandle) -> Result<PathBuf, String> {
    app.path().app_data_dir().map(|dir| dir.join("unsaved.json")).map_err(|e| e.to_string())
}

fn forget_recovery(app: &AppHandle) {
    if let Ok(path) = recovery(app) {
        let _ = std::fs::remove_file(path);
    }
}

/// Called once the page listens. Offers work that was unsaved when the app last stopped without asking.
#[tauri::command]
fn start(app: AppHandle, session: State<Session>) -> Result<Start, String> {
    let recovered = recovery(&app).ok().and_then(|path| files::read(&path).ok()).filter(|_| {
        let back = dialogs::ask(
            "Bring back your unsaved character?",
            "Morphora closed before your last changes were saved.",
            &["Bring Back", "Delete"],
        ) == 0;
        if !back {
            forget_recovery(&app);
        }
        back
    });
    Ok(Start { opened: opened(session)?, recovered })
}

#[tauri::command]
fn opened(session: State<Session>) -> Result<Option<Opened>, String> {
    let path = session.lock().waiting.take();
    path.map(|path| load(&session, path)).transpose()
}

#[tauri::command]
fn open_file(session: State<Session>) -> Result<Option<Opened>, String> {
    dialogs::open("json").map(|path| load(&session, path)).transpose()
}

/// Saves to a file picked earlier, or asks for one. `None` when the user cancels.
#[tauri::command]
fn save_file(
    session: State<Session>,
    file: Option<usize>,
    name: String,
    text: String,
) -> Result<Option<Saved>, String> {
    let known = file.and_then(|file| session.lock().files.get(file).cloned());
    let Some(path) = known.or_else(|| dialogs::save(&name)) else { return Ok(None) };
    files::write(&path, &text)?;
    let name = files::name(&path);
    Ok(Some(Saved { file: remember(&mut session.lock(), path), name }))
}

/// What the window shows, and a copy of the work while it is unsaved. `text` is `None` when all is saved.
#[tauri::command]
fn keep(app: AppHandle, session: State<Session>, name: String, text: Option<String>) -> Result<(), String> {
    if let Some(window) = app.get_webview_window("main") {
        let title = if name.is_empty() {
            "Morphora".into()
        } else {
            format!("{name}{}", if text.is_some() { " — Edited" } else { "" })
        };
        window.set_title(&title).map_err(|e| e.to_string())?;
    }
    session.lock().unsaved = text.is_some().then_some(name);
    let Some(text) = text else {
        forget_recovery(&app);
        return Ok(());
    };
    let path = recovery(&app)?;
    if let Some(folder) = path.parent() {
        std::fs::create_dir_all(folder).map_err(|e| e.to_string())?;
    }
    files::write(&path, &text)
}

/// 0 save, 1 don't save, 2 cancel.
fn ask_to_save(name: &str) -> usize {
    dialogs::ask(
        &format!("Do you want to save the changes to “{name}”?"),
        "Your changes will be lost if you don’t save them.",
        &["Save", "Don’t Save", "Cancel"],
    )
}

#[tauri::command]
fn ask_unsaved(name: String) -> usize {
    ask_to_save(&name)
}

#[tauri::command]
fn quit(app: AppHandle) {
    forget_recovery(&app);
    app.exit(0);
}

/// Asks here and not in the page, so that the app can always be closed.
fn close(app: &AppHandle) {
    let unsaved = app.state::<Session>().lock().unsaved.clone();
    match unsaved.map(|name| ask_to_save(&name)) {
        None | Some(1) => quit(app.clone()),
        Some(0) => tell(app, "save-and-quit"),
        Some(_) => {}
    }
}

/// Passes a menu command to the page. `command` is always one of our own words.
fn tell(app: &AppHandle, command: &str) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.eval(format!(
            "window.dispatchEvent(new CustomEvent('morphora:menu', {{ detail: {} }}))",
            serde_json::json!(command)
        ));
    }
}

/// Opens a link in the user's browser. Nothing else is ever handed to the system.
fn browse(url: &Url) {
    if url.scheme() == "https" {
        let _ = Command::new("/usr/bin/open").arg(url.as_str()).spawn();
    }
}

fn menu(app: &AppHandle) -> tauri::Result<Menu<Wry>> {
    let item = |id: &str, text: &str, keys: &str| -> tauri::Result<MenuItem<Wry>> {
        let item = MenuItemBuilder::with_id(id, text);
        if keys.is_empty() { item } else { item.accelerator(keys) }.build(app)
    };
    let about = AboutMetadata {
        name: Some("Morphora".into()),
        version: Some(env!("CARGO_PKG_VERSION").into()),
        copyright: Some("MIT License. Parts by others, see Help.".into()),
        ..Default::default()
    };
    MenuBuilder::new(app)
        .item(
            &SubmenuBuilder::new(app, "Morphora")
                .about(Some(about))
                .separator()
                .services()
                .separator()
                .hide()
                .hide_others()
                .show_all()
                .separator()
                .item(&item("quit", "Quit Morphora", "Cmd+Q")?)
                .build()?,
        )
        .item(
            &SubmenuBuilder::new(app, "File")
                .item(&item("new", "New Character", "Cmd+N")?)
                .item(&item("open", "Open…", "Cmd+O")?)
                .separator()
                .item(&item("save", "Save", "Cmd+S")?)
                .item(&item("save-as", "Save As…", "Cmd+Shift+S")?)
                .separator()
                .item(&item("export", "Export 3D Model…", "Cmd+E")?)
                .separator()
                .item(&item("close", "Close", "Cmd+W")?)
                .build()?,
        )
        .item(
            &SubmenuBuilder::new(app, "Edit")
                .item(&item("undo", "Undo", "Cmd+Z")?)
                .item(&item("redo", "Redo", "Cmd+Shift+Z")?)
                .separator()
                .cut()
                .copy()
                .paste()
                .select_all()
                .build()?,
        )
        .item(
            &SubmenuBuilder::new(app, "View")
                .item(&item("view-front", "Front", "Cmd+1")?)
                .item(&item("view-side", "Side", "Cmd+2")?)
                .item(&item("view-back", "Back", "Cmd+3")?)
                .item(&item("view-fit", "Whole Character", "Cmd+0")?)
                .separator()
                .fullscreen()
                .build()?,
        )
        .item(&SubmenuBuilder::new(app, "Window").minimize().maximize().build()?)
        .item(
            &SubmenuBuilder::new(app, "Help")
                .item(&item("website", "Morphora on GitHub", "")?)
                .item(&item("licences", "Licences", "")?)
                .build()?,
        )
        .build()
}

/// The page saves pictures, videos and models as downloads. They go to a temporary file, then where the user says.
fn download(app: &AppHandle, event: DownloadEvent) -> bool {
    let session = app.state::<Session>();
    match event {
        DownloadEvent::Requested { url, destination } => {
            let name = files::name(destination);
            let mut inner = session.lock();
            let part = std::env::temp_dir().join(format!("morphora-{}-{}.part", std::process::id(), inner.count));
            inner.count += 1;
            let _ = std::fs::remove_file(&part);
            destination.clone_from(&part);
            inner.downloads.insert(url.to_string(), (part, name));
        }
        DownloadEvent::Finished { url, success, .. } => {
            let Some((part, name)) = session.lock().downloads.remove(url.as_str()) else { return true };
            // Outside the web view's callback, because the question waits for the user.
            let app = app.clone();
            tauri::async_runtime::spawn(async move {
                let _ = app.run_on_main_thread(move || finish_download(&part, &name, success));
            });
        }
        _ => {}
    }
    true
}

fn finish_download(part: &Path, name: &str, success: bool) {
    let result = if success {
        dialogs::save(name).map_or(Ok(()), |to| files::move_to(part, &to).map_err(|e| e.to_string()))
    } else {
        Err("The studio stopped sending it.".into())
    };
    let _ = std::fs::remove_file(part);
    if let Err(why) = result {
        dialogs::ask(&format!("{name} could not be saved."), &why, &["OK"]);
    }
}

fn setup(app: &AppHandle) -> Result<(), Box<dyn std::error::Error>> {
    let studio = app.path().resource_dir()?.join("studio");
    let port = server::serve(&studio, server::PORT).map_err(|e| match e.kind() {
        std::io::ErrorKind::AddrInUse => format!("Another program is using port {} on this Mac. Your characters are stored under that address, so Morphora cannot use another one. Close that program and try again.", server::PORT),
        _ => format!("The studio files are missing or damaged. Install Morphora again. ({e})"),
    })?;
    let origin = format!("http://127.0.0.1:{port}");
    app.add_capability(
        ["start", "opened", "open-file", "save-file", "keep", "ask-unsaved", "quit", "live-request", "stop-live"]
            .iter()
            .fold(
                CapabilityBuilder::new("studio").local(false).remote(format!("{origin}/*")).window("main"),
                |c, command| c.permission(format!("allow-{command}")),
            ),
    )?;
    let downloads = app.clone();
    let route = if studio.join("live-examples/library.json").is_file() { "studio/live" } else { "studio" };
    WebviewWindowBuilder::new(app, "main", WebviewUrl::External(format!("{origin}/#/{route}").parse()?))
        .title("Morphora")
        .inner_size(1440.0, 900.0)
        .min_inner_size(1024.0, 640.0)
        .on_navigation(move |url| {
            let ours =
                url.origin().ascii_serialization() == origin || matches!(url.scheme(), "blob" | "data" | "about");
            if !ours {
                browse(url);
            }
            ours
        })
        .on_new_window(|url, _| {
            browse(&url);
            NewWindowResponse::Deny
        })
        .on_download(move |_, event| download(&downloads, event))
        .build()?;
    Ok(())
}

fn main() {
    let app = tauri::Builder::default()
        .manage(Session::default())
        .manage(live::LiveJob::default())
        .menu(menu)
        .on_menu_event(|app, event| match event.id().as_ref() {
            "quit" | "close" => close(app),
            "website" => browse(&Url::parse(REPOSITORY).expect("a fixed address")),
            "licences" => {
                if let Ok(folder) = app.path().resource_dir() {
                    let _ = Command::new("/usr/bin/open").arg("-t").arg(folder.join("LICENCES.txt")).spawn();
                }
            }
            command => tell(app, command),
        })
        .on_window_event(|window, event| {
            if let WindowEvent::CloseRequested { api, .. } = event {
                api.prevent_close();
                close(window.app_handle());
            }
        })
        .invoke_handler(tauri::generate_handler![
            start,
            opened,
            open_file,
            save_file,
            keep,
            ask_unsaved,
            quit,
            live::live_request,
            live::stop_live
        ])
        .build(tauri::generate_context!())
        .expect("the app settings are part of the app");
    app.run(|app, event| match event {
        RunEvent::Exit => app.state::<live::LiveJob>().stop(),
        RunEvent::Ready => {
            if let Err(why) = setup(app) {
                dialogs::ask("Morphora cannot start.", &why.to_string(), &["Quit"]);
                app.exit(1);
            }
        }
        RunEvent::Opened { urls } => {
            if let Some(path) = urls.iter().rev().find_map(|url| url.to_file_path().ok()) {
                app.state::<Session>().lock().waiting = Some(path);
                tell(app, "opened");
            }
        }
        _ => {}
    });
}
