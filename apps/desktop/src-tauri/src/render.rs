//! Video export: ffmpeg detection and render jobs. A job is one ffmpeg child process reading PNG
//! frames on its stdin; the webview streams the frames in order with [`render_frame`], then
//! [`render_finish`] closes stdin and waits, or [`render_cancel`] kills it and removes the partial
//! file. ffmpeg's stderr is drained on a thread (a full pipe would stall it) and its tail is the
//! error message when it fails.
//!
//! ffmpeg's command line is built by the webview (`src/workspaces/export/ffmpeg.ts`, one pure
//! function) and only **checked** here ([`validate_args`]): every option must be one the exporter
//! uses, the frames come from stdin, other inputs must be files the job declares, filter graphs
//! cannot read or write files, and the one output is the job's `output`, the last argument. The
//! program run is always the ffmpeg [`detect`] finds (or the one set in Settings, once it answers
//! `-version` as ffmpeg), never anything else.

use crate::fs::{body, header, native, slash};
use serde::{Deserialize, Serialize};
use std::collections::{HashMap, HashSet};
use std::io::{Read, Write};
use std::path::{Component, Path, PathBuf};
use std::process::{Child, ChildStdin, Command, Stdio};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, Mutex};
use tauri::ipc::Request;
use tauri::State;

/// What [`ffmpeg_detect`] found.
#[derive(Serialize, Debug, PartialEq)]
pub struct FfmpegInfo {
    found: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    path: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    version: Option<String>,
}

/// A render job, as the webview's `Host.renderStart` sends it.
#[derive(Deserialize, Debug, Clone)]
#[serde(rename_all = "camelCase")]
pub struct RenderJob {
    /// The video file to write (absolute, "/"-separated): the last argument of `args`.
    pub output: String,
    /// Output size in pixels (the frames arrive at this size).
    pub width: u32,
    pub height: u32,
    pub fps: f64,
    /// ffmpeg's arguments (without the program), built by the webview and checked by [`validate_args`].
    pub args: Option<Vec<String>>,
    /// Files ffmpeg may read besides the frames on stdin (the audio mix), absolute.
    pub inputs: Option<Vec<String>>,
    /// ffmpeg to use (Settings; default: the one [`detect`] finds).
    pub ffmpeg: Option<String>,
}

/// A running job. The child and its stdin have their own locks, so a cancel can kill ffmpeg while
/// a frame is being written (the write then fails at once).
type Pipe = Arc<Mutex<Option<ChildStdin>>>;

struct Running {
    child: Arc<Mutex<Child>>,
    stdin: Pipe,
    output: PathBuf,
    log: Arc<Mutex<String>>,
}

/// The running jobs by id.
#[derive(Default)]
pub struct RenderJobs {
    jobs: Mutex<HashMap<String, Running>>,
    next: AtomicU64,
    /// Files written by finished jobs: the only ones [`render_open`] opens.
    finished: Mutex<HashSet<PathBuf>>,
}

const LOG_TAIL: usize = 4000;

fn version_of(path: &Path) -> Option<String> {
    let out = Command::new(path).arg("-version").stdin(Stdio::null()).stderr(Stdio::null()).output().ok()?;
    if !out.status.success() {
        return None;
    }
    let text = String::from_utf8_lossy(&out.stdout);
    let first = text.lines().next()?;
    first.strip_prefix("ffmpeg version ").map(|rest| rest.split_whitespace().next().unwrap_or(rest).to_string())
}

/// Where ffmpeg may be: `PATH`, then the usual install folders (a macOS app started from the Dock
/// does not get the shell's `PATH`).
fn candidates() -> Vec<PathBuf> {
    let exe = if cfg!(windows) { "ffmpeg.exe" } else { "ffmpeg" };
    let mut out = Vec::new();
    if let Some(path) = std::env::var_os("PATH") {
        out.extend(std::env::split_paths(&path).map(|d| d.join(exe)));
    }
    for dir in ["/opt/homebrew/bin", "/usr/local/bin", "/usr/bin", "/snap/bin", "C:/ffmpeg/bin", "C:/Program Files/ffmpeg/bin"] {
        out.push(PathBuf::from(dir).join(exe));
    }
    out
}

