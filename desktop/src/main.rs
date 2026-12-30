#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::env;
use std::fs::{self, File};
use std::io::Cursor;
use std::path::{Component, Path, PathBuf};
use std::sync::{Arc, Mutex};
use std::thread;
use std::time::{Duration, Instant};

use tao::event::{Event, StartCause, WindowEvent};
use tao::event_loop::{ControlFlow, EventLoopBuilder};
use tao::window::WindowBuilder;
use tiny_http::{Header, Response, Server, StatusCode};
use wry::{WebContext, WebViewBuilder};

// Force Windows Optimus / Switchable Graphics drivers to select discrete GPU (RTX 3060)!
#[no_mangle]
pub static NvOptimusEnablement: u32 = 1;
#[no_mangle]
pub static AmdPowerXpressRequestHighPerformance: u32 = 1;

#[derive(Debug)]
enum UserEvent {
    SmokeDone(String),
    SmokeTimeout,
}

fn content_type_for(path_str: &str) -> &'static str {
    let lower = path_str.to_ascii_lowercase();
    if lower.ends_with(".html") {
        "text/html; charset=utf-8"
    } else if lower.ends_with(".js") || lower.ends_with(".mjs") {
        "application/javascript; charset=utf-8"
    } else if lower.ends_with(".css") {
        "text/css; charset=utf-8"
    } else if lower.ends_with(".json") {
        "application/json; charset=utf-8"
    } else if lower.ends_with(".svg") {
        "image/svg+xml"
    } else if lower.ends_with(".png") {
        "image/png"
    } else if lower.ends_with(".jpg") || lower.ends_with(".jpeg") {
        "image/jpeg"
    } else if lower.ends_with(".webp") {
        "image/webp"
    } else if lower.ends_with(".wasm") {
        "application/wasm"
    } else if lower.ends_with(".glb") {
        "model/gltf-binary"
    } else if lower.ends_with(".mp3") {
        "audio/mpeg"
    } else if lower.ends_with(".ogg") {
        "audio/ogg"
    } else if lower.ends_with(".wav") {
        "audio/wav"
    } else if lower.ends_with(".ico") {
        "image/x-icon"
    } else {
        "application/octet-stream"
    }
}

fn safe_rel_path(raw_url: &str) -> Option<PathBuf> {
    let clean = raw_url.split('?').next().unwrap_or("/").split('#').next().unwrap_or("/");
    let trimmed = clean.trim_start_matches('/');
    let rel = if trimmed.is_empty() { "index.html" } else { trimmed };
    let p = Path::new(rel);
    let mut out = PathBuf::new();
    for comp in p.components() {
        match comp {
            Component::Normal(s) => out.push(s),
            Component::CurDir => {}
            _ => return None, // Reject traversal (.. / prefix / root)
        }
    }
    Some(out)
}

fn start_static_server(res_root: PathBuf) -> Result<u16, String> {
    let server = Server::http("127.0.0.1:0").map_err(|e| format!("bind static server: {}", e))?;
    let port = server
        .server_addr()
        .to_ip()
        .map(|a| a.port())
        .ok_or_else(|| "no IP port".to_string())?;
    let server = Arc::new(server);

    // 4 worker threads handle parallel GLB + chunk fetches without head-of-line blocking!
    for _ in 0..4 {
        let srv = Arc::clone(&server);
        let root = res_root.clone();
        thread::spawn(move || {
            for req in srv.incoming_requests() {
                let raw_url = req.url().to_string();
                let Some(rel) = safe_rel_path(&raw_url) else {
                    let _ = req.respond(Response::from_string("Forbidden").with_status_code(StatusCode(403)));
                    continue;
                };
                let rel_str = rel.to_string_lossy().replace('\\', "/");
                let direct_path = root.join(&rel);
                let gz_path = PathBuf::from(format!("{}.gz", direct_path.display()));
                let is_html = rel_str.eq_ignore_ascii_case("index.html");
                let cache_val = if is_html {
                    "no-store"
                } else {
                    "public, max-age=31536000, immutable"
                };

                if gz_path.is_file() {
                    if let Ok(file) = File::open(&gz_path) {
                        let len = file.metadata().map(|m| m.len()).unwrap_or(0);
                        let resp = Response::new(
                            StatusCode(200),
                            vec![
                                Header::from_bytes("Content-Type", content_type_for(&rel_str)).unwrap(),
                                Header::from_bytes("Content-Encoding", "gzip").unwrap(),
                                Header::from_bytes("Cache-Control", cache_val).unwrap(),
                                Header::from_bytes("Cross-Origin-Resource-Policy", "same-origin").unwrap(),
                            ],
                            file,
                            Some(len as usize),
                            None,
                        );
                        let _ = req.respond(resp);
                        continue;
                    }
                }

                if direct_path.is_file() {
                    if let Ok(file) = File::open(&direct_path) {
                        let len = file.metadata().map(|m| m.len()).unwrap_or(0);
                        let resp = Response::new(
                            StatusCode(200),
                            vec![
                                Header::from_bytes("Content-Type", content_type_for(&rel_str)).unwrap(),
                                Header::from_bytes("Cache-Control", cache_val).unwrap(),
                                Header::from_bytes("Cross-Origin-Resource-Policy", "same-origin").unwrap(),
                            ],
                            file,
                            Some(len as usize),
                            None,
                        );
                        let _ = req.respond(resp);
                        continue;
                    }
                }

                let _ = req.respond(
                    Response::new(
                        StatusCode(404),
                        vec![Header::from_bytes("Content-Type", "text/plain").unwrap()],
                        Cursor::new(format!("Not Found: {}", rel_str)),
                        None,
                        None,
                    ),
                );
            }
        });
    }

    Ok(port)
}

