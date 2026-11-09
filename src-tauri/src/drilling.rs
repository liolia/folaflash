use serde::{Deserialize, Serialize};
use sqlx::{Row, SqlitePool};
use tauri::{Emitter, Manager};

type Result<T> = std::result::Result<T, String>;
fn err(e: impl std::fmt::Display) -> String { e.to_string() }

#[derive(Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Phrase {
    id: String, language: String, text: String, topic: String, grammar: String,
    translation: String, reading: String, note: String,
    created_at: String, updated_at: String, deleted_at: Option<String>, revision: i64,
}
#[derive(Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
struct Options { language_name: String, writing_direction: String, display: String }
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct View {
    id: String, language: String, language_name: String, writing_direction: String, display: String,
    phrases: Vec<Phrase>, state: String, created_at: String, finished_at: Option<String>,
}

async fn view(pool: &SqlitePool) -> Result<Option<View>> {
    let row = sqlx::query("SELECT * FROM drill_sessions WHERE deleted_at IS NULL ORDER BY rowid DESC LIMIT 1")
        .fetch_optional(pool).await.map_err(err)?;
    row.map(|row| {
        let options: Options = serde_json::from_str(row.get("options_json")).map_err(err)?;
        Ok(View { id: row.get("id"), language: row.get("source_language"), language_name: options.language_name,
            writing_direction: options.writing_direction, display: options.display,
            phrases: serde_json::from_str(row.get("queue_json")).map_err(err)?,
            state: row.get("state"), created_at: row.get("created_at"), finished_at: row.get("finished_at") })
    }).transpose()
}