/// Finds ffmpeg; with `path` set (Settings), only that one is tried. A candidate counts only when
/// it runs and answers `-version` as ffmpeg.
pub fn detect(path: Option<&str>) -> FfmpegInfo {
    let list = match path.filter(|p| !p.is_empty()) {
        Some(p) => vec![native(p).unwrap_or_else(|_| PathBuf::from(p))],
        None => candidates(),
    };
    for p in list {
        if p.is_file() {
            if let Some(version) = version_of(&p) {
                return FfmpegInfo { found: true, path: Some(slash(&p)), version: Some(version) };
            }
        }
    }
    FfmpegInfo { found: false, path: None, version: None }
}

// Argument checks -------------------------------------------------------------------------------

/// Options without a value.
const FLAGS: &[&str] = &["-y", "-hide_banner", "-nostats", "-an", "-shortest"];
/// Options taking one value (what `ffmpeg.ts` writes, plus a few harmless encoder settings).
const VALUED: &[&str] = &[
    "-loglevel", "-v", "-f", "-c:v", "-c:a", "-codec:v", "-codec:a", "-framerate", "-r", "-i", "-map", "-preset", "-tune", "-crf", "-qp", "-pix_fmt",
    "-movflags", "-b:v", "-b:a", "-row-mt", "-auto-alt-ref", "-lossless", "-profile:v", "-vendor", "-filter_complex", "-vf", "-loop", "-ar", "-ac", "-g",
    "-threads", "-deadline", "-cpu-used", "-tag:v",
];
const FORMATS: &[&str] = &["image2pipe", "rawvideo", "mp4", "webm", "mov", "gif", "matroska"];
const LOG_LEVELS: &[&str] = &["quiet", "panic", "fatal", "error", "warning", "info"];
/// Extensions a render may write.
const OUTPUT_EXTS: &[&str] = &["mp4", "m4v", "webm", "mov", "gif", "mkv"];
/// Extensions an extra input may have (the audio mix).
const INPUT_EXTS: &[&str] = &["wav", "mp3", "m4a", "aac", "ogg", "oga", "opus", "flac"];
/// Filters (and words) that read or write files, or talk to other processes: never in a graph.
const BANNED_FILTER_WORDS: &[&str] = &["movie", "sendcmd", "zmq", "file", "lv2", "ladspa", "frei0r", "subtitles", "ass=", "drawtext", "lut3d", "haldclut", "sofalizer", "metadata", "ocr", "cue"];

fn ext_of(p: &Path) -> String {
    p.extension().map(|e| e.to_string_lossy().to_ascii_lowercase()).unwrap_or_default()
}

/// An absolute path without `..` (what the user picked, not a way out of it).
fn plain_absolute(path: &str) -> Result<PathBuf, String> {
    let p = native(path)?;
    if p.components().any(|c| matches!(c, Component::ParentDir | Component::CurDir)) {
        return Err(format!("The path must not contain \".\" or \"..\": {path}"));
    }
    Ok(p)
}

fn check_value(option: &str, value: &str) -> Result<(), String> {
    if value.is_empty() || value.len() > 2048 || value.contains('\0') {
        return Err(format!("Bad value for {option}"));
    }
    match option {
        "-f" if !FORMATS.contains(&value) => Err(format!("Format not allowed: {value}")),
        "-loglevel" | "-v" if !LOG_LEVELS.contains(&value) => Err(format!("Log level not allowed: {value}")),
        "-filter_complex" | "-vf" => {
            let lower = value.to_ascii_lowercase();
            if !value.chars().all(|c| c.is_ascii_alphanumeric() || "_=:,;[].-+".contains(c)) {
                return Err(format!("Filter graph not allowed: {value}"));
            }
            if let Some(w) = BANNED_FILTER_WORDS.iter().find(|w| lower.contains(*w)) {
                return Err(format!("Filter not allowed in a render: {w}"));
            }
            Ok(())
        }
        _ => {
            let slash_ok = option == "-framerate" || option == "-r";
            if value.chars().all(|c| c.is_ascii_alphanumeric() || "_:.+-".contains(c) || (slash_ok && c == '/')) {
                Ok(())
            } else {
                Err(format!("Value not allowed for {option}: {value}"))
            }
        }
    }
}