fn parse_args() -> (Option<PathBuf>, Option<PathBuf>) {
    let args: Vec<String> = env::args().collect();
    let mut smoke_out = None;
    let mut resources = None;
    let mut i = 1;
    while i < args.len() {
        if args[i] == "--smoke-test" && i + 1 < args.len() {
            smoke_out = Some(PathBuf::from(&args[i + 1]));
            i += 2;
        } else if args[i] == "--resources" && i + 1 < args.len() {
            resources = Some(PathBuf::from(&args[i + 1]));
            i += 2;
        } else {
            i += 1;
        }
    }
    (smoke_out, resources)
}

const SMOKE_INIT_JS: &str = r#"
(() => {
  const errs = [];
  window.addEventListener("error", (e) => errs.push(String(e.message || e.error || "error")));
  window.addEventListener("unhandledrejection", (e) => errs.push(String(e.reason || "rejection")));
  const origErr = console.error.bind(console);
  console.error = (...a) => {
    errs.push(a.map((x) => (x && x.message ? x.message : String(x))).join(" ").slice(0, 300));
    origErr(...a);
  };

  const t0 = performance.now();
  async function waitBoot() {
    while (!(window.__NYC_APP_BOOTED__ && window.__NYC_STREAMING_DONE__)) {
      if (performance.now() - t0 > 75000) {
        window.ipc.postMessage(JSON.stringify({ ok: false, reason: "boot_timeout", errors: errs }));
        return;
      }
      await new Promise((r) => setTimeout(r, 250));
    }
    await new Promise((r) => setTimeout(r, 1200));

    // Measure live FPS over ~2.2 seconds
    let frames = 0;
    const fStart = performance.now();
    await new Promise((res) => {
      function tick() {
        frames++;
        if (performance.now() - fStart >= 2200) res();
        else requestAnimationFrame(tick);
      }
      requestAnimationFrame(tick);
    });
    const fSec = (performance.now() - fStart) / 1000;
    const c = window.__nycCity;
    const dbg = window.__NYC_DEBUG__;
    const gl = c.renderer.getContext();
    const ext = gl.getExtension("WEBGL_debug_renderer_info");
    const gpu = ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
    const glErr = gl.getError();

    // Quick static crop flicker test
    const w = 160, h = 120;
    const sx = Math.max(0, gl.drawingBufferWidth - w - 16);
    const sy = Math.max(0, gl.drawingBufferHeight - h - 16);
    c.postProcess.render(0);
    const b1 = new Uint8Array(w * h * 4);
    gl.readPixels(sx, sy, w, h, gl.RGBA, gl.UNSIGNED_BYTE, b1);
    c.postProcess.render(0);
    const b2 = new Uint8Array(w * h * 4);
    gl.readPixels(sx, sy, w, h, gl.RGBA, gl.UNSIGNED_BYTE, b2);
    let diff = 0;
    for (let i = 0; i < w * h * 4; i += 4) {
      if (Math.abs(b1[i] - b2[i]) > 2 || Math.abs(b1[i+1] - b2[i+1]) > 2 || Math.abs(b1[i+2] - b2[i+2]) > 2) diff++;
    }

    const mem = dbg.getMemoryStats();
    const pm = c.postProcess.getMetrics();
    const report = {
      ok: glErr === 0 && errs.length === 0,
      gpu,
      glErr,
      fpsSample: +(frames / Math.max(0.1, fSec)).toFixed(1),
      flickerPct: +(diff / (w * h) * 100).toFixed(4),
      mem,
      pm: { fastCrispMode: pm.fastCrispMode, heavyFbosAllocated: pm.heavyFbosAllocated },
      errors: errs.slice(0, 10),
    };
    window.ipc.postMessage(JSON.stringify(report));
  }
  waitBoot().catch((e) => {
    window.ipc.postMessage(JSON.stringify({ ok: false, reason: String(e), errors: errs }));
  });
})();
"#;

