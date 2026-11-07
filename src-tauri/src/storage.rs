use serde::Deserialize;
use serde_json::Value;
use sqlx::{Sqlite, SqlitePool, Transaction};
use tauri::Manager;
use tauri_plugin_sql::{DbInstances, DbPool};

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Statement {
    sql: String,
    values: Vec<Value>,
    expected_rows: Option<u64>,
}

async fn apply(pool: &SqlitePool, statements: Vec<Statement>) -> Result<(), String> {
    let mut transaction: Transaction<'_, Sqlite> = pool.begin().await.map_err(|e| e.to_string())?;
    for statement in statements {
        let mut query = sqlx::query(&statement.sql);
        for value in statement.values {
            query = match value {
                Value::Null => query.bind(Option::<String>::None),
                Value::String(value) => query.bind(value),
                Value::Bool(value) => query.bind(value),
                Value::Number(value) if value.is_i64() => query.bind(value.as_i64().unwrap()),
                Value::Number(value) => query.bind(value.as_f64().ok_or("Invalid number")?),
                _ => return Err("Unsupported SQL parameter".into()),
            };
        }
        let result = query.execute(&mut *transaction).await.map_err(|e| e.to_string())?;
        if let Some(expected) = statement.expected_rows {
            if result.rows_affected() != expected {
                return Err("This card has changed. Reopen it before saving.".into());
            }
        }
    }
    transaction.commit().await.map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn execute_transaction(app: tauri::AppHandle, statements: Vec<Statement>) -> Result<(), String> {
    if statements.len() > 10_000 { return Err("Batch is too large".into()); }
    apply(&database(&app).await?, statements).await
}

pub async fn database(app: &tauri::AppHandle) -> Result<SqlitePool, String> {
    // Clone the pool, releasing the plugin lock before starting the transaction.
    let state = app.state::<DbInstances>();
    let instances = state.0.read().await;
    let pool = match instances.get("sqlite:mezhdu-delom.db") {
        Some(DbPool::Sqlite(pool)) => pool.clone(),
        _ => return Err("Local database is unavailable".into()),
    };
    drop(instances);
    Ok(pool)
}

#[tauri::command]
pub async fn check_connection() -> bool {
    // No card data or HTTP request is transmitted. This is only a connectivity
    // probe until a backend exists, not a claim that future services are healthy.
    tauri::async_runtime::spawn_blocking(|| {
        ["1.1.1.1:443", "8.8.8.8:443"].iter().any(|address| {
            let address: std::net::SocketAddr = address.parse().unwrap();
            std::net::TcpStream::connect_timeout(&address, std::time::Duration::from_millis(1400)).is_ok()
        })
    }).await.unwrap_or(false)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_failed_batch_rolls_back_and_conflicting_edits_keep_children() {
        tauri::async_runtime::block_on(async {
            let pool = SqlitePool::connect("sqlite::memory:").await.unwrap();
            sqlx::query("CREATE TABLE cards (id TEXT PRIMARY KEY, revision INTEGER); CREATE TABLE children (card_id TEXT);")
                .execute(&pool).await.unwrap();
            let statement = |sql: &str, expected_rows| Statement { sql: sql.into(), values: vec![], expected_rows };
            let failed = apply(&pool, vec![
                statement("INSERT INTO cards VALUES ('card', 1)", Some(1)),
                statement("INSERT INTO cards VALUES ('card', 1)", Some(1)),
            ]).await;
            assert!(failed.is_err());
            assert_eq!(sqlx::query_scalar::<_, i64>("SELECT COUNT(*) FROM cards").fetch_one(&pool).await.unwrap(), 0);
            apply(&pool, vec![
                statement("INSERT INTO cards VALUES ('card', 2)", Some(1)),
                statement("INSERT INTO children VALUES ('card')", Some(1)),
            ]).await.unwrap();
            assert!(apply(&pool, vec![
                statement("UPDATE cards SET revision = 3 WHERE id = 'card' AND revision = 1", Some(1)),
                statement("DELETE FROM children", None),
            ]).await.is_err());
            assert_eq!(sqlx::query_scalar::<_, i64>("SELECT COUNT(*) FROM children").fetch_one(&pool).await.unwrap(), 1);
        });
    }
}