async fn start(pool: &SqlitePool, language: &str, phrase_ids: Vec<String>, display: &str) -> Result<View> {
    if let Some(current) = view(pool).await? { if current.state == "active" { return Ok(current); } }
    if phrase_ids.is_empty() || phrase_ids.len() > 10 || !["single", "all"].contains(&display)
        || phrase_ids.iter().collect::<std::collections::HashSet<_>>().len() != phrase_ids.len() {
        return Err("Invalid drill configuration".into());
    }
    let mut tx = pool.begin().await.map_err(err)?;
    if sqlx::query_scalar::<_, i64>("SELECT COUNT(*) FROM practice_sessions WHERE state = 'active' AND deleted_at IS NULL")
        .fetch_one(&mut *tx).await.map_err(err)? > 0 { return Err("Finish the vocabulary session first".into()); }
    let language_row = sqlx::query("SELECT name, direction FROM study_languages WHERE code = $1 AND deleted_at IS NULL")
        .bind(language).fetch_optional(&mut *tx).await.map_err(err)?.ok_or("Language unavailable")?;
    let options = Options { language_name: language_row.get("name"), writing_direction: language_row.get("direction"), display: display.into() };
    let mut phrases = vec![];
    for id in phrase_ids {
        let row = sqlx::query("SELECT * FROM drill_phrases WHERE id = $1 AND source_language = $2 AND deleted_at IS NULL")
            .bind(id).bind(language).fetch_optional(&mut *tx).await.map_err(err)?.ok_or("Phrase unavailable")?;
        phrases.push(Phrase { id: row.get("id"), language: row.get("source_language"), text: row.get("text"),
            topic: row.get("topic"), grammar: row.get("grammar_section"), translation: row.get("translation"), reading: row.get("reading"), note: row.get("note"),
            created_at: row.get("created_at"), updated_at: row.get("updated_at"), deleted_at: None, revision: row.get("revision") });
    }
    sqlx::query("INSERT INTO drill_sessions (id, source_language, options_json, queue_json, created_at, updated_at)
        VALUES ($1, $2, $3, $4, strftime('%Y-%m-%dT%H:%M:%fZ','now'), strftime('%Y-%m-%dT%H:%M:%fZ','now'))")
        .bind(uuid::Uuid::new_v4().to_string()).bind(language).bind(serde_json::to_string(&options).map_err(err)?)
        .bind(serde_json::to_string(&phrases).map_err(err)?).execute(&mut *tx).await.map_err(err)?;
    tx.commit().await.map_err(err)?;
    view(pool).await?.ok_or("Session unavailable".into())
}

pub async fn end_pool(pool: &SqlitePool, completed: bool, id: Option<&str>) -> Result<()> {
    if completed && id.is_none() { return Err("Session ID required".into()); }
    sqlx::query("UPDATE drill_sessions SET state = $1, finished_at = strftime('%Y-%m-%dT%H:%M:%fZ','now'),
        updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now'), revision = revision + 1
        WHERE state = 'active' AND deleted_at IS NULL AND ($2 IS NULL OR id = $2)")
        .bind(if completed { "completed" } else { "interrupted" }).bind(id).execute(pool).await.map_err(err)?;
    Ok(())
}

#[tauri::command]
pub async fn latest_drill(app: tauri::AppHandle) -> Result<Option<View>> { view(&super::storage::database(&app).await?).await }
#[tauri::command]
pub async fn start_drill(app: tauri::AppHandle, language: String, phrase_ids: Vec<String>, display: String) -> Result<View> {
    let coordinator = app.state::<super::practice::Coordinator>();
    let _guard = coordinator.lock.lock().await;
    if coordinator.exit_requested.load(std::sync::atomic::Ordering::Acquire) { return Err("App is closing".into()); }
    let result = start(&super::storage::database(&app).await?, &language, phrase_ids, &display).await?;
    let _ = app.emit("drilling-updated", ());
    Ok(result)
}
#[tauri::command]
pub async fn open_drill(app: tauri::AppHandle) -> Result<()> {
    let window = app.get_webview_window("drilling").ok_or("Window unavailable")?;
    window.unminimize().map_err(err)?; window.show().map_err(err)?; window.set_focus().map_err(err)
}
#[tauri::command]
pub async fn close_drill(app: tauri::AppHandle, completed: bool, session_id: Option<String>) -> Result<()> {
    let coordinator = app.state::<super::practice::Coordinator>();
    let _guard = coordinator.lock.lock().await;
    end_pool(&super::storage::database(&app).await?, completed, session_id.as_deref()).await?;
    let _ = app.emit("drilling-updated", ());
    app.get_webview_window("drilling").ok_or("Window unavailable")?.hide().map_err(err)
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn drill_snapshots_are_isolated_durable_and_never_grade_vocabulary() {
        tauri::async_runtime::block_on(async {
            let pool = sqlx::sqlite::SqlitePoolOptions::new().max_connections(1).connect("sqlite::memory:").await.unwrap();
            for sql in [include_str!("../migrations/001_initial.sql"), include_str!("../migrations/002_library.sql"),
                include_str!("../migrations/003_parts_of_speech.sql"), include_str!("../migrations/004_practice.sql"), include_str!("../migrations/005_drilling.sql")] {
                sqlx::raw_sql(sql).execute(&pool).await.unwrap();
            }
            sqlx::raw_sql("INSERT INTO drill_phrases (id, source_language, text, created_at, updated_at) VALUES
                ('a','en','She works here.','1','1'), ('b','en','They work here.','1','1'), ('z','zh','你好。','1','1');").execute(&pool).await.unwrap();
            assert!(start(&pool,"en",vec!["z".into()],"single").await.is_err());
            assert!(start(&pool,"en",vec!["a".into(),"a".into()],"single").await.is_err());
            let first = start(&pool,"en",vec!["a".into(),"b".into()],"single").await.unwrap();
            assert_eq!(start(&pool,"zh",vec!["z".into()],"all").await.unwrap().id, first.id);
            sqlx::query("UPDATE drill_phrases SET text = 'Changed' WHERE id = 'a'").execute(&pool).await.unwrap();
            assert_eq!(view(&pool).await.unwrap().unwrap().phrases[0].text,"She works here.");
            end_pool(&pool,true,Some("stale-id")).await.unwrap();
            assert_eq!(view(&pool).await.unwrap().unwrap().state,"active");
            end_pool(&pool,true,Some(&first.id)).await.unwrap();
            end_pool(&pool,false,None).await.unwrap();
            assert_eq!(view(&pool).await.unwrap().unwrap().state,"completed");
            assert_eq!(sqlx::query_scalar::<_,i64>("SELECT COUNT(*) FROM answers").fetch_one(&pool).await.unwrap(),0);
            sqlx::query("INSERT INTO practice_sessions (id, options_json, planned_count, created_at, updated_at) VALUES ('word-session','{}',1,'1','1')").execute(&pool).await.unwrap();
            assert!(start(&pool,"zh",vec!["z".into()],"all").await.is_err());
            sqlx::query("UPDATE practice_sessions SET state = 'interrupted'").execute(&pool).await.unwrap();
            let next = start(&pool,"zh",vec!["z".into()],"all").await.unwrap();
            assert_ne!(first.id,next.id);
            end_pool(&pool,false,None).await.unwrap();
            assert_eq!(view(&pool).await.unwrap().unwrap().state,"interrupted");
        });
    }
}
