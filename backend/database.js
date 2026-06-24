import { createClient } from "@libsql/client";
import Database from "better-sqlite3";
import path from "path";
import { fileURLToPath } from "url";
import dotenv from "dotenv";
dotenv.config();

const __dirname = path.dirname(fileURLToPath(import.meta.url));

let db;

const createTablesSQL = `
  CREATE TABLE IF NOT EXISTS conversations (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS messages (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    conversation_id INTEGER NOT NULL,
    role TEXT CHECK(role IN ('user', 'assistant')) NOT NULL,
    content TEXT NOT NULL,
    timestamp DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (conversation_id) REFERENCES conversations(id) ON DELETE CASCADE
  );

  CREATE INDEX IF NOT EXISTS idx_messages_conversation_id ON messages(conversation_id);

  CREATE TRIGGER IF NOT EXISTS update_conversation_timestamp
  AFTER INSERT ON messages
  BEGIN
    UPDATE conversations SET updated_at = CURRENT_TIMESTAMP WHERE id = NEW.conversation_id;
  END;
`;

if (process.env.TURSO_DATABASE_URL) {
  const turso = createClient({
    url: process.env.TURSO_DATABASE_URL,
    authToken: process.env.TURSO_AUTH_TOKEN,
  });

  db = {
    execute: (sql, params) => turso.execute(sql, params),
  };

  const initDb = async () => {
    for (const stmt of createTablesSQL.split(";").filter(Boolean)) {
      try {
        await turso.execute(stmt);
      } catch (e) {
      }
    }
  };

  initDb().catch(console.error);
} else {
  const sqlite = new Database(path.join(__dirname, "chat.db"));
  sqlite.pragma("foreign_keys = ON");
  sqlite.exec(createTablesSQL);

  db = {
    execute: (sql, params) => {
      const trimmed = sql.trim().toUpperCase();
      const isSelect = trimmed.startsWith("SELECT") || trimmed.startsWith("WITH");
      const isReturning = trimmed.startsWith("INSERT") && sql.toUpperCase().includes("RETURNING");

      const stmt = sqlite.prepare(sql);

      if (isSelect || isReturning) {
        const rows = params ? stmt.all(...params) : stmt.all();
        return { rows };
      }

      const result = params ? stmt.run(...params) : stmt.run();
      return {
        lastInsertRowid: result.lastInsertRowid,
        rowsAffected: result.changes,
        rows: [],
      };
    },
  };
}

export default db;