/// Checks a render's ffmpeg arguments (see the module's documentation). Returns them with the
/// input and output paths in the OS's own form.
pub fn validate_args(args: &[String], output: &Path, inputs: &[PathBuf]) -> Result<Vec<String>, String> {
    let (last, rest) = args.split_last().ok_or("A render needs ffmpeg arguments")?;
    if plain_absolute(last)? != output {
        return Err("The last argument must be the render's output file".into());
    }
    if !OUTPUT_EXTS.contains(&ext_of(output).as_str()) {
        return Err(format!("A render cannot write a .{} file", ext_of(output)));
    }
    if output.is_dir() {
        return Err(format!("{} is a folder", slash(output)));
    }
    if inputs.iter().any(|i| i == output) {
        return Err("The output cannot be one of the inputs".into());
    }
    let mut out = Vec::with_capacity(args.len());
    let mut stdin_inputs = 0;
    let mut i = 0;
    while i < rest.len() {
        let opt = rest[i].as_str();
        if FLAGS.contains(&opt) {
            out.push(opt.to_string());
            i += 1;
            continue;
        }
        if !VALUED.contains(&opt) {
            return Err(if opt.starts_with('-') { format!("ffmpeg option not allowed in a render: {opt}") } else { format!("Unexpected argument (only one output is written): {opt}") });
        }
        let value = rest.get(i + 1).ok_or_else(|| format!("{opt} needs a value"))?;
        if opt == "-i" {
            if value == "-" {
                stdin_inputs += 1;
                if stdin_inputs > 1 || out.iter().any(|a| a == "-i") {
                    return Err("The frames must be the first and only input read from stdin".into());
                }
                out.extend(["-i".to_string(), "-".to_string()]);
            } else {
                let p = plain_absolute(value)?;
                if !inputs.contains(&p) {
                    return Err(format!("Input not declared by the job: {value}"));
                }
                out.extend(["-i".to_string(), p.to_string_lossy().into_owned()]);
            }
        } else {
            check_value(opt, value)?;
            out.extend([opt.to_string(), value.clone()]);
        }
        i += 2;
    }
    if stdin_inputs != 1 {
        return Err("The frames must come from stdin (-i -)".into());
    }
    out.push(output.to_string_lossy().into_owned());
    Ok(out)
}

/// Checks a job's inputs: absolute files with an audio extension.
fn validate_inputs(inputs: &[String]) -> Result<Vec<PathBuf>, String> {
    inputs
        .iter()
        .map(|s| {
            let p = plain_absolute(s)?;
            if !INPUT_EXTS.contains(&ext_of(&p).as_str()) {
                return Err(format!("A render input must be an audio file: {s}"));
            }
            if !p.is_file() {
                return Err(format!("Input not found: {s}"));
            }
            Ok(p)
        })
        .collect()
}

fn tail(log: &Arc<Mutex<String>>) -> String {
    let text = log.lock().map(|s| s.trim().to_string()).unwrap_or_default();
    if text.is_empty() {
        "ffmpeg stopped without a message".into()
    } else {
        format!("ffmpeg: {text}")
    }
}

// Jobs ------------------------------------------------------------------------------------------

