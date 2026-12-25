//! Project archives (`.animestudio`): a zip of the project folder without `renders/` and
//! `.animestudio/` (exported videos, thumbnails and caches). Import refuses entries that would
//! land outside the target folder (zip slip), absolute names, symbolic links, archives whose two
//! lists of files disagree (each file is named in front of its data and again at the end) and ones
//! that unpack to more than `MAX_UNPACKED`, checking every entry before writing anything.

use crate::fs::{native, slash, write_atomic, write_atomic_from};
use std::fs;
use std::io::Write;
use std::path::{Path, PathBuf};
use zip::write::SimpleFileOptions;
use zip::{CompressionMethod, ZipArchive, ZipWriter};

/// The project's manifest: the file that marks a project folder.
pub const MANIFEST: &str = "project.animestudio.json";

/// Folders at the project's root that archives leave out.
pub const EXCLUDED: [&str; 2] = ["renders", ".animestudio"];

/// The most an archive may unpack to, in bytes: a small file can declare, or hold, far more than a disk.
pub const MAX_UNPACKED: u64 = 8 << 30;

fn collect(root: &Path, dir: &Path, out: &mut Vec<PathBuf>) -> Result<(), String> {
    let mut entries: Vec<_> = fs::read_dir(dir).map_err(|e| format!("{}: {e}", slash(dir)))?.collect::<Result<_, _>>().map_err(|e| e.to_string())?;
    entries.sort_by_key(|e| e.file_name());
    for entry in entries {
        let path = entry.path();
        let meta = fs::symlink_metadata(&path).map_err(|e| e.to_string())?;
        if meta.file_type().is_symlink() {
            continue;
        }
        let name = entry.file_name().to_string_lossy().into_owned();
        if dir == root && EXCLUDED.contains(&name.as_str()) {
            continue;
        }
        // Temporary files of an interrupted atomic write.
        if name.starts_with('.') && name.ends_with(".tmp") {
            continue;
        }
        if meta.is_dir() {
            collect(root, &path, out)?;
        } else {
            out.push(path);
        }
    }
    Ok(())
}

/// Zips `project_dir` into `archive` (written atomically).
pub fn export(project_dir: &Path, archive: &Path) -> Result<(), String> {
    if !project_dir.join(MANIFEST).is_file() {
        return Err(format!("Not a project folder (no {MANIFEST}): {}", slash(project_dir)));
    }
    let mut files = Vec::new();
    collect(project_dir, project_dir, &mut files)?;
    let mut zip = ZipWriter::new(std::io::Cursor::new(Vec::new()));
    let options = SimpleFileOptions::default().compression_method(CompressionMethod::Deflated).unix_permissions(0o644);
    for file in files {
        let rel = file.strip_prefix(project_dir).map_err(|e| e.to_string())?;
        let name = slash(rel);
        zip.start_file(name, options).map_err(|e| e.to_string())?;
        let bytes = fs::read(&file).map_err(|e| format!("{}: {e}", slash(&file)))?;
        zip.write_all(&bytes).map_err(|e| e.to_string())?;
    }
    let cursor = zip.finish().map_err(|e| e.to_string())?;
    write_atomic(archive, &cursor.into_inner())
}

/// An entry's name for a message (its raw bytes when it cannot be decoded).
fn shown<R: std::io::Read + ?Sized>(entry: &zip::read::ZipFile<'_, R>) -> String {
    entry.name().map(|n| n.into_owned()).unwrap_or_else(|_| String::from_utf8_lossy(entry.name_raw()).into_owned())
}

/// Whether an entry's name starts at a root: `/x`, `\\x`, `//server/x`, `C:x`.
fn absolute(name: &str) -> bool {
    name.starts_with(['/', '\\']) || matches!(name.as_bytes(), [d, b':', ..] if d.is_ascii_alphabetic())
}

/// Unpacks `archive` into `into` (created; it must be empty if it exists) and returns the project
/// folder: `into` itself, or its only subfolder holding a manifest.
pub fn import(archive: &Path, into: &Path) -> Result<PathBuf, String> {
    import_within(archive, into, MAX_UNPACKED)
}

