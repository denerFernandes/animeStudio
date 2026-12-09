//! Project archives (`.animestudio`): a zip of the project folder without `renders/` and
//! `.animestudio/` (exported videos, thumbnails and caches). Import refuses entries that would
//! land outside the target folder (zip slip), absolute names and symbolic links, checking every
//! entry before writing anything.

use crate::fs::{native, slash, write_atomic};
use std::fs;
use std::io::{Read, Write};
use std::path::{Path, PathBuf};
use zip::write::SimpleFileOptions;
use zip::{CompressionMethod, ZipArchive, ZipWriter};

/// The project's manifest: the file that marks a project folder.
pub const MANIFEST: &str = "project.animestudio.json";

/// Folders at the project's root that archives leave out.
pub const EXCLUDED: [&str; 2] = ["renders", ".animestudio"];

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

/// Unpacks `archive` into `into` (created; it must be empty if it exists) and returns the project
/// folder: `into` itself, or its only subfolder holding a manifest.
pub fn import(archive: &Path, into: &Path) -> Result<PathBuf, String> {
    let file = fs::File::open(archive).map_err(|e| format!("{}: {e}", slash(archive)))?;
    let mut zip = ZipArchive::new(file).map_err(|e| format!("Not a project archive ({e})"))?;

    // Check every entry first: nothing is written for an unsafe archive.
    let mut plan: Vec<(usize, PathBuf, bool)> = Vec::with_capacity(zip.len());
    for i in 0..zip.len() {
        let entry = zip.by_index(i).map_err(|e| e.to_string())?;
        if entry.is_symlink() {
            return Err(format!("The archive contains a symbolic link ({}); it was not imported.", entry.name()));
        }
        let rel = entry.enclosed_name().ok_or_else(|| format!("The archive contains an unsafe path ({}); it was not imported.", entry.name()))?;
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
            let mut bytes = Vec::with_capacity(entry.size() as usize);
            entry.read_to_end(&mut bytes).map_err(|e| format!("{}: {e}", entry.name()))?;
            write_atomic(&target, &bytes)?;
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
        for name in ["../evil.txt", "a/../../evil.txt", "/abs/evil.txt"] {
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
