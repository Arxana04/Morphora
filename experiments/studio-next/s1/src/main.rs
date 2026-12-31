//! Experiment S1. Opens the built studio in a Tauri window, runs probe.js and prints what it found.
//! `s1 scheme` uses Tauri's own address, `s1 local` serves the same files from 127.0.0.1.
use std::{fs, io::{BufRead, BufReader, Write}, net::TcpListener, path::Path, thread, time::Duration};
use tauri::{WebviewUrl, WebviewWindowBuilder};

fn serve(root: String) -> u16 {
    let l = TcpListener::bind("127.0.0.1:0").unwrap(); let port = l.local_addr().unwrap().port();
    thread::spawn(move || for s in l.incoming().flatten() { let root = root.clone(); thread::spawn(move || {
        let mut s = s; let mut line = String::new(); let mut r = BufReader::new(s.try_clone().unwrap()); let _ = r.read_line(&mut line);
        let mut h = String::new(); while r.read_line(&mut h).unwrap_or(0) > 2 { h.clear(); }
        let url = line.split(' ').nth(1).unwrap_or("/").split('?').next().unwrap(); let file = if url == "/" { "/index.html" } else { url };
        let kind = match Path::new(file).extension().and_then(|e| e.to_str()) { Some("html") => "text/html", Some("js" | "mjs") => "text/javascript", Some("css") => "text/css", Some("json") => "application/json", Some("wasm") => "application/wasm", Some("svg") => "image/svg+xml", Some("png") => "image/png", _ => "application/octet-stream" };
        let (code, body) = if file.contains("..") { ("403 Forbidden", vec![]) } else { fs::read(format!("{root}{file}")).map_or(("404 Not Found", vec![]), |b| ("200 OK", b)) };
        let _ = write!(s, "HTTP/1.1 {code}\r\nContent-Type: {kind}\r\nContent-Length: {}\r\nCross-Origin-Opener-Policy: same-origin\r\nCross-Origin-Embedder-Policy: require-corp\r\nConnection: close\r\n\r\n", body.len());
        let _ = s.write_all(&body);
    }); });
    port
}
fn main() {
    let mode = std::env::args().nth(1).unwrap_or("scheme".into());
    let url = if mode == "local" { let port = serve(std::env::args().nth(2).expect("dist folder")); WebviewUrl::External(format!("http://127.0.0.1:{port}/").parse().unwrap()) } else { WebviewUrl::App("index.html".into()) };
    thread::spawn(|| { thread::sleep(Duration::from_secs(75)); println!("TIMEOUT"); std::process::exit(2) });
    tauri::Builder::default().setup(move |app| {
        WebviewWindowBuilder::new(app, "main", url).title("Morphora experiment S1").inner_size(1440.0, 900.0).focused(true)
            .initialization_script(include_str!("probe.js"))
            .on_document_title_changed(|_, t| if let Some(r) = t.strip_prefix("S1RESULT") { println!("{r}"); std::process::exit(0) }).build()?;
        Ok(())
    }).run(tauri::generate_context!()).unwrap();
}
