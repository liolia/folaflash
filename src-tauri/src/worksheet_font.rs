//! A single local font resource, not a general filesystem endpoint.
//! The user's installed KaiTi stays on their computer and is never bundled.
use std::path::PathBuf;
use tauri::http::{Method, Request, Response, StatusCode};

const MAX_FONT_BYTES: u64 = 20 * 1024 * 1024;

fn candidates() -> Vec<PathBuf> {
    let mut paths = Vec::new();
    #[cfg(target_os = "macos")]
    {
        let home = std::env::var_os("HOME").map(PathBuf::from);
        let mut directories = vec![PathBuf::from("/Library/Fonts")];
        if let Some(home) = &home { directories.insert(0, home.join("Library/Fonts")); }
        for directory in directories {
            for name in ["KaiTi.ttf", "Kaiti.ttf", "kaiti.ttf", "simkai.ttf"] { paths.push(directory.join(name)); }
        }
        let mut applications = vec![PathBuf::from("/Applications")];
        if let Some(home) = home { applications.push(home.join("Applications")); }
        for directory in applications {
            for app in ["Microsoft Word.app", "Microsoft Excel.app", "Microsoft PowerPoint.app"] {
                paths.push(directory.join(app).join("Contents/Resources/DFonts/Kaiti.ttf"));
            }
        }
    }
    paths
}

fn read_installed_font() -> Option<Vec<u8>> {
    for path in candidates() {
        let Ok(file) = std::fs::File::open(path) else { continue };
        let Ok(metadata) = file.metadata() else { continue };
        if !metadata.is_file() || metadata.len() > MAX_FONT_BYTES { continue; }
        use std::io::Read;
        let mut bytes = Vec::new();
        if file.take(MAX_FONT_BYTES + 1).read_to_end(&mut bytes).is_err() { continue; }
        // Only SFNT font data; never send an arbitrary file or follow a request path.
        if bytes.len() as u64 <= MAX_FONT_BYTES && (bytes.starts_with(b"\0\x01\0\0") || bytes.starts_with(b"OTTO")) { return Some(bytes); }
    }
    None
}

fn respond(request: Request<Vec<u8>>, main_window: bool, load: impl FnOnce() -> Option<Vec<u8>>) -> Response<Vec<u8>> {
    let mut response = Response::builder()
        .header("Access-Control-Allow-Origin", "*")
        .header("Access-Control-Allow-Methods", "GET, OPTIONS")
        .header("Access-Control-Allow-Headers", "Range")
        .header("X-Content-Type-Options", "nosniff");
    let (status, body) = if !main_window || request.uri().path() != "/kaiti.ttf" {
        (StatusCode::NOT_FOUND, Vec::new())
    } else if request.method() == Method::OPTIONS {
        (StatusCode::NO_CONTENT, Vec::new())
    } else if request.method() != Method::GET {
        (StatusCode::METHOD_NOT_ALLOWED, Vec::new())
    } else if let Some(bytes) = load() {
        response = response.header("Content-Type", "font/ttf").header("Cache-Control", "private, max-age=3600");
        (StatusCode::OK, bytes)
    } else {
        (StatusCode::NOT_FOUND, Vec::new())
    };
    response.status(status).body(body).expect("Fixed font response headers are valid")
}

pub fn response(request: Request<Vec<u8>>, main_window: bool) -> Response<Vec<u8>> { respond(request, main_window, read_installed_font) }

#[cfg(test)]
mod tests {
    use super::*;
    fn request(method: Method, path: &str) -> Request<Vec<u8>> { Request::builder().method(method).uri(path).body(Vec::new()).unwrap() }
    #[test]
    fn request_paths_and_other_windows_cannot_read_files() {
        for path in ["/etc/passwd", "/../kaiti.ttf", "/Users/test/private.ttf", "/kaiti.ttf/extra"] {
            let result = respond(request(Method::GET, path), true, || panic!("Invalid path must not read any font"));
            assert_eq!(result.status(), StatusCode::NOT_FOUND); assert!(result.body().is_empty());
        }
        assert_eq!(respond(request(Method::GET, "/kaiti.ttf"), false, || panic!("Other windows cannot load fonts")).status(), StatusCode::NOT_FOUND);
    }
    #[test]
    fn preflight_and_mutating_methods_never_load_or_change_files() {
        assert_eq!(respond(request(Method::OPTIONS, "/kaiti.ttf"), true, || panic!()).status(), StatusCode::NO_CONTENT);
        for method in [Method::POST, Method::PUT, Method::DELETE] {
            assert_eq!(respond(request(method, "/kaiti.ttf"), true, || panic!()).status(), StatusCode::METHOD_NOT_ALLOWED);
        }
    }
    #[test]
    fn installed_font_is_a_binary_resource_with_cors_for_the_webview() {
        let bytes = b"\0\x01\0\0font-data".to_vec();
        let result = respond(request(Method::GET, "/kaiti.ttf"), true, || Some(bytes.clone()));
        assert_eq!(result.status(), StatusCode::OK); assert_eq!(result.body(), &bytes);
        assert_eq!(result.headers()["Content-Type"], "font/ttf");
        assert_eq!(result.headers()["Access-Control-Allow-Origin"], "*");
    }
    #[test]
    fn missing_font_is_an_explicit_failure_without_exposing_local_paths() {
        let result = respond(request(Method::GET, "/kaiti.ttf"), true, || None);
        assert_eq!(result.status(), StatusCode::NOT_FOUND); assert!(result.body().is_empty());
    }
}
