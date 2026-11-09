use sqlx::SqlitePool;
use tauri::{Emitter, Manager};

async fn remove(pool: &SqlitePool, code: &str) -> Result<bool, String> {
    let mut tx = pool.begin().await.map_err(|e| e.to_string())?;
    let deleted = sqlx::query("UPDATE study_languages SET deleted_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now'),
        updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now'), revision = revision + 1
        WHERE code = $1 AND deleted_at IS NULL").bind(code).execute(&mut *tx).await.map_err(|e| e.to_string())?;
    if deleted.rows_affected() != 1 { return Err("Language unavailable".into()); }
    for table in ["translations", "word_forms", "card_assets", "card_parts_of_speech"] {
        let clear_image = if table == "card_assets" { ", image_data = NULL" } else { "" };
        sqlx::query(&format!("UPDATE {table} SET deleted_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now'),
            updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now'), revision = revision + 1{clear_image}
            WHERE deleted_at IS NULL AND card_id IN (SELECT id FROM cards WHERE source_language = $1)"))
            .bind(code).execute(&mut *tx).await.map_err(|e| e.to_string())?;
    }
    sqlx::query("UPDATE cards SET deleted_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now'),
        updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now'), revision = revision + 1
        WHERE source_language = $1 AND deleted_at IS NULL")
        .bind(code).execute(&mut *tx).await.map_err(|e| e.to_string())?;
    sqlx::query("UPDATE drill_phrases SET deleted_at = strftime('%Y-%m-%dT%H:%M:%fZ','now'),
        updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now'), revision = revision + 1 WHERE source_language = $1 AND deleted_at IS NULL")
        .bind(code).execute(&mut *tx).await.map_err(|e| e.to_string())?;
    let drill_interrupted = sqlx::query("UPDATE drill_sessions SET state = 'interrupted', finished_at = strftime('%Y-%m-%dT%H:%M:%fZ','now'),
        updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now'), revision = revision + 1 WHERE source_language = $1 AND state = 'active' AND deleted_at IS NULL")
        .bind(code).execute(&mut *tx).await.map_err(|e| e.to_string())?.rows_affected() > 0;
    let interrupted = sqlx::query("UPDATE practice_sessions SET state = 'interrupted',
        finished_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now'), updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now'), revision = revision + 1
        WHERE state = 'active' AND deleted_at IS NULL AND json_extract(options_json, '$.language') = $1")
        .bind(code).execute(&mut *tx).await.map_err(|e| e.to_string())?.rows_affected() > 0;
    sqlx::query("INSERT INTO settings (key, value, updated_at) VALUES ('activeLanguage',
        COALESCE((SELECT code FROM study_languages WHERE deleted_at IS NULL ORDER BY created_at, rowid LIMIT 1), ''),
        strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at
        WHERE settings.value = $1 OR NOT EXISTS (SELECT 1 FROM study_languages WHERE code = settings.value AND deleted_at IS NULL)")
        .bind(code).execute(&mut *tx).await.map_err(|e| e.to_string())?;
    tx.commit().await.map_err(|e| e.to_string())?;
    Ok(interrupted || drill_interrupted)
}

#[tauri::command]
pub async fn delete_language(app: tauri::AppHandle, code: String) -> Result<(), String> {
    let coordinator = app.state::<super::practice::Coordinator>();
    let _guard = coordinator.lock.lock().await;
    let interrupted = remove(&super::storage::database(&app).await?, &code).await?;
    if interrupted {
        if let Some(window) = app.get_webview_window("practice") { let _ = window.hide(); }
        if let Some(window) = app.get_webview_window("drilling") { let _ = window.hide(); }
    }
    let _ = app.emit("preferences-changed", ());
    let _ = app.emit("practice-updated", ());
    let _ = app.emit("drilling-updated", ());
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn removing_language_deletes_its_library_preserves_history_and_allows_empty_list() {
        tauri::async_runtime::block_on(async {
            let pool = sqlx::sqlite::SqlitePoolOptions::new().max_connections(1).connect("sqlite::memory:").await.unwrap();
            sqlx::raw_sql(include_str!("../migrations/001_initial.sql")).execute(&pool).await.unwrap();
            sqlx::raw_sql(include_str!("../migrations/002_library.sql")).execute(&pool).await.unwrap();
            sqlx::raw_sql(include_str!("../migrations/003_parts_of_speech.sql")).execute(&pool).await.unwrap();
            sqlx::raw_sql(include_str!("../migrations/004_practice.sql")).execute(&pool).await.unwrap();
            sqlx::raw_sql(include_str!("../migrations/005_drilling.sql")).execute(&pool).await.unwrap();
            sqlx::raw_sql("INSERT INTO cards (id, source_language, target_language, source_text, created_at, updated_at) VALUES
                ('a', 'en', 'ru', 'hello', '1', '1'), ('b', 'zh', 'ru', '你好', '1', '1');
                INSERT INTO translations (id, card_id, text, created_at, updated_at) VALUES ('t', 'a', 'привет', '1', '1');
                INSERT INTO word_forms (id, card_id, role, text, created_at, updated_at) VALUES ('f', 'a', 'reading', 'hello', '1', '1');
                INSERT INTO card_parts_of_speech (id, card_id, part_of_speech, created_at, updated_at) VALUES ('p', 'a', 'noun', '1', '1');
                INSERT INTO card_assets (id, card_id, kind, mime_type, image_data, created_at, updated_at) VALUES ('i', 'a', 'image', 'image/jpeg', 'data:image/jpeg;base64,x', '1', '1');
                INSERT INTO practice_sessions (id, options_json, planned_count, created_at, updated_at) VALUES ('s', '{\"language\":\"en\"}', 2, '1', '1');
                INSERT INTO answers (id, session_id, card_id, direction, outcome, created_at, updated_at) VALUES ('r', 's', 'a', 'to-native', 'correct', '1', '1');
                INSERT INTO drill_phrases (id, source_language, text, created_at, updated_at) VALUES ('e','en','I work here.','1','1'),('z','zh','你好。','1','1');
                INSERT INTO drill_sessions (id, source_language, options_json, queue_json, created_at, updated_at) VALUES ('d','en','{}','[]','1','1');
                INSERT INTO settings (key, value, updated_at) VALUES ('activeLanguage', 'en', '1') ON CONFLICT(key) DO UPDATE SET value = excluded.value;").execute(&pool).await.unwrap();
            assert!(remove(&pool, "missing").await.is_err());
            assert!(remove(&pool, "en").await.unwrap());
            for table in ["translations", "word_forms", "card_assets", "card_parts_of_speech"] {
                assert_eq!(sqlx::query_scalar::<_, i64>(&format!("SELECT COUNT(*) FROM {table} WHERE deleted_at IS NULL")).fetch_one(&pool).await.unwrap(), 0);
            }
            assert_eq!(sqlx::query_scalar::<_, i64>("SELECT COUNT(*) FROM answers").fetch_one(&pool).await.unwrap(), 1);
            assert_eq!(sqlx::query_scalar::<_, String>("SELECT source_language FROM drill_phrases WHERE deleted_at IS NULL").fetch_one(&pool).await.unwrap(), "zh");
            assert_eq!(sqlx::query_scalar::<_, String>("SELECT state FROM drill_sessions").fetch_one(&pool).await.unwrap(), "interrupted");
            assert_eq!(sqlx::query_scalar::<_, String>("SELECT state FROM practice_sessions").fetch_one(&pool).await.unwrap(), "interrupted");
            assert_eq!(sqlx::query_scalar::<_, String>("SELECT source_language FROM cards WHERE deleted_at IS NULL").fetch_one(&pool).await.unwrap(), "zh");
            assert_eq!(sqlx::query_scalar::<_, String>("SELECT value FROM settings WHERE key = 'activeLanguage'").fetch_one(&pool).await.unwrap(), "zh");
            assert!(!remove(&pool, "zh").await.unwrap());
            assert_eq!(sqlx::query_scalar::<_, String>("SELECT value FROM settings WHERE key = 'activeLanguage'").fetch_one(&pool).await.unwrap(), "");
            assert_eq!(sqlx::query_scalar::<_, i64>("SELECT COUNT(*) FROM study_languages WHERE deleted_at IS NULL").fetch_one(&pool).await.unwrap(), 0);
        });
    }
}
