//! File commands of the `Host` (`fs_*`). Paths cross the boundary as absolute, "/"-separated
//! strings on every OS (`C:/Users/…` on Windows); [`native`] turns one into a `PathBuf` and
//! [`slash`] turns a `Path` back. Errors are messages fit to show to the user.

use serde::Serialize;
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};
use std::time::UNIX_EPOCH;
use tauri::ipc::{InvokeBody, Request, Response};

/// An absolute "/"-separated path from the webview as a native path. Relative paths are refused:
/// the webview always names files by their full path.
pub fn native(path: &str) -> Result<PathBuf, String> {
    if path.is_empty() {
        return Err("Empty path".into());
    }
    let p = if cfg!(windows) { PathBuf::from(path.replace('/', "\\")) } else { PathBuf::from(path) };
    if !p.is_absolute() {
        return Err(format!("Not an absolute path: {path}"));
    }
    Ok(p)
}

/// A native path as the webview writes it: "/"-separated.
pub fn slash(path: &Path) -> String {
    let s = path.to_string_lossy();
    if cfg!(windows) {
        s.replace('\\', "/")
    } else {
        s.into_owned()
    }
}

/// Decodes a percent-encoded header value (`encodeURIComponent` in the webview): paths travel in
/// headers when the body carries raw bytes.
pub fn percent_decode(s: &str) -> Result<String, String> {
    let bytes = s.as_bytes();
    let mut out = Vec::with_capacity(bytes.len());
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'%' {
            let hex = s.get(i + 1..i + 3).ok_or("Bad percent-encoding")?;
            out.push(u8::from_str_radix(hex, 16).map_err(|_| "Bad percent-encoding")?);
            i += 3;
        } else {
            out.push(bytes[i]);
            i += 1;
        }
    }
    String::from_utf8(out).map_err(|_| "Percent-encoded value is not UTF-8".into())
}

/// A header of a raw-body request, percent-decoded.
pub fn header(request: &Request<'_>, name: &str) -> Result<String, String> {
    let value = request.headers().get(name).ok_or_else(|| format!("Missing header {name}"))?;
    percent_decode(value.to_str().map_err(|e| e.to_string())?)
}

/// The raw bytes of a request body (`invoke(cmd, Uint8Array, { headers })`).
pub fn body(request: &Request<'_>) -> Result<Vec<u8>, String> {
    match request.body() {
        InvokeBody::Raw(bytes) => Ok(bytes.clone()),
        InvokeBody::Json(_) => Err("Expected raw bytes in the request body".into()),
    }
}

fn describe(path: &Path, e: std::io::Error) -> String {
    match e.kind() {
        std::io::ErrorKind::NotFound => format!("Not found: {}", slash(path)),
        std::io::ErrorKind::PermissionDenied => format!("Permission denied: {}", slash(path)),
        _ => format!("{}: {e}", slash(path)),
    }
}

static TEMP_COUNTER: AtomicU64 = AtomicU64::new(0);

/// Writes a file atomically: a temporary file next to it, flushed, then renamed over it. Creates
/// the parent folders.
pub fn write_atomic(path: &Path, mut bytes: &[u8]) -> Result<(), String> {
    write_atomic_from(path, &mut bytes)
}

/// `write_atomic` of all a reader gives, a block at a time (nothing is left if it fails).
pub fn write_atomic_from(path: &Path, from: &mut impl std::io::Read) -> Result<(), String> {
    let dir = path.parent().ok_or_else(|| format!("No parent folder: {}", slash(path)))?;
    fs::create_dir_all(dir).map_err(|e| describe(dir, e))?;
    let name = path.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default();
    let temp = dir.join(format!(".{name}.{}.{}.tmp", std::process::id(), TEMP_COUNTER.fetch_add(1, Ordering::Relaxed)));
    let result = (|| {
        let mut f = fs::File::create(&temp)?;
        std::io::copy(from, &mut f)?;
        f.sync_all()?;
        drop(f);
        fs::rename(&temp, path)
    })();
    if let Err(e) = result {
        let _ = fs::remove_file(&temp);
        return Err(describe(path, e));
    }
    Ok(())
}

/// Copies a file or a folder (recursively; symbolic links are skipped).
pub fn copy_recursive(from: &Path, to: &Path) -> Result<(), String> {
    let meta = fs::symlink_metadata(from).map_err(|e| describe(from, e))?;
    if meta.file_type().is_symlink() {
        return Ok(());
    }
    if meta.is_dir() {
        fs::create_dir_all(to).map_err(|e| describe(to, e))?;
        for entry in fs::read_dir(from).map_err(|e| describe(from, e))? {
            let entry = entry.map_err(|e| describe(from, e))?;
            copy_recursive(&entry.path(), &to.join(entry.file_name()))?;
        }
        Ok(())
    } else {
        if let Some(dir) = to.parent() {
            fs::create_dir_all(dir).map_err(|e| describe(dir, e))?;
        }
        fs::copy(from, to).map(|_| ()).map_err(|e| describe(to, e))
    }
}

