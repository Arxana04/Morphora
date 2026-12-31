//! Reads and writes character files, and keeps a copy of unsaved work.
use std::{
    fs::{self, File},
    io::{self, Read, Write},
    path::{Path, PathBuf},
};

/// Far above any character. Stops a wrong file from filling the memory.
const MAX_BYTES: u64 = 32 * 1024 * 1024;

pub fn read(path: &Path) -> Result<String, String> {
    let fail = |why: &str| format!("{} could not be opened. {why}", name(path));
    let file = File::open(path).map_err(|e| fail(&e.to_string()))?;
    let mut text = String::new();
    match file.take(MAX_BYTES + 1).read_to_string(&mut text) {
        Err(e) if e.kind() == io::ErrorKind::InvalidData => Err(fail("It is not a character file.")),
        Err(e) => Err(fail(&e.to_string())),
        Ok(_) if text.len() as u64 > MAX_BYTES => Err(fail("It is too large for a character file.")),
        Ok(_) => Ok(text),
    }
}

/// Writes beside the file first and then swaps, so a full disk or a crash leaves the old file whole.
pub fn write(path: &Path, text: &str) -> Result<(), String> {
    let mut beside = path.as_os_str().to_owned();
    beside.push(format!(".{}.part", std::process::id()));
    let beside = PathBuf::from(beside);
    let saved = File::create(&beside)
        .and_then(|mut file| file.write_all(text.as_bytes()).and_then(|()| file.sync_all()))
        .and_then(|()| fs::rename(&beside, path));
    saved.map_err(|e| {
        let _ = fs::remove_file(&beside);
        format!("{} could not be saved. {e}", name(path))
    })
}

/// Moves a finished export to the place the user chose, also to another disk.
pub fn move_to(from: &Path, to: &Path) -> io::Result<()> {
    if fs::rename(from, to).is_ok() {
        return Ok(());
    }
    fs::copy(from, to)?;
    fs::remove_file(from)
}

pub fn name(path: &Path) -> String {
    path.file_name().map_or_else(|| path.display().to_string(), |n| n.to_string_lossy().into_owned())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn folder(name: &str) -> PathBuf {
        let folder = std::env::temp_dir().join(format!("morphora-files-{name}-{}", std::process::id()));
        fs::create_dir_all(&folder).unwrap();
        folder
    }

    #[test]
    fn saves_over_a_file_and_leaves_nothing_behind() {
        let folder = folder("save");
        let file = folder.join("Mira ä.json");
        write(&file, "one").unwrap();
        write(&file, "two").unwrap();
        assert_eq!(read(&file).unwrap(), "two");
        assert_eq!(fs::read_dir(&folder).unwrap().count(), 1);
        fs::remove_dir_all(folder).unwrap();
    }

    #[test]
    fn a_failed_save_keeps_the_old_content() {
        let folder = folder("fail");
        // A folder in place of the file: writing beside it works, swapping does not.
        let taken = folder.join("taken.json");
        fs::create_dir_all(taken.join("inside")).unwrap();
        assert!(write(&taken, "new").unwrap_err().starts_with("taken.json could not be saved."));
        assert_eq!(fs::read_dir(&folder).unwrap().count(), 1);
        assert!(write(&folder.join("missing/x.json"), "new").is_err());
        fs::remove_dir_all(folder).unwrap();
    }

    #[test]
    fn refuses_what_is_not_text_or_too_large() {
        let folder = folder("refuse");
        let file = folder.join("x.json");
        fs::write(&file, [0xff, 0xfe, 0x00]).unwrap();
        assert!(read(&file).unwrap_err().contains("not a character file"));
        File::create(&file).unwrap().set_len(MAX_BYTES + 1).unwrap();
        assert!(read(&file).unwrap_err().contains("too large"));
        assert!(read(&folder.join("none.json")).is_err());
        fs::remove_dir_all(folder).unwrap();
    }

    #[test]
    fn moves_an_export_over_an_old_one() {
        let folder = folder("move");
        let (from, to) = (folder.join("a"), folder.join("b"));
        fs::write(&from, "new").unwrap();
        fs::write(&to, "old").unwrap();
        move_to(&from, &to).unwrap();
        assert_eq!(fs::read_to_string(&to).unwrap(), "new");
        assert!(!from.exists());
        fs::remove_dir_all(folder).unwrap();
    }
}