impl RenderJobs {
    /// Validates a job, starts ffmpeg and returns the job's id.
    pub fn start(&self, job: &RenderJob) -> Result<String, String> {
        if job.width == 0 || job.height == 0 || job.width > 16384 || job.height > 16384 {
            return Err(format!("Video size out of range: {}×{}", job.width, job.height));
        }
        if !(job.fps > 0.0 && job.fps <= 240.0) {
            return Err(format!("Frame rate out of range: {}", job.fps));
        }
        let output = plain_absolute(&job.output)?;
        let inputs = validate_inputs(job.inputs.as_deref().unwrap_or_default())?;
        let args = validate_args(job.args.as_deref().ok_or("A render job needs its ffmpeg arguments")?, &output, &inputs)?;
        let info = detect(job.ffmpeg.as_deref());
        let ffmpeg = info.path.ok_or("ffmpeg was not found. Install it (https://ffmpeg.org/download.html) or set its path in Settings.")?;
        if let Some(dir) = output.parent() {
            std::fs::create_dir_all(dir).map_err(|e| format!("{}: {e}", slash(dir)))?;
        }
        let mut child = Command::new(native(&ffmpeg)?)
            .args(&args)
            .stdin(Stdio::piped())
            .stdout(Stdio::null())
            .stderr(Stdio::piped())
            .spawn()
            .map_err(|e| format!("Cannot start ffmpeg: {e}"))?;
        let log = Arc::new(Mutex::new(String::new()));
        if let Some(mut stderr) = child.stderr.take() {
            let log = log.clone();
            std::thread::spawn(move || {
                let mut buf = [0u8; 1024];
                while let Ok(n) = stderr.read(&mut buf) {
                    if n == 0 {
                        break;
                    }
                    if let Ok(mut s) = log.lock() {
                        s.push_str(&String::from_utf8_lossy(&buf[..n]));
                        if s.len() > LOG_TAIL {
                            let cut = s.len() - LOG_TAIL;
                            let cut = (cut..s.len()).find(|i| s.is_char_boundary(*i)).unwrap_or(s.len());
                            s.drain(..cut);
                        }
                    }
                }
            });
        }
        let stdin = child.stdin.take();
        let id = format!("job-{}", self.next.fetch_add(1, Ordering::Relaxed) + 1);
        let running = Running { child: Arc::new(Mutex::new(child)), stdin: Arc::new(Mutex::new(stdin)), output, log };
        self.jobs.lock().map_err(|e| e.to_string())?.insert(id.clone(), running);
        Ok(id)
    }

    fn parts(&self, id: &str) -> Result<(Pipe, Arc<Mutex<String>>), String> {
        let map = self.jobs.lock().map_err(|e| e.to_string())?;
        let job = map.get(id).ok_or_else(|| format!("No render job {id}"))?;
        Ok((job.stdin.clone(), job.log.clone()))
    }

    /// Writes one PNG frame to ffmpeg (blocks while ffmpeg's pipe is full: the back-pressure).
    pub fn frame(&self, id: &str, png: &[u8]) -> Result<(), String> {
        let (stdin, log) = self.parts(id)?;
        let failed = {
            let mut guard = stdin.lock().map_err(|e| e.to_string())?;
            let pipe = guard.as_mut().ok_or("The job is finishing")?;
            pipe.write_all(png).is_err()
        };
        if failed {
            // ffmpeg exited (or the job was cancelled): report why.
            let message = tail(&log);
            self.cancel(id);
            return Err(message);
        }
        Ok(())
    }

    /// Closes ffmpeg's input and waits for it to write the file.
    pub fn finish(&self, id: &str) -> Result<PathBuf, String> {
        let running = self.jobs.lock().map_err(|e| e.to_string())?.remove(id).ok_or_else(|| format!("No render job {id}"))?;
        drop(running.stdin.lock().map_err(|e| e.to_string())?.take());
        let status = running.child.lock().map_err(|e| e.to_string())?.wait().map_err(|e| e.to_string())?;
        if !status.success() {
            let _ = std::fs::remove_file(&running.output);
            return Err(tail(&running.log));
        }
        if let Ok(mut done) = self.finished.lock() {
            done.insert(running.output.clone());
        }
        Ok(running.output)
    }

    /// Opens a finished render with the system's default app (only files this session rendered).
    pub fn open(&self, path: &str) -> Result<(), String> {
        let p = plain_absolute(path)?;
        if !self.finished.lock().map_err(|e| e.to_string())?.contains(&p) {
            return Err(format!("Only renders made in this session can be opened from here: {path}"));
        }
        if !p.is_file() {
            return Err(format!("Not found: {path}"));
        }
        let spawned = if cfg!(target_os = "macos") {
            Command::new("open").arg(&p).spawn()
        } else if cfg!(target_os = "windows") {
            Command::new("explorer").arg(&p).spawn()
        } else {
            Command::new("xdg-open").arg(&p).spawn()
        };
        spawned.map(|_| ()).map_err(|e| format!("Cannot open the video: {e}"))
    }

