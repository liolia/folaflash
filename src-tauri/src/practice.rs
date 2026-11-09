use serde::{Deserialize, Serialize};
use sqlx::{Row, SqlitePool};
use std::collections::HashSet;
use std::sync::atomic::AtomicBool;
use tauri::{Emitter, Manager};

type Result<T> = std::result::Result<T, String>;
fn error(value: impl std::fmt::Display) -> String { value.to_string() }

#[derive(Default)]
pub struct Coordinator {
    pub lock: tokio::sync::Mutex<()>,
    pub exit_requested: AtomicBool,
    pub ready_to_exit: AtomicBool,
}

#[derive(Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Options {
    language: String,
    language_name: String,
    writing_direction: String,
    direction: String,
    size: usize,
    show_images: bool,
    chinese_prompt: String,
}

#[derive(Clone, Deserialize, Serialize)]
pub struct AcceptedAnswer { text: String, kind: String }

#[derive(Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Item {
    card_id: String,
    prompt: String,
    source_text: String,
    reading: String,
    translations: Vec<String>,
    accepted_answers: Vec<AcceptedAnswer>,
    has_image: bool,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct View {
    id: String,
    options: Options,
    items: Vec<Item>,
    planned_count: i64,
    answered_count: i64,
    correct: i64,
    skipped: i64,
    state: String,
    created_at: String,
    finished_at: Option<String>,
}