fn main() {
    let (smoke_out, res_override) = parse_args();
    let is_smoke = smoke_out.is_some();

    let exe_dir = env::current_exe()
        .ok()
        .and_then(|p| p.parent().map(|d| d.to_path_buf()))
        .unwrap_or_else(|| PathBuf::from("."));
    let res_root = res_override.unwrap_or_else(|| exe_dir.join("resources"));

    if !res_root.is_dir() {
        if let Some(out) = smoke_out {
            let _ = fs::write(
                out,
                format!(r#"{{"ok":false,"reason":"missing resources dir: {}"}}"#, res_root.display()),
            );
        }
        std::process::exit(1);
    }

    // Configure WebView2 GPU flags BEFORE WebView2 runtime initializes
    let mut wv_args = String::from(
        "--gpu-preference=high-performance --ignore-gpu-blocklist --use-angle=d3d11 \
         --enable-gpu-rasterization --enable-zero-copy --disable-background-timer-throttling \
         --autoplay-policy=no-user-gesture-required",
    );
    if is_smoke {
        wv_args.push_str(
            " --mute-audio --disable-backgrounding-occluded-windows --disable-renderer-backgrounding",
        );
    }
    env::set_var("WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS", wv_args);

    let port = match start_static_server(res_root) {
        Ok(p) => p,
        Err(err) => {
            if let Some(out) = smoke_out {
                let _ = fs::write(out, format!(r#"{{"ok":false,"reason":"{}"}}"#, err));
            }
            std::process::exit(1);
        }
    };
    let url = format!("http://127.0.0.1:{}/", port);

    let event_loop = EventLoopBuilder::<UserEvent>::with_user_event().build();
    let proxy = event_loop.create_proxy();

    // Hidden non-focus-stealing window when --smoke-test is passed!
    let window = WindowBuilder::new()
        .with_title("纽约丧尸危机 1:1 曼哈顿 (NYC Zombie Crisis)")
        .with_inner_size(tao::dpi::LogicalSize::new(1440.0, 900.0))
        .with_visible(!is_smoke)
        .with_focused(!is_smoke)
        .build(&event_loop)
        .expect("failed to build desktop window");

    let data_dir = env::var_os("LOCALAPPDATA")
        .map(PathBuf::from)
        .unwrap_or_else(env::temp_dir)
        .join("NYC_Zombie_Crisis")
        .join(if is_smoke { "WebView2_Smoke" } else { "WebView2" });
    let _ = fs::create_dir_all(&data_dir);
    let mut web_ctx = WebContext::new(Some(data_dir));

    let ipc_proxy = proxy.clone();
    let mut builder = WebViewBuilder::new_with_web_context(&mut web_ctx)
        .with_url(&url)
        .with_devtools(cfg!(debug_assertions));

    if is_smoke {
        builder = builder
            .with_initialization_script(SMOKE_INIT_JS)
            .with_ipc_handler(move |msg| {
                let _ = ipc_proxy.send_event(UserEvent::SmokeDone(msg.body().to_string()));
            });

        // 90s watchdog so hidden smoke test can never hang forever
        let wd_proxy = proxy.clone();
        thread::spawn(move || {
            let start = Instant::now();
            while start.elapsed() < Duration::from_secs(90) {
                thread::sleep(Duration::from_millis(500));
            }
            let _ = wd_proxy.send_event(UserEvent::SmokeTimeout);
        });
    }

    let _webview = builder.build(&window).expect("failed to build WebView2");
    let finished = Arc::new(Mutex::new(false));

    event_loop.run(move |event, _, control_flow| {
        *control_flow = ControlFlow::Wait;
        match event {
            Event::NewEvents(StartCause::Init) => {}
            Event::WindowEvent {
                event: WindowEvent::CloseRequested,
                ..
            } => {
                *control_flow = ControlFlow::Exit;
            }
            Event::UserEvent(UserEvent::SmokeDone(payload)) => {
                let mut done = finished.lock().unwrap();
                if !*done {
                    *done = true;
                    if let Some(ref out_path) = smoke_out {
                        if let Some(parent) = out_path.parent() {
                            let _ = fs::create_dir_all(parent);
                        }
                        let _ = fs::write(out_path, payload);
                    }
                    *control_flow = ControlFlow::Exit;
                }
            }
            Event::UserEvent(UserEvent::SmokeTimeout) => {
                let mut done = finished.lock().unwrap();
                if !*done {
                    *done = true;
                    if let Some(ref out_path) = smoke_out {
                        let _ = fs::write(out_path, r#"{"ok":false,"reason":"watchdog_timeout_90s"}"#);
                    }
                    *control_flow = ControlFlow::Exit;
                }
            }
            _ => {}
        }
    });
}