fn import_within(archive: &Path, into: &Path, most: u64) -> Result<PathBuf, String> {
    let file = fs::File::open(archive).map_err(|e| format!("{}: {e}", slash(archive)))?;
    let mut zip = ZipArchive::new(file).map_err(|e| format!("Not a project archive ({e})"))?;
    zip.validate_header_consistency().map_err(|e| format!("The archive is damaged or was tampered with ({e}); it was not imported."))?;

    // Check every entry first: nothing is written for an unsafe archive.
    let mut plan: Vec<(usize, PathBuf, bool)> = Vec::with_capacity(zip.len());
    let mut total = 0u64;
    for i in 0..zip.len() {
        let entry = zip.by_index(i).map_err(|e| e.to_string())?;
        if entry.is_symlink() {
            return Err(format!("The archive contains a symbolic link ({}); it was not imported.", shown(&entry)));
        }
        // (`enclosed_name` keeps what is under the folder, but takes an absolute name for one inside it.)
        let rel = entry.enclosed_name().filter(|_| entry.name().is_ok_and(|n| !absolute(&n))).ok_or_else(|| format!("The archive contains an unsafe path ({}); it was not imported.", shown(&entry)))?;
        // (What an entry declares is all that is read of it: more is an error.)
        total = total.saturating_add(entry.size());
        if total > most {
            return Err(format!("The archive unpacks to more than {} MB; it was not imported.", most >> 20));
        }
        plan.push((i, rel, entry.is_dir()));
    }

    if into.exists() && fs::read_dir(into).map_err(|e| e.to_string())?.next().is_some() {
        return Err(format!("The folder is not empty: {}", slash(into)));
    }
    let created = !into.exists();
    let result = (|| -> Result<(), String> {
        fs::create_dir_all(into).map_err(|e| format!("{}: {e}", slash(into)))?;
        for (i, rel, is_dir) in &plan {
            let target = into.join(rel);
            if *is_dir {
                fs::create_dir_all(&target).map_err(|e| e.to_string())?;
                continue;
            }
            let mut entry = zip.by_index(*i).map_err(|e| e.to_string())?;
            write_atomic_from(&target, &mut entry)?;
        }
        Ok(())
    })();
    if let Err(e) = result {
        if created {
            let _ = fs::remove_dir_all(into);
        }
        return Err(e);
    }

    if into.join(MANIFEST).is_file() {
        return Ok(into.to_path_buf());
    }
    let subdirs: Vec<PathBuf> = fs::read_dir(into).map_err(|e| e.to_string())?.filter_map(|e| e.ok()).map(|e| e.path()).filter(|p| p.join(MANIFEST).is_file()).collect();
    match subdirs.as_slice() {
        [one] => Ok(one.clone()),
        _ => Err(format!("The archive holds no project ({MANIFEST} not found).")),
    }
}

#[tauri::command]
pub async fn archive_export(project_dir: String, archive_path: String) -> Result<(), String> {
    export(&native(&project_dir)?, &native(&archive_path)?)
}

