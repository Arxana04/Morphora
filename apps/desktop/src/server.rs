//! Serves the built studio to the window from 127.0.0.1.
//!
//! Tauri's own `tauri://` address has no shared memory and did not open the studio (experiment S1), so the page comes
//! from a local address. It only reads files inside one folder, and only answers requests addressed to 127.0.0.1.
use std::{
    fs::File,
    io::{self, BufRead, BufReader, Read, Seek, SeekFrom, Write},
    net::{Ipv4Addr, TcpListener, TcpStream},
    path::{Path, PathBuf},
    sync::Arc,
    thread,
    time::Duration,
};

/// Characters saved in the studio belong to the page's address, so the port must never change.
pub const PORT: u16 = 47653;
const MAX_HEAD: u64 = 16 * 1024;

/// Starts serving `root` and returns the port. Port 0 picks a free one, for tests.
pub fn serve(root: &Path, port: u16) -> io::Result<u16> {
    let root = Arc::new(root.canonicalize()?);
    let listener = TcpListener::bind((Ipv4Addr::LOCALHOST, port))?;
    let port = listener.local_addr()?.port();
    thread::spawn(move || {
        for stream in listener.incoming().flatten() {
            let root = Arc::clone(&root);
            // A closed connection is the page's business, not ours.
            thread::spawn(move || drop(answer(stream, &root, port)));
        }
    });
    Ok(port)
}

struct Request {
    method: String,
    path: String,
    host: String,
    range: Option<String>,
}

fn read_request(stream: &TcpStream) -> io::Result<Request> {
    let mut lines = BufReader::new(stream.take(MAX_HEAD)).lines();
    let first = lines.next().transpose()?.unwrap_or_default();
    let mut words = first.split(' ');
    let mut request = Request {
        method: words.next().unwrap_or_default().into(),
        path: words.next().unwrap_or_default().into(),
        host: String::new(),
        range: None,
    };
    for line in lines {
        let line = line?;
        if line.is_empty() {
            return Ok(request);
        }
        if let Some((name, value)) = line.split_once(':') {
            match name.to_ascii_lowercase().as_str() {
                "host" => request.host = value.trim().into(),
                "range" => request.range = Some(value.trim().into()),
                _ => {}
            }
        }
    }
    Err(io::Error::new(io::ErrorKind::InvalidData, "the request has no end"))
}

fn answer(mut stream: TcpStream, root: &Path, port: u16) -> io::Result<()> {
    stream.set_read_timeout(Some(Duration::from_secs(10)))?;
    stream.set_write_timeout(Some(Duration::from_secs(60)))?;
    let request = read_request(&stream)?;
    // Another website can point its own name at 127.0.0.1. Its requests carry that name.
    if request.host != format!("127.0.0.1:{port}") {
        return refuse(&mut stream, "403 Forbidden");
    }
    if request.method != "GET" && request.method != "HEAD" {
        return refuse(&mut stream, "405 Method Not Allowed");
    }
    let Some(path) = find(root, &request.path) else {
        return refuse(&mut stream, "404 Not Found");
    };
    let mut file = File::open(&path)?;
    let length = file.metadata()?.len();
    let range = match request.range.as_deref().map(|r| parse_range(r, length)) {
        Some(Some(range)) => Some(range),
        Some(None) => return refuse(&mut stream, "416 Range Not Satisfiable"),
        None => None,
    };
    let (start, end) = range.unwrap_or((0, length));
    let status = if range.is_some() { "206 Partial Content" } else { "200 OK" };
    let part = range.map_or(String::new(), |(a, b)| format!("Content-Range: bytes {a}-{}/{length}\r\n", b - 1));
    write!(
        stream,
        "HTTP/1.1 {status}\r\nContent-Type: {}\r\nContent-Length: {}\r\n{part}Accept-Ranges: bytes\r\nCache-Control: no-store\r\n\
         X-Content-Type-Options: nosniff\r\nCross-Origin-Opener-Policy: same-origin\r\nCross-Origin-Embedder-Policy: require-corp\r\n\
         Cross-Origin-Resource-Policy: same-origin\r\nConnection: close\r\n\r\n",
        kind(&path),
        end - start
    )?;
    if request.method == "GET" {
        file.seek(SeekFrom::Start(start))?;
        io::copy(&mut file.take(end - start), &mut stream)?;
    }
    stream.flush()
}

fn refuse(stream: &mut TcpStream, status: &str) -> io::Result<()> {
    write!(stream, "HTTP/1.1 {status}\r\nContent-Length: 0\r\nConnection: close\r\n\r\n")
}

/// The file a web address stands for. `None` when there is none, or when it lies outside the folder.
fn find(root: &Path, address: &str) -> Option<PathBuf> {
    let path = decode(address.split(['?', '#']).next()?)?;
    let relative = path.strip_prefix('/')?;
    if relative.contains(['\0', '\\']) || relative.starts_with('/') {
        return None;
    }
    let file = root.join(if relative.is_empty() { "index.html" } else { relative }).canonicalize().ok()?;
    (file.starts_with(root) && file.is_file()).then_some(file)
}

fn decode(text: &str) -> Option<String> {
    let mut bytes = text.bytes();
    let mut out = Vec::with_capacity(text.len());
    while let Some(byte) = bytes.next() {
        out.push(if byte == b'%' {
            let high = char::from(bytes.next()?).to_digit(16)?;
            let low = char::from(bytes.next()?).to_digit(16)?;
            u8::try_from(high * 16 + low).ok()?
        } else {
            byte
        });
    }
    String::from_utf8(out).ok()
}

