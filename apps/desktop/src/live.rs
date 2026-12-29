//! 2D Live runs a fixed, bundled helper. Pages cannot select a command, path,
//! environment variable or flags. Only the local studio has this capability.
use std::{
    io::Write,
    path::{Path, PathBuf},
    process::{ChildStdin, Command, Stdio},
    sync::{Mutex, PoisonError},
};
use tauri::{AppHandle, Manager, State};

#[derive(Default)]
pub struct LiveJob(Mutex<Option<ChildStdin>>);

impl LiveJob {
    pub fn stop(&self) {
        if let Some(pipe) = self.0.lock().unwrap_or_else(PoisonError::into_inner).as_mut() {
            let _ = pipe.write_all(b"stop\n");
        }
    }
}

#[tauri::command]
pub fn stop_live(job: State<LiveJob>) {
    job.stop();
}

fn check(mode: &str, payload: &str) -> Result<(), String> {
    let max = match mode {
        "status" | "formats" => 0,
        "draw" => 17 * 1024 * 1024,
        "export" => 128 * 1024 * 1024,
        _ => return Err("Unknown Live request.".into()),
    };
    if payload.len() > max || payload.contains(['\n', '\r']) {
        return Err("The drawing request is too large or contains invalid data.".into());
    }
    Ok(())
}

fn node(home: &Path) -> Result<PathBuf, String> {
    [
        home.join(".local/share/morphora/runtime/bin/node"),
        home.join(".local/bin/node"),
        PathBuf::from("/opt/homebrew/bin/node"),
        PathBuf::from("/usr/local/bin/node"),
    ]
    .into_iter()
    .find(|path| path.is_file())
    .ok_or_else(|| "Install Node.js to use Antigravity or PuppetLoom on this Mac.".to_string())
}

fn request(app: &AppHandle, mode: &str, payload: &str) -> Result<Vec<u8>, String> {
    check(mode, payload)?;
    let resources = app.path().resource_dir().map_err(|e| e.to_string())?;
    let home = app.path().home_dir().map_err(|e| e.to_string())?;
    let helper = resources.join("packages/morphora-mcp/bin/live-desktop.mjs");
    let status = matches!(mode, "status" | "formats");
    let job = app.state::<LiveJob>();
    let mut guard = job.0.lock().unwrap_or_else(PoisonError::into_inner);
    if !status && guard.is_some() {
        return Err("Wait for the current 2D Live job to finish.".into());
    }
    let mut child = Command::new(node(&home)?)
        .arg(helper)
        .arg(mode)
        .current_dir(&resources)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .spawn()
        .map_err(|e| e.to_string())?;
    let mut pipe = child.stdin.take().ok_or("Cannot open 2D Live.")?;
    if let Err(e) = writeln!(pipe, "{payload}") {
        let _ = child.kill();
        let _ = child.wait();
        return Err(e.to_string());
    }
    if !status {
        *guard = Some(pipe);
    }
    drop(guard);
    let result = child.wait_with_output();
    if !status {
        job.0.lock().unwrap_or_else(PoisonError::into_inner).take();
    }
    let output = result.map_err(|e| e.to_string())?;
    if !output.status.success() || output.stdout.is_empty() {
        return Err("The 2D Live helper stopped. Check your local installation.".into());
    }
    Ok(output.stdout)
}

#[tauri::command]
pub async fn live_request(app: AppHandle, mode: String, payload: String) -> Result<tauri::ipc::Response, String> {
    tauri::async_runtime::spawn_blocking(move || request(&app, &mode, &payload).map(tauri::ipc::Response::new))
        .await
        .map_err(|e| e.to_string())?
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn live_interface_accepts_only_known_single_line_requests() {
        assert!(check("draw", r#"{"prompt":"sky courier"}"#).is_ok());
        assert!(check("status", "").is_ok());
        assert!(check("draw", "abc\nstop").is_err());
        assert!(check("draw", "abc\rstop").is_err());
        assert!(check("status", "/tmp").is_err());
        assert!(check("--eval", "x").is_err());
    }
}