#[tauri::command]
pub async fn archive_import(archive_path: String, into_dir: String) -> Result<String, String> {
    import(&native(&archive_path)?, &native(&into_dir)?).map(|p| slash(&p))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn write(path: &Path, text: &str) {
        fs::create_dir_all(path.parent().unwrap()).unwrap();
        fs::write(path, text).unwrap();
    }

    fn zip_with(entries: impl FnOnce(&mut ZipWriter<fs::File>)) -> (tempfile::TempDir, PathBuf) {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("bad.animestudio");
        let mut zip = ZipWriter::new(fs::File::create(&path).unwrap());
        entries(&mut zip);
        zip.finish().unwrap();
        (dir, path)
    }

    #[test]
    fn round_trip_leaves_out_renders_and_caches() {
        let dir = tempfile::tempdir().unwrap();
        let project = dir.path().join("My Show");
        write(&project.join(MANIFEST), r#"{"format":"animestudio-project"}"#);
        write(&project.join("characters/pip.toon.json"), "{}");
        write(&project.join("scenes/s01.scene.json"), "{\"a\":1}");
        write(&project.join("audio/é è.wav"), "RIFF");
        write(&project.join("renders/ep01.mp4"), "video");
        write(&project.join(".animestudio/thumbs/pip.png"), "png");
        let archive = dir.path().join("out/My Show.animestudio");
        export(&project, &archive).unwrap();

        let into = dir.path().join("imported");
        let opened = import(&archive, &into).unwrap();
        assert_eq!(opened, into);
        assert_eq!(fs::read_to_string(into.join("scenes/s01.scene.json")).unwrap(), "{\"a\":1}");
        assert_eq!(fs::read_to_string(into.join("audio/é è.wav")).unwrap(), "RIFF");
        assert!(into.join("characters/pip.toon.json").is_file());
        assert!(!into.join("renders").exists());
        assert!(!into.join(".animestudio").exists());
    }

    #[test]
    fn export_needs_a_project() {
        let dir = tempfile::tempdir().unwrap();
        assert!(export(dir.path(), &dir.path().join("x.animestudio")).is_err());
    }

    #[test]
    fn import_finds_a_project_in_a_single_subfolder() {
        let (dir, path) = zip_with(|z| {
            let o = SimpleFileOptions::default();
            z.start_file("Show/project.animestudio.json", o).unwrap();
            z.write_all(b"{}").unwrap();
        });
        let into = dir.path().join("x");
        assert_eq!(import(&path, &into).unwrap(), into.join("Show"));
    }

    #[test]
    fn import_refuses_zip_slip() {
        for name in ["../evil.txt", "a/../../evil.txt", "..\\evil.txt", "/abs/evil.txt", "\\abs\\evil.txt", "//srv/share/evil.txt", "C:\\evil.txt", "C:evil.txt"] {
            let (dir, path) = zip_with(|z| {
                let o = SimpleFileOptions::default();
                z.start_file(MANIFEST, o).unwrap();
                z.write_all(b"{}").unwrap();
                z.start_file(name, o).unwrap();
                z.write_all(b"pwned").unwrap();
            });
            let into = dir.path().join("inside");
            let err = import(&path, &into).unwrap_err();
            assert!(err.contains("unsafe path"), "{name}: {err}");
            assert!(!dir.path().join("evil.txt").exists());
            assert!(!into.exists(), "nothing is written for an unsafe archive");
        }
    }

    #[test]
    fn import_refuses_symlinks() {
        let (dir, path) = zip_with(|z| {
            let o = SimpleFileOptions::default();
            z.start_file(MANIFEST, o).unwrap();
            z.write_all(b"{}").unwrap();
            z.add_symlink("link", "/etc/passwd", o).unwrap();
        });
        let err = import(&path, &dir.path().join("inside")).unwrap_err();
        assert!(err.contains("symbolic link"), "{err}");
    }

    /// A project archive with one more file, `scenes/a.json`, and its bytes.
    fn with_scene(text: &[u8], method: CompressionMethod) -> (tempfile::TempDir, PathBuf, Vec<u8>) {
        let (dir, path) = zip_with(|z| {
            let o = SimpleFileOptions::default().compression_method(method);
            z.start_file(MANIFEST, o).unwrap();
            z.write_all(b"{}").unwrap();
            z.start_file("scenes/a.json", o).unwrap();
            z.write_all(text).unwrap();
        });
        let bytes = fs::read(&path).unwrap();
        (dir, path, bytes)
    }

    /// Every place `what` is in `bytes`.
    fn places(bytes: &[u8], what: &[u8]) -> Vec<usize> {
        (0..=bytes.len() - what.len()).filter(|&i| &bytes[i..i + what.len()] == what).collect()
    }

    #[test]
    fn import_refuses_two_names_for_one_file() {
        // The name in front of the data is not the one in the list at the end (GHSA-m665-v7pm-7grj, zip <= 9.0.4).
        let (dir, path, mut bytes) = with_scene(b"{}", CompressionMethod::Stored);
        let at = places(&bytes, b"scenes/a.json");
        assert_eq!(at.len(), 2);
        bytes[at[0]..at[0] + 13].copy_from_slice(b"../../ev.json");
        fs::write(&path, &bytes).unwrap();
        let into = dir.path().join("inside");
        let err = import(&path, &into).unwrap_err();
        assert!(err.contains("tampered"), "{err}");
        assert!(!into.exists());
    }

    #[test]
    fn import_refuses_a_file_that_lies_about_its_size() {
        // Declared sizes near 4 GB in both headers: no memory is set aside for them.
        let (dir, path, mut bytes) = with_scene(&[b'a'; 1000], CompressionMethod::Deflated);
        let (local, central) = (places(&bytes, b"PK\x03\x04")[1], places(&bytes, b"PK\x01\x02")[1]);
        bytes[local + 22..local + 26].copy_from_slice(&0xFFFF_FFF0u32.to_le_bytes());
        bytes[central + 24..central + 28].copy_from_slice(&0xFFFF_FFF0u32.to_le_bytes());
        fs::write(&path, &bytes).unwrap();
        let into = dir.path().join("inside");
        let err = import_within(&path, &into, 1 << 30).unwrap_err();
        assert!(err.contains("more than 1024 MB"), "{err}");
        assert!(!into.exists());

        // Declared smaller than it is: what is past it is never written.
        let (dir, path, mut bytes) = with_scene(&[b'a'; 1000], CompressionMethod::Deflated);
        let (local, central) = (places(&bytes, b"PK\x03\x04")[1], places(&bytes, b"PK\x01\x02")[1]);
        bytes[local + 22..local + 26].copy_from_slice(&10u32.to_le_bytes());
        bytes[central + 24..central + 28].copy_from_slice(&10u32.to_le_bytes());
        fs::write(&path, &bytes).unwrap();
        let into = dir.path().join("inside");
        assert!(import(&path, &into).is_err());
        assert!(!into.exists());
    }

    #[test]
    fn import_refuses_what_unpacks_to_too_much() {
        let (dir, path, bytes) = with_scene(&vec![b'a'; 5 << 20], CompressionMethod::Deflated);
        assert!(bytes.len() < 100_000);
        let into = dir.path().join("inside");
        assert!(import_within(&path, &into, 4 << 20).unwrap_err().contains("more than 4 MB"));
        assert!(!into.exists());
        assert_eq!(import_within(&path, &into, 6 << 20).unwrap(), into);
        assert_eq!(fs::metadata(into.join("scenes/a.json")).unwrap().len(), 5 << 20);
    }

    #[test]
    fn import_refuses_a_non_empty_folder() {
        let (dir, path) = zip_with(|z| {
            z.start_file(MANIFEST, SimpleFileOptions::default()).unwrap();
            z.write_all(b"{}").unwrap();
        });
        let into = dir.path().join("full");
        write(&into.join("keep.txt"), "mine");
        assert!(import(&path, &into).unwrap_err().contains("not empty"));
        assert_eq!(fs::read_to_string(into.join("keep.txt")).unwrap(), "mine");
    }
}
