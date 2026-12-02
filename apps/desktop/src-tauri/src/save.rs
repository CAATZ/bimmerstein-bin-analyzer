#[cfg(windows)]
use std::{
    fs::{File, OpenOptions},
    os::windows::fs::OpenOptionsExt,
};

#[cfg(windows)]
struct ProtectedBins {
    _files: Vec<File>,
}

#[cfg(windows)]
impl tauri::Resource for ProtectedBins {}

#[cfg(windows)]
fn protect(path: impl AsRef<std::path::Path>) -> std::io::Result<File> {
    const FILE_SHARE_READ: u32 = 1;
    // Read-only sharing protects the file itself, including every alias.
    OpenOptions::new()
        .read(true)
        .share_mode(FILE_SHARE_READ)
        .open(path)
}

#[tauri::command]
pub fn protect_bins(
    window: tauri::WebviewWindow,
    paths: Vec<std::path::PathBuf>,
) -> Result<Option<tauri::ResourceId>, String> {
    #[cfg(windows)]
    {
        use tauri::Manager;
        let files = paths
            .iter()
            .map(protect)
            .collect::<std::io::Result<Vec<_>>>()
            .map_err(|e| e.to_string())?;
        Ok(Some(
            window
                .resources_table()
                .add(ProtectedBins { _files: files }),
        ))
    }
    #[cfg(not(windows))]
    {
        let _ = (window, paths);
        Ok(None)
    }
}

#[cfg(all(test, windows))]
mod tests {
    use super::*;
    use std::fs;

    #[test]
    fn protection_blocks_writes_through_a_hard_link_until_released() {
        let dir = std::env::temp_dir().join(format!("bin-analyzer-save-{}", std::process::id()));
        fs::create_dir(&dir).unwrap();
        let source = dir.join("source.bin");
        let alias = dir.join("alias.json");
        fs::write(&source, b"original").unwrap();
        fs::hard_link(&source, &alias).unwrap();
        let guard = protect(&source).unwrap();
        assert_eq!(
            fs::write(&alias, b"replacement")
                .unwrap_err()
                .raw_os_error(),
            Some(32)
        );
        assert_eq!(fs::read(&source).unwrap(), b"original");
        drop(guard);
        fs::write(&alias, b"replacement").unwrap();
        fs::remove_file(alias).unwrap();
        fs::remove_file(source).unwrap();
        fs::remove_dir(dir).unwrap();
    }
}
