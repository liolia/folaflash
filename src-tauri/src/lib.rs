use tauri::{Emitter, Manager, RunEvent, WindowEvent};
use std::sync::atomic::Ordering;
use tauri_plugin_sql::{Migration, MigrationKind};
mod storage;
mod practice;
mod languages;
mod drilling;
mod worksheet_font;

#[tauri::command]
async fn print_flashcards(window: tauri::WebviewWindow) -> Result<(), String> {
    if window.label() != "main" { return Err("Printing is only available in the main window".into()); }
    let (sender, receiver) = tokio::sync::oneshot::channel();
    let target = window.clone();
    window.run_on_main_thread(move || {
        // AppKit's shared print settings must only be touched on the main thread.
        // Tauri uses these settings for the native WebKit print operation.
        #[cfg(target_os = "macos")]
        {
            use objc2_app_kit::{NSPaperOrientation, NSPrintInfo};
            use objc2_foundation::NSSize;
            let info = NSPrintInfo::sharedPrintInfo();
            info.setPaperSize(NSSize { width: 210.0 * 72.0 / 25.4, height: 297.0 * 72.0 / 25.4 });
            info.setOrientation(NSPaperOrientation::Portrait);
            info.setScalingFactor(1.0);
        }
        let _ = sender.send(target.print().map_err(|error| error.to_string()));
    }).map_err(|error| error.to_string())?;
    receiver.await.map_err(|error| error.to_string())?
}

#[tauri::command]
fn open_practice(app: tauri::AppHandle) -> Result<(), String> {
    let window = app
        .get_webview_window("practice")
        .ok_or("Practice window is unavailable")?;
    window.unminimize().map_err(|e| e.to_string())?;
    window.show().map_err(|e| e.to_string())?;
    window.set_focus().map_err(|e| e.to_string())
}

#[tauri::command]
async fn close_practice(app: tauri::AppHandle) -> Result<(), String> {
    practice::interrupt_words(&app).await?;
    app.get_webview_window("practice")
        .ok_or("Practice window is unavailable")?
        .hide()
        .map_err(|e| e.to_string())
}