    /// Stops a job and removes its partial file (nothing happens for an unknown id).
    pub fn cancel(&self, id: &str) {
        let running = self.jobs.lock().ok().and_then(|mut m| m.remove(id));
        if let Some(running) = running {
            if let Ok(mut child) = running.child.lock() {
                let _ = child.kill();
            }
            if let Ok(mut stdin) = running.stdin.lock() {
                drop(stdin.take());
            }
            if let Ok(mut child) = running.child.lock() {
                let _ = child.wait();
            }
            let _ = std::fs::remove_file(&running.output);
        }
    }
}

#[tauri::command]
pub async fn ffmpeg_detect(path: Option<String>) -> FfmpegInfo {
    tauri::async_runtime::spawn_blocking(move || detect(path.as_deref())).await.unwrap_or(FfmpegInfo { found: false, path: None, version: None })
}

/// Starts ffmpeg for a job and returns its id.
#[tauri::command]
pub async fn render_start(jobs: State<'_, RenderJobs>, job: RenderJob) -> Result<String, String> {
    jobs.start(&job)
}

/// Raw body: one PNG frame; header `x-job`: the job id. Frames must come in order.
#[tauri::command]
pub async fn render_frame(jobs: State<'_, RenderJobs>, request: Request<'_>) -> Result<(), String> {
    let id = header(&request, "x-job")?;
    let png = body(&request)?;
    jobs.frame(&id, &png)
}

/// The finished video.
#[derive(Serialize)]
pub struct Finished {
    path: String,
}

/// Closes ffmpeg's input and waits for it to write the file.
#[tauri::command]
pub async fn render_finish(jobs: State<'_, RenderJobs>, job: String) -> Result<Finished, String> {
    jobs.finish(&job).map(|p| Finished { path: slash(&p) })
}

/// Opens a finished render with the system's default app.
#[tauri::command]
pub async fn render_open(jobs: State<'_, RenderJobs>, path: String) -> Result<(), String> {
    jobs.open(&path)
}