/// One byte range as start and end, the end not included. Video needs this in the system web view.
fn parse_range(text: &str, length: u64) -> Option<(u64, u64)> {
    let (from, to) = text.strip_prefix("bytes=")?.split_once('-')?;
    let (start, end) = match (from.parse::<u64>().ok(), to.parse::<u64>().ok()) {
        (Some(from), Some(to)) => (from, to.saturating_add(1).min(length)),
        (Some(from), None) if to.is_empty() => (from, length),
        (None, Some(last)) if from.is_empty() => (length.saturating_sub(last), length),
        _ => return None,
    };
    (start < end).then_some((start, end))
}

fn kind(path: &Path) -> &'static str {
    match path.extension().and_then(|e| e.to_str()).unwrap_or_default() {
        "html" => "text/html; charset=utf-8",
        "js" | "mjs" => "text/javascript; charset=utf-8",
        "css" => "text/css; charset=utf-8",
        "json" => "application/json",
        "wasm" => "application/wasm",
        "svg" => "image/svg+xml",
        "png" => "image/png",
        "jpg" | "jpeg" => "image/jpeg",
        "webp" => "image/webp",
        "gif" => "image/gif",
        "mp4" => "video/mp4",
        "webm" => "video/webm",
        "woff2" => "font/woff2",
        "glb" => "model/gltf-binary",
        _ => "application/octet-stream",
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;

    fn site(name: &str) -> (PathBuf, u16) {
        let top = std::env::temp_dir().join(format!("morphora-server-{name}-{}", std::process::id()));
        let root = top.join("site");
        fs::create_dir_all(root.join("a b")).unwrap();
        fs::write(top.join("secret.txt"), "secret").unwrap();
        fs::write(root.join("index.html"), "<p>home").unwrap();
        fs::write(root.join("a b/x.wasm"), "0123456789").unwrap();
        #[cfg(unix)]
        if !root.join("link.txt").exists() {
            std::os::unix::fs::symlink(top.join("secret.txt"), root.join("link.txt")).unwrap();
        }
        let port = serve(&root, 0).unwrap();
        (top, port)
    }

    fn ask(port: u16, line: &str, headers: &str) -> String {
        let mut stream = TcpStream::connect((Ipv4Addr::LOCALHOST, port)).unwrap();
        write!(stream, "{line} HTTP/1.1\r\n{headers}\r\n").unwrap();
        let mut out = String::new();
        stream.read_to_string(&mut out).unwrap();
        out
    }

    #[test]
    fn serves_files_with_the_isolation_headers() {
        let (top, port) = site("files");
        let host = format!("Host: 127.0.0.1:{port}\r\n");
        let home = ask(port, "GET /?x=1", &host);
        assert!(home.starts_with("HTTP/1.1 200 OK") && home.ends_with("<p>home"), "{home}");
        assert!(
            home.contains("Cross-Origin-Opener-Policy: same-origin")
                && home.contains("Cross-Origin-Embedder-Policy: require-corp")
        );
        let wasm = ask(port, "GET /a%20b/x.wasm", &host);
        assert!(wasm.contains("Content-Type: application/wasm") && wasm.ends_with("0123456789"), "{wasm}");
        let head = ask(port, "HEAD /a%20b/x.wasm", &host);
        assert!(head.contains("Content-Length: 10") && head.ends_with("\r\n\r\n"), "{head}");
        fs::remove_dir_all(top).unwrap();
    }

    #[test]
    fn serves_parts_of_a_file() {
        let (top, port) = site("parts");
        let part = |range: &str| {
            ask(port, "GET /a%20b/x.wasm", &format!("host: 127.0.0.1:{port}\r\nrange: bytes={range}\r\n"))
        };
        assert!(part("2-4").contains("Content-Range: bytes 2-4/10") && part("2-4").ends_with("\r\n\r\n234"));
        assert!(
            part("7-").ends_with("\r\n\r\n789")
                && part("-2").ends_with("\r\n\r\n89")
                && part("8-99").ends_with("\r\n\r\n89")
        );
        assert!(
            part("10-").starts_with("HTTP/1.1 416")
                && part("5-2").starts_with("HTTP/1.1 416")
                && part("x-2").starts_with("HTTP/1.1 416")
        );
        fs::remove_dir_all(top).unwrap();
    }

    #[test]
    fn stays_inside_its_folder_and_its_address() {
        let (top, port) = site("inside");
        let host = format!("Host: 127.0.0.1:{port}\r\n");
        for path in [
            "/../secret.txt",
            "/%2e%2e/secret.txt",
            "/a%20b/../../secret.txt",
            "/link.txt",
            "//etc/hosts",
            "/%00",
            "/%zz",
            "/a%20b",
            "/missing",
        ] {
            assert!(ask(port, &format!("GET {path}"), &host).starts_with("HTTP/1.1 404"), "{path}");
        }
        assert!(ask(port, "GET /", &format!("Host: evil.example:{port}\r\n")).starts_with("HTTP/1.1 403"));
        assert!(ask(port, "GET /", "").starts_with("HTTP/1.1 403"));
        assert!(ask(port, "POST /", &host).starts_with("HTTP/1.1 405"));
        fs::remove_dir_all(top).unwrap();
    }
}