/// One entry of [`fs_list`].
#[derive(Serialize)]
pub struct Entry {
    name: String,
    dir: bool,
    size: u64,
    /// Milliseconds since the Unix epoch.
    modified: u64,
}

#[tauri::command]
pub async fn fs_read_text(path: String) -> Result<String, String> {
    let p = native(&path)?;
    fs::read_to_string(&p).map_err(|e| describe(&p, e))
}

#[tauri::command]
pub async fn fs_write_text(path: String, text: String) -> Result<(), String> {
    write_atomic(&native(&path)?, text.as_bytes())
}

#[tauri::command]
pub async fn fs_read_bytes(path: String) -> Result<Response, String> {
    let p = native(&path)?;
    fs::read(&p).map(Response::new).map_err(|e| describe(&p, e))
}

/// Raw body: the bytes; header `x-path`: the percent-encoded path.
#[tauri::command]
pub async fn fs_write_bytes(request: Request<'_>) -> Result<(), String> {
    let path = native(&header(&request, "x-path")?)?;
    write_atomic(&path, &body(&request)?)
}

#[tauri::command]
pub async fn fs_list(dir: String) -> Result<Vec<Entry>, String> {
    let p = native(&dir)?;
    let mut out = Vec::new();
    for entry in fs::read_dir(&p).map_err(|e| describe(&p, e))? {
        let entry = entry.map_err(|e| describe(&p, e))?;
        let Ok(meta) = entry.metadata() else { continue };
        let modified = meta.modified().ok().and_then(|t| t.duration_since(UNIX_EPOCH).ok()).map(|d| d.as_millis() as u64).unwrap_or(0);
        out.push(Entry { name: entry.file_name().to_string_lossy().into_owned(), dir: meta.is_dir(), size: if meta.is_dir() { 0 } else { meta.len() }, modified });
    }
    out.sort_by(|a, b| a.name.cmp(&b.name));
    Ok(out)
}

#[tauri::command]
pub async fn fs_exists(path: String) -> Result<bool, String> {
    Ok(native(&path)?.exists())
}

#[tauri::command]
pub async fn fs_mkdir(path: String) -> Result<(), String> {
    let p = native(&path)?;
    fs::create_dir_all(&p).map_err(|e| describe(&p, e))
}

/// Removes a file or a folder with everything in it. Removing what does not exist is not an error.
#[tauri::command]
pub async fn fs_remove(path: String) -> Result<(), String> {
    let p = native(&path)?;
    match fs::symlink_metadata(&p) {
        Err(_) => Ok(()),
        Ok(m) if m.is_dir() => fs::remove_dir_all(&p).map_err(|e| describe(&p, e)),
        Ok(_) => fs::remove_file(&p).map_err(|e| describe(&p, e)),
    }
}

#[tauri::command]
pub async fn fs_rename(from: String, to: String) -> Result<(), String> {
    let (a, b) = (native(&from)?, native(&to)?);
    if let Some(dir) = b.parent() {
        fs::create_dir_all(dir).map_err(|e| describe(dir, e))?;
    }
    fs::rename(&a, &b).map_err(|e| describe(&a, e))
}

#[tauri::command]
pub async fn fs_copy(from: String, to: String) -> Result<(), String> {
    copy_recursive(&native(&from)?, &native(&to)?)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn percent_decoding() {
        assert_eq!(percent_decode("%2FUsers%2Fme%2FMy%20Show%2F%C3%A9.json").unwrap(), "/Users/me/My Show/é.json");
        assert_eq!(percent_decode("plain").unwrap(), "plain");
        assert!(percent_decode("%zz").is_err());
        assert!(percent_decode("%2").is_err());
    }

    #[test]
    fn paths_must_be_absolute() {
        assert!(native("").is_err());
        assert!(native("relative/file.json").is_err());
        let root = std::env::temp_dir();
        let s = slash(&root);
        assert!(!s.contains('\\'));
        assert_eq!(native(&s).unwrap(), root);
    }

    #[test]
    fn atomic_write_and_copy() {
        let dir = tempfile::tempdir().unwrap();
        let file = dir.path().join("a/b/c.txt");
        write_atomic(&file, b"one").unwrap();
        write_atomic(&file, b"two").unwrap();
        assert_eq!(fs::read_to_string(&file).unwrap(), "two");
        // No temporary file left behind.
        assert_eq!(fs::read_dir(dir.path().join("a/b")).unwrap().count(), 1);
        copy_recursive(&dir.path().join("a"), &dir.path().join("copy")).unwrap();
        assert_eq!(fs::read_to_string(dir.path().join("copy/b/c.txt")).unwrap(), "two");
    }
}
