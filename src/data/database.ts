import Database from '@tauri-apps/plugin-sql';

export const DATABASE_URL = 'sqlite:mezhdu-delom.db';
let connection: Promise<Database> | undefined;

export function getDatabase(): Promise<Database> {
  connection ??= Database.load(DATABASE_URL).catch((error: unknown) => {
    connection = undefined;
    throw error;
  });
  return connection;
}