async fn view(pool: &SqlitePool, id: Option<&str>) -> Result<Option<View>> {
    let row = sqlx::query("SELECT id, options_json, queue_json, planned_count, state, created_at, finished_at,
        (SELECT COUNT(*) FROM answers WHERE session_id = s.id AND deleted_at IS NULL) AS answered_count,
        (SELECT COUNT(*) FROM answers WHERE session_id = s.id AND outcome = 'correct' AND deleted_at IS NULL) AS correct,
        (SELECT COUNT(*) FROM answers WHERE session_id = s.id AND outcome = 'skipped' AND deleted_at IS NULL) AS skipped
        FROM practice_sessions s WHERE deleted_at IS NULL AND ($1 IS NULL OR id = $1) ORDER BY rowid DESC LIMIT 1")
        .bind(id).fetch_optional(pool).await.map_err(error)?;
    row.map(|row| Ok(View {
        id: row.get("id"),
        options: serde_json::from_str(row.get::<&str, _>("options_json")).map_err(error)?,
        items: serde_json::from_str(row.get::<&str, _>("queue_json")).map_err(error)?,
        planned_count: row.get("planned_count"), answered_count: row.get("answered_count"),
        correct: row.get("correct"), skipped: row.get("skipped"), state: row.get("state"),
        created_at: row.get("created_at"), finished_at: row.get("finished_at"),
    })).transpose()
}

async fn start(pool: &SqlitePool, id: &str, options: Options, items: Vec<Item>) -> Result<View> {
    if let Some(active) = sqlx::query_scalar::<_, String>("SELECT id FROM practice_sessions WHERE state = 'active' AND deleted_at IS NULL LIMIT 1")
        .fetch_optional(pool).await.map_err(error)? {
        return view(pool, Some(&active)).await?.ok_or("Session unavailable".into());
    }
    let unique: HashSet<_> = items.iter().map(|item| &item.card_id).collect();
    if id.is_empty() || id.len() > 100 || options.size == 0 || options.size > 200 || items.is_empty()
        || items.len() > options.size || unique.len() != items.len()
        || !["to-native", "to-foreign"].contains(&options.direction.as_str())
        || !["ltr", "rtl"].contains(&options.writing_direction.as_str())
        || !["pinyin", "characters", "both"].contains(&options.chinese_prompt.as_str())
        || items.iter().any(|item| item.prompt.trim().is_empty() || item.accepted_answers.is_empty()
            || item.accepted_answers.iter().any(|answer| answer.text.trim().is_empty() || !["text", "pinyin"].contains(&answer.kind.as_str()))) {
        return Err("Invalid practice configuration".into());
    }
    let serialized = serde_json::to_string(&items).map_err(error)?;
    if serialized.len() > 8 * 1024 * 1024 { return Err("Session is too large".into()); }
    let mut tx = pool.begin().await.map_err(error)?;
    for item in &items {
        let exists = sqlx::query_scalar::<_, i64>("SELECT COUNT(*) FROM cards WHERE id = $1 AND source_language = $2 AND deleted_at IS NULL")
            .bind(&item.card_id).bind(&options.language).fetch_one(&mut *tx).await.map_err(error)?;
        if exists != 1 { return Err("Library changed; select the cards again".into()); }
    }
    sqlx::query("INSERT INTO practice_sessions (id, options_json, queue_json, planned_count, created_at, updated_at)
        VALUES ($1, $2, $3, $4, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'), strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))")
        .bind(id).bind(serde_json::to_string(&options).map_err(error)?).bind(serialized).bind(items.len() as i64)
        .execute(&mut *tx).await.map_err(error)?;
    tx.commit().await.map_err(error)?;
    view(pool, Some(id)).await?.ok_or("Session unavailable".into())
}

async fn answer(pool: &SqlitePool, session_id: &str, card_id: &str, outcome: &str) -> Result<View> {
    if !["correct", "skipped"].contains(&outcome) { return Err("Invalid outcome".into()); }
    let current = view(pool, Some(session_id)).await?.ok_or("Session unavailable")?;
    let existing = sqlx::query_scalar::<_, String>("SELECT outcome FROM answers WHERE session_id = $1 AND card_id = $2")
        .bind(session_id).bind(card_id).fetch_optional(pool).await.map_err(error)?;
    if let Some(previous) = existing {
        if previous == outcome { return Ok(current); }
        return Err("Card already answered".into());
    }
    if current.state != "active" || current.items.get(current.answered_count as usize).map(|item| item.card_id.as_str()) != Some(card_id) {
        return Err("This question is no longer active".into());
    }
    let mut tx = pool.begin().await.map_err(error)?;
    sqlx::query("INSERT INTO answers (id, session_id, card_id, direction, outcome, created_at, updated_at)
        VALUES ($1, $2, $3, $4, $5, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'), strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))")
        .bind(uuid::Uuid::new_v4().to_string()).bind(session_id).bind(card_id).bind(&current.options.direction).bind(outcome)
        .execute(&mut *tx).await.map_err(error)?;
    if outcome == "skipped" {
        sqlx::query("UPDATE cards SET status = 'learning', updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now'), revision = revision + 1
            WHERE id = $1 AND status = 'known' AND deleted_at IS NULL")
            .bind(card_id).execute(&mut *tx).await.map_err(error)?;
    }
    let completed = current.answered_count + 1 >= current.planned_count;
    sqlx::query("UPDATE practice_sessions SET state = $1,
        finished_at = CASE WHEN $2 THEN strftime('%Y-%m-%dT%H:%M:%fZ', 'now') ELSE NULL END,
        updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now'), revision = revision + 1 WHERE id = $3")
        .bind(if completed { "completed" } else { "active" }).bind(completed).bind(session_id)
        .execute(&mut *tx).await.map_err(error)?;
    tx.commit().await.map_err(error)?;
    view(pool, Some(session_id)).await?.ok_or("Session unavailable".into())
}

pub async fn interrupt_pool(pool: &SqlitePool) -> Result<()> {
    sqlx::query("UPDATE practice_sessions SET state = 'interrupted', finished_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now'),
        updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now'), revision = revision + 1
        WHERE state = 'active' AND deleted_at IS NULL")
        .execute(pool).await.map_err(error)?;
    Ok(())
}

pub async fn interrupt_all(app: &tauri::AppHandle) -> Result<()> {
    let coordinator = app.state::<Coordinator>();
    let _guard = coordinator.lock.lock().await;
    let pool = super::storage::database(app).await?;
    interrupt_pool(&pool).await?;
    super::drilling::end_pool(&pool, false, None).await?;
    let _ = app.emit("drilling-updated", ());
    let _ = app.emit("practice-updated", ());
    Ok(())
}

pub async fn interrupt_words(app: &tauri::AppHandle) -> Result<()> {
    let coordinator = app.state::<Coordinator>();
    let _guard = coordinator.lock.lock().await;
    interrupt_pool(&super::storage::database(app).await?).await?;
    let _ = app.emit("practice-updated", ());
    Ok(())
}

#[tauri::command]
pub async fn latest_practice(app: tauri::AppHandle) -> Result<Option<View>> {
    view(&super::storage::database(&app).await?, None).await
}

#[tauri::command]
pub async fn start_practice(app: tauri::AppHandle, id: String, options: Options, items: Vec<Item>) -> Result<View> {
    let coordinator = app.state::<Coordinator>();
    let _guard = coordinator.lock.lock().await;
    if coordinator.exit_requested.load(std::sync::atomic::Ordering::Acquire) { return Err("App is closing".into()); }
    let pool = super::storage::database(&app).await?;
    if sqlx::query_scalar::<_, i64>("SELECT COUNT(*) FROM drill_sessions WHERE state = 'active' AND deleted_at IS NULL")
        .fetch_one(&pool).await.map_err(error)? > 0 { return Err("Finish the drilling session first".into()); }
    let result = start(&super::storage::database(&app).await?, &id, options, items).await?;
    let _ = app.emit("practice-updated", ());
    Ok(result)
}

#[tauri::command]
pub async fn record_practice_answer(app: tauri::AppHandle, session_id: String, card_id: String, outcome: String) -> Result<View> {
    let coordinator = app.state::<Coordinator>();
    let _guard = coordinator.lock.lock().await;
    let result = answer(&super::storage::database(&app).await?, &session_id, &card_id, &outcome).await?;
    let _ = app.emit("practice-updated", ());
    Ok(result)
}

#[cfg(test)]
mod tests {
    use super::*;

    async fn fixture() -> SqlitePool {
        let pool = sqlx::sqlite::SqlitePoolOptions::new().max_connections(1).connect("sqlite::memory:").await.unwrap();
        sqlx::raw_sql(include_str!("../migrations/001_initial.sql")).execute(&pool).await.unwrap();
        sqlx::raw_sql(include_str!("../migrations/004_practice.sql")).execute(&pool).await.unwrap();
        for id in ["a", "b", "c"] {
            sqlx::query("INSERT INTO cards (id, source_language, target_language, source_text, status, created_at, updated_at) VALUES ($1, 'en', 'ru', $1, 'known', '2026-01-01', '2026-01-01')")
                .bind(id).execute(&pool).await.unwrap();
        }
        pool
    }
    fn options() -> Options {
        Options { language: "en".into(), language_name: "Английский".into(), writing_direction: "ltr".into(), direction: "to-native".into(), size: 20, show_images: false, chinese_prompt: "both".into() }
    }
    fn item(id: &str) -> Item {
        Item { card_id: id.into(), prompt: id.into(), source_text: id.into(), reading: String::new(), translations: vec!["перевод".into()],
            accepted_answers: vec![AcceptedAnswer { text: "перевод".into(), kind: "text".into() }], has_image: false }
    }
    #[test]
    fn final_outcomes_are_durable_idempotent_and_demote_known_words() {
        tauri::async_runtime::block_on(async {
            let pool = fixture().await;
            start(&pool, "session", options(), vec![item("a"), item("b")]).await.unwrap();
            let current = answer(&pool, "session", "a", "correct").await.unwrap();
            assert_eq!(current.answered_count, 1);
            assert_eq!(answer(&pool, "session", "a", "correct").await.unwrap().answered_count, 1);
            assert!(answer(&pool, "session", "a", "skipped").await.is_err());
            assert!(answer(&pool, "session", "b", "wrong-attempt").await.is_err());
            let result = answer(&pool, "session", "b", "skipped").await.unwrap();
            assert_eq!((result.correct, result.skipped, result.state.as_str()), (1, 1, "completed"));
            assert_eq!(sqlx::query_scalar::<_, String>("SELECT status FROM cards WHERE id = 'b'").fetch_one(&pool).await.unwrap(), "learning");
            interrupt_pool(&pool).await.unwrap();
            assert_eq!(view(&pool, None).await.unwrap().unwrap().state, "completed");
        });
    }
    #[test]
    fn interruption_keeps_only_finished_answers_and_a_new_start_resumes_active_work() {
        tauri::async_runtime::block_on(async {
            let pool = fixture().await;
            start(&pool, "first", options(), vec![item("a"), item("b"), item("c")]).await.unwrap();
            assert_eq!(start(&pool, "second", options(), vec![item("c")]).await.unwrap().id, "first");
            assert!(answer(&pool, "first", "b", "correct").await.is_err());
            answer(&pool, "first", "a", "correct").await.unwrap();
            interrupt_pool(&pool).await.unwrap();
            let result = view(&pool, Some("first")).await.unwrap().unwrap();
            assert_eq!((result.answered_count, result.skipped, result.state.as_str()), (1, 0, "interrupted"));
            assert!(answer(&pool, "first", "b", "correct").await.is_err());
            assert_eq!(start(&pool, "second", options(), vec![item("c")]).await.unwrap().id, "second");
        });
    }
    #[test]
    fn duplicate_cards_and_deleted_cards_never_start_a_session() {
        tauri::async_runtime::block_on(async {
            let pool = fixture().await;
            assert!(start(&pool, "duplicate", options(), vec![item("a"), item("a")]).await.is_err());
            sqlx::query("UPDATE cards SET deleted_at = '2026-01-01' WHERE id = 'b'").execute(&pool).await.unwrap();
            assert!(start(&pool, "deleted", options(), vec![item("b")]).await.is_err());
            assert!(view(&pool, None).await.unwrap().is_none());
        });
    }
}
