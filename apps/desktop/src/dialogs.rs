//! The Mac's own file and question windows. All of these must run on the main thread, and wait there for the answer.
use objc2::MainThreadMarker;
use objc2_app_kit::{
    NSAlert, NSAlertFirstButtonReturn, NSAlertSecondButtonReturn, NSModalResponseOK, NSOpenPanel, NSSavePanel,
};
use objc2_foundation::{NSArray, NSString};
use std::path::PathBuf;

fn main_thread() -> MainThreadMarker {
    MainThreadMarker::new().expect("dialogs run on the main thread")
}

fn chosen(panel: &NSSavePanel) -> Option<PathBuf> {
    if panel.runModal() != NSModalResponseOK {
        return None;
    }
    Some(PathBuf::from(panel.URL()?.path()?.to_string()))
}

pub fn open(extension: &str) -> Option<PathBuf> {
    let panel = NSOpenPanel::openPanel(main_thread());
    #[allow(deprecated)] // Its successor needs one more library.
    panel.setAllowedFileTypes(Some(&NSArray::from_retained_slice(&[NSString::from_str(extension)])));
    chosen(&panel)
}

/// Asks where to save. The Mac itself asks before replacing a file.
pub fn save(name: &str) -> Option<PathBuf> {
    let panel = NSSavePanel::savePanel(main_thread());
    panel.setNameFieldStringValue(&NSString::from_str(name));
    panel.setCanCreateDirectories(true);
    if let Some((_, extension)) = name.rsplit_once('.') {
        #[allow(deprecated)]
        panel.setAllowedFileTypes(Some(&NSArray::from_retained_slice(&[NSString::from_str(extension)])));
    }
    chosen(&panel)
}

/// Which button was pressed, counted from 0. The first is the default.
pub fn ask(title: &str, text: &str, buttons: &[&str]) -> usize {
    let alert = NSAlert::new(main_thread());
    alert.setMessageText(&NSString::from_str(title));
    alert.setInformativeText(&NSString::from_str(text));
    for button in buttons {
        alert.addButtonWithTitle(&NSString::from_str(button));
    }
    match alert.runModal() {
        r if r == NSAlertFirstButtonReturn => 0,
        r if r == NSAlertSecondButtonReturn => 1,
        _ => 2,
    }
}