/// Stops a job and removes its partial file.
#[tauri::command]
pub async fn render_cancel(jobs: State<'_, RenderJobs>, job: String) -> Result<(), String> {
    jobs.cancel(&job);
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn s(v: &[&str]) -> Vec<String> {
        v.iter().map(|x| x.to_string()).collect()
    }

    const HEAD: &[&str] = &["-y", "-hide_banner", "-loglevel", "error", "-f", "image2pipe", "-c:v", "png", "-framerate", "30", "-i", "-"];

    fn with_head(rest: &[&str]) -> Vec<String> {
        let mut v = s(HEAD);
        v.extend(s(rest));
        v
    }

    fn tmp_file(dir: &tempfile::TempDir, name: &str) -> PathBuf {
        let p = dir.path().join(name);
        std::fs::write(&p, b"x").unwrap();
        p
    }

    #[test]
    fn accepts_what_the_exporter_writes() {
        let dir = tempfile::tempdir().unwrap();
        let wav = tmp_file(&dir, "mix.wav");
        let w = wav.to_string_lossy().into_owned();
        let out = dir.path().join("out.mp4");
        let o = out.to_string_lossy().into_owned();
        // MP4 with audio (the TypeScript `ffmpegArgs`, format "mp4").
        let mp4 = with_head(&["-i", &w, "-map", "0:v:0", "-map", "1:a:0", "-c:v", "libx264", "-preset", "medium", "-crf", "18", "-pix_fmt", "yuv420p", "-movflags", "+faststart", "-c:a", "aac", "-b:a", "192k", &o]);
        let checked = validate_args(&mp4, &out, std::slice::from_ref(&wav)).unwrap();
        assert_eq!(checked.last().unwrap(), &o);
        // WebM with alpha, ProRes 4444, GIF with its one-pass palette, an NTSC rate.
        let webm_out = dir.path().join("a.webm");
        let webm = with_head(&["-map", "0:v:0", "-c:v", "libvpx-vp9", "-crf", "30", "-b:v", "0", "-row-mt", "1", "-pix_fmt", "yuva420p", "-auto-alt-ref", "0", &webm_out.to_string_lossy()]);
        validate_args(&webm, &webm_out, &[]).unwrap();
        let mov_out = dir.path().join("a.mov");
        let mov = with_head(&["-map", "0:v:0", "-c:v", "prores_ks", "-profile:v", "4", "-pix_fmt", "yuva444p10le", "-vendor", "apl0", &mov_out.to_string_lossy()]);
        validate_args(&mov, &mov_out, &[]).unwrap();
        let gif_out = dir.path().join("a.gif");
        let gif = with_head(&[
            "-filter_complex",
            "[0:v]split[a][b];[a]palettegen=max_colors=256:reserve_transparent=1:stats_mode=diff[p];[b][p]paletteuse=dither=sierra2_4a:alpha_threshold=128",
            "-loop",
            "0",
            &gif_out.to_string_lossy(),
        ]);
        validate_args(&gif, &gif_out, &[]).unwrap();
        let mut ntsc = mp4.clone();
        ntsc[9] = "30000/1001".into();
        validate_args(&ntsc, &out, std::slice::from_ref(&wav)).unwrap();
    }

    #[test]
    fn rejects_anything_else() {
        let dir = tempfile::tempdir().unwrap();
        let wav = tmp_file(&dir, "mix.wav");
        let w = wav.to_string_lossy().into_owned();
        let out = dir.path().join("out.mp4");
        let o = out.to_string_lossy().into_owned();
        let other = dir.path().join("other.mp4").to_string_lossy().into_owned();
        let bad: Vec<(Vec<String>, &str)> = vec![
            (with_head(&["-c:v", "libx264", &other]), "output"),
            (with_head(&["-c:v", "libx264", &other, &o]), "Unexpected"),
            (with_head(&["-dump_attachment:t", "x", &o]), "not allowed"),
            (with_head(&["-i", "/etc/passwd", &o]), "not declared"),
            (with_head(&["-i", "-", &o]), "stdin"),
            (with_head(&["-vf", "movie=/etc/passwd[x]", &o]), "not allowed"),
            (with_head(&["-filter_complex", "amovie=x.wav", &o]), "not allowed"),
            (with_head(&["-c:v", "libx264;rm", &o]), "not allowed"),
            (with_head(&["-f", "tee", &o]), "not allowed"),
            (with_head(&["-crf", &o]), "needs a value"),
            (s(&["-y", "-c:v", "libx264", &o]), "stdin"),
            (vec![], "needs"),
        ];
        for (args, what) in bad {
            let e = validate_args(&args, &out, std::slice::from_ref(&wav)).unwrap_err();
            assert!(e.contains(what), "{args:?}: {e}");
        }
        // An undeclared extra input, a relative or dotted output, a non-video extension.
        assert!(validate_args(&with_head(&["-i", &w, &o]), &out, &[]).is_err());
        assert!(plain_absolute("relative/out.mp4").is_err());
        let dotted = format!("{}/../out.mp4", dir.path().to_string_lossy());
        assert!(plain_absolute(&dotted).is_err());
        let txt = dir.path().join("x.txt");
        assert!(validate_args(&with_head(&[&txt.to_string_lossy()]), &txt, &[]).unwrap_err().contains(".txt"));
        // Inputs must be existing audio files.
        assert!(validate_inputs(&[dir.path().join("none.wav").to_string_lossy().into_owned()]).is_err());
        let script = tmp_file(&dir, "x.sh");
        assert!(validate_inputs(&[script.to_string_lossy().into_owned()]).is_err());
        assert!(validate_inputs(&[w]).is_ok());
    }

    #[test]
    fn a_job_must_bring_its_arguments() {
        let jobs = RenderJobs::default();
        let job = RenderJob { output: "/tmp/x.mp4".into(), width: 64, height: 36, fps: 30.0, args: None, inputs: None, ffmpeg: None };
        assert!(jobs.start(&job).unwrap_err().contains("arguments"));
        let job = RenderJob { fps: 0.0, ..job };
        assert!(jobs.start(&job).unwrap_err().contains("Frame rate"));
    }

    #[test]
    fn detect_a_missing_ffmpeg() {
        let info = detect(Some("/definitely/not/here/ffmpeg"));
        assert_eq!(info, FfmpegInfo { found: false, path: None, version: None });
    }

    /// Splits a stream of concatenated PNG files (ffmpeg's image2pipe output) into images.
    fn split_pngs(mut data: &[u8]) -> Vec<Vec<u8>> {
        let mut out = Vec::new();
        while data.len() > 8 {
            let mut at = 8;
            loop {
                let len = u32::from_be_bytes(data[at..at + 4].try_into().unwrap()) as usize;
                let kind = &data[at + 4..at + 8];
                at += 12 + len;
                if kind == b"IEND" {
                    break;
                }
            }
            out.push(data[..at].to_vec());
            data = &data[at..];
        }
        out
    }

    fn probe(path: &Path) -> String {
        let out = Command::new("ffprobe")
            .args(["-v", "error", "-show_entries", "stream=codec_type,codec_name,width,height,r_frame_rate:format=duration", "-of", "default=nw=1"])
            .arg(path)
            .output()
            .expect("ffprobe");
        String::from_utf8_lossy(&out.stdout).into_owned()
    }

    /// End to end with the real ffmpeg when it is installed: PNG frames and a WAV through a job,
    /// checked with ffprobe; a cancelled job leaves no file. Skipped without ffmpeg.
    #[test]
    fn renders_frames_and_audio_with_ffmpeg() {
        let info = detect(None);
        let Some(ffmpeg) = info.path else {
            eprintln!("ffmpeg not found: skipped");
            return;
        };
        let dir = tempfile::tempdir().unwrap();
        // 30 test-pattern frames as PNGs and one second of a 440 Hz tone, made by ffmpeg itself.
        let frames = Command::new(&ffmpeg)
            .args(["-v", "error", "-f", "lavfi", "-i", "testsrc=size=64x36:rate=30", "-frames:v", "30", "-f", "image2pipe", "-c:v", "png", "-"])
            .output()
            .unwrap()
            .stdout;
        let pngs = split_pngs(&frames);
        assert_eq!(pngs.len(), 30);
        let wav = dir.path().join("mix.wav");
        let st = Command::new(&ffmpeg).args(["-v", "error", "-f", "lavfi", "-i", "sine=frequency=440:duration=1", "-ac", "2", "-ar", "48000"]).arg(&wav).status().unwrap();
        assert!(st.success());
        let out = dir.path().join("sub dir/out.mp4");
        let o = slash(&out);
        let w = slash(&wav);
        let args = with_head(&["-i", &w, "-map", "0:v:0", "-map", "1:a:0", "-c:v", "libx264", "-preset", "medium", "-crf", "18", "-pix_fmt", "yuv420p", "-movflags", "+faststart", "-c:a", "aac", "-b:a", "192k", &o]);
        let jobs = RenderJobs::default();
        let job = RenderJob { output: o.clone(), width: 64, height: 36, fps: 30.0, args: Some(args.clone()), inputs: Some(vec![w.clone()]), ffmpeg: None };
        let id = jobs.start(&job).unwrap();
        for p in &pngs {
            jobs.frame(&id, p).unwrap();
        }
        let written = jobs.finish(&id).unwrap();
        assert_eq!(written, out);
        // Only finished renders can be opened.
        assert!(jobs.open(&slash(&wav)).unwrap_err().contains("Only renders"));
        let report = probe(&out);
        assert!(report.contains("codec_name=h264"), "{report}");
        assert!(report.contains("width=64") && report.contains("height=36"), "{report}");
        assert!(report.contains("r_frame_rate=30/1"), "{report}");
        assert!(report.contains("codec_type=audio"), "{report}");
        let duration: f64 = report.lines().find_map(|l| l.strip_prefix("duration=")).unwrap().parse().unwrap();
        assert!((duration - 1.0).abs() < 0.1, "{report}");

        // Cancelled midway: the partial file is removed.
        let id = jobs.start(&job).unwrap();
        jobs.frame(&id, &pngs[0]).unwrap();
        jobs.cancel(&id);
        assert!(!out.exists());
        assert!(jobs.frame(&id, &pngs[1]).is_err());

        // A bad frame: ffmpeg's own message comes back.
        let id = jobs.start(&job).unwrap();
        let e = jobs.frame(&id, b"not a png").and_then(|_| jobs.finish(&id).map(|_| ())).unwrap_err();
        assert!(e.starts_with("ffmpeg"), "{e}");
    }
}