fn database_migrations() -> Vec<Migration> {
    vec![Migration {
        version: 1,
        description: "initial_local_schema",
        sql: include_str!("../migrations/001_initial.sql"),
        kind: MigrationKind::Up,
    }, Migration {
        version: 2,
        description: "language_libraries_and_images",
        sql: include_str!("../migrations/002_library.sql"),
        kind: MigrationKind::Up,
    }, Migration {
        version: 3,
        description: "optional_parts_of_speech",
        sql: include_str!("../migrations/003_parts_of_speech.sql"),
        kind: MigrationKind::Up,
    }, Migration {
        version: 4,
        description: "durable_written_practice",
        sql: include_str!("../migrations/004_practice.sql"),
        kind: MigrationKind::Up,
    }, Migration {
        version: 5,
        description: "separate_drilling_phrases_and_sessions",
        sql: include_str!("../migrations/005_drilling.sql"),
        kind: MigrationKind::Up,
    }, Migration {
        version: 6,
        description: "optional_word_and_phrase_tags",
        sql: include_str!("../migrations/006_tags.sql"),
        kind: MigrationKind::Up,
    }, Migration {
        version: 7,
        description: "choose_first_language_instead_of_unused_defaults",
        sql: include_str!("../migrations/007_first_language.sql"),
        kind: MigrationKind::Up,
    }]
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let migrations = database_migrations();

    tauri::Builder::default()
        .register_uri_scheme_protocol("worksheet-font", |context, request| worksheet_font::response(request, context.webview_label() == "main"))
        .manage(practice::Coordinator::default())
        .plugin(
            tauri_plugin_sql::Builder::default()
                .add_migrations("sqlite:mezhdu-delom.db", migrations)
                .build(),
        )
        .setup(|app| {
            // A force quit cannot lose saved answers or leave an orphaned active session.
            tauri::async_runtime::block_on(practice::interrupt_all(app.handle()))
                .map_err(std::io::Error::other)?;
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![open_practice, close_practice, print_flashcards, storage::execute_transaction, storage::check_connection,
            practice::latest_practice, practice::start_practice, practice::record_practice_answer, languages::delete_language,
            drilling::latest_drill, drilling::start_drill, drilling::open_drill, drilling::close_drill])
        .on_window_event(|window, event| {
            if let WindowEvent::CloseRequested { api, .. } = event {
                if window.label() == "practice" {
                    api.prevent_close();
                    let app = window.app_handle().clone();
                    tauri::async_runtime::spawn(async move {
                        if close_practice(app.clone()).await.is_err() { let _ = app.emit("practice-error", ()); }
                    });
                } else if window.label() == "drilling" {
                    api.prevent_close();
                    let app = window.app_handle().clone();
                    tauri::async_runtime::spawn(async move {
                        if drilling::close_drill(app.clone(), false, None).await.is_err() { let _ = app.emit("drilling-error", ()); }
                    });
                } else if window.label() == "main" {
                    api.prevent_close();
                    window.app_handle().exit(0);
                }
            }
        })
        .build(tauri::generate_context!())
        .expect("Could not start Между делом")
        .run(|app, event| {
            if let RunEvent::ExitRequested { api, code, .. } = event {
                let coordinator = app.state::<practice::Coordinator>();
                if !coordinator.ready_to_exit.load(Ordering::Acquire) {
                    api.prevent_exit();
                    if !coordinator.exit_requested.swap(true, Ordering::AcqRel) {
                        let app = app.clone();
                        tauri::async_runtime::spawn(async move {
                            if practice::interrupt_all(&app).await.is_ok() {
                                app.state::<practice::Coordinator>().ready_to_exit.store(true, Ordering::Release);
                                app.exit(code.unwrap_or(0));
                            } else {
                                app.state::<practice::Coordinator>().exit_requested.store(false, Ordering::Release);
                                let _ = app.emit("practice-error", ());
                            }
                        });
                    }
                }
            }
        });
}

#[cfg(test)]
mod language_setup_tests {
    use super::*;
    use sqlx::{migrate::Migrator, SqlitePool};

    async fn migrator(through: i64) -> Migrator {
        let mut migrator = Migrator::new(std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("migrations").as_path()).await.unwrap();
        migrator.migrations.to_mut().retain(|migration| migration.version <= through);
        // Verify the exact SQL/version shipped by the plugin, not a test schema.
        let registered = database_migrations();
        for migration in migrator.iter() {
            let actual = registered.iter().find(|item| item.version == migration.version).unwrap();
            assert_eq!(migration.sql.as_ref(), actual.sql);
        }
        migrator
    }

    #[test]
    fn new_database_starts_without_languages_and_does_not_reseed_after_selection() {
        tauri::async_runtime::block_on(async {
            let pool = SqlitePool::connect("sqlite::memory:").await.unwrap();
            let migrations = migrator(7).await;
            migrations.run(&pool).await.unwrap();
            assert_eq!(sqlx::query_scalar::<_, i64>("SELECT count(*) FROM study_languages").fetch_one(&pool).await.unwrap(), 0);
            sqlx::raw_sql("INSERT INTO study_languages(code,name,name_key,direction,created_at,updated_at) VALUES ('he','Иврит','иврит','rtl','1','1');
                INSERT INTO settings(key,value,updated_at) VALUES ('activeLanguage','he','1');").execute(&pool).await.unwrap();
            migrations.run(&pool).await.unwrap();
            assert_eq!(sqlx::query_as::<_, (String, String)>("SELECT code,direction FROM study_languages").fetch_all(&pool).await.unwrap(), vec![("he".into(), "rtl".into())]);
        });
    }

    #[test]
    fn upgrading_v6_retains_languages_content_and_original_migration_checksums() {
        tauri::async_runtime::block_on(async {
            let pool = SqlitePool::connect("sqlite::memory:").await.unwrap();
            migrator(6).await.run(&pool).await.unwrap();
            let checksums = sqlx::query_as::<_, (i64, Vec<u8>)>("SELECT version,checksum FROM _sqlx_migrations ORDER BY version").fetch_all(&pool).await.unwrap();
            sqlx::raw_sql("INSERT INTO cards(id,source_language,target_language,source_text,created_at,updated_at,tags_json) VALUES ('word','zh','ru','字','old','old','[\"урок_1\"]');
                INSERT INTO drill_phrases(id,source_language,text,created_at,updated_at) VALUES ('phrase','en','A phrase.','old','old');").execute(&pool).await.unwrap();
            migrator(7).await.run(&pool).await.unwrap();
            assert_eq!(sqlx::query_scalar::<_, i64>("SELECT count(*) FROM study_languages").fetch_one(&pool).await.unwrap(), 2);
            assert_eq!(sqlx::query_as::<_, (String, String, String, i64)>("SELECT source_text,created_at,tags_json,revision FROM cards").fetch_one(&pool).await.unwrap(), ("字".into(), "old".into(), "[\"урок_1\"]".into(), 1));
            assert_eq!(sqlx::query_scalar::<_, String>("SELECT text FROM drill_phrases").fetch_one(&pool).await.unwrap(), "A phrase.");
            assert_eq!(sqlx::query_as::<_, (i64, Vec<u8>)>("SELECT version,checksum FROM _sqlx_migrations WHERE version<=6 ORDER BY version").fetch_all(&pool).await.unwrap(), checksums);
        });
    }
}
