import initSqlJs from 'sql.js';
import { Pool } from 'pg';
import { AsyncLocalStorage } from 'node:async_hooks';
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, unlinkSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export type SqlJsDb = import('sql.js').Database;

// Pedidos do painel admin rodam dentro deste contexto e usam um pool próprio e
// pequeno. Ao abrir, o painel dispara ~20 relatórios pesados de uma vez; no
// pool único (padrão de 10 conexões) eles ocupavam tudo por até 30 s e os
// pedidos dos usuários (feed, chat, notificações) ficavam na fila (15/10/2026).
export const contextoAdmin = new AsyncLocalStorage<true>();
const CONEXOES_USUARIOS = 30;
const CONEXOES_ADMIN = 4;

export type DbMode = 'sqljs' | 'pg';

export type DbHandle = {
  mode: DbMode;
  exec: (sql: string) => Promise<void>;
  queryAll: (sql: string, params?: unknown[]) => Promise<any[]>;
  queryOne: (sql: string, params?: unknown[]) => Promise<any | null>;
  run: (sql: string, params?: unknown[]) => Promise<void>;
  persist: () => Promise<void>;
  close: () => Promise<void>;
};

export async function queryAll(db: DbHandle, sql: string, params: unknown[] = []) {
  return db.queryAll(sql, params);
}

export async function queryOne(db: DbHandle, sql: string, params: unknown[] = []) {
  return db.queryOne(sql, params);
}

export async function run(db: DbHandle, sql: string, params: unknown[] = []) {
  await db.run(sql, params);
}

function ensureDir(filePath: string) {
  mkdirSync(path.dirname(filePath), { recursive: true });
}

function nowIso() {
  return new Date().toISOString();
}

function locateSqlJsDistFile(file: string) {
  const __filename = fileURLToPath(import.meta.url);
  const __dirname = path.dirname(__filename);
  return path.join(__dirname, '..', 'node_modules', 'sql.js', 'dist', file);
}

function absolutePath(p: string) {
  return path.isAbsolute(p) ? p : path.join(process.cwd(), p);
}

function sqljsQueryAll(db: SqlJsDb, sql: string, params: unknown[] = []) {
  const stmt = db.prepare(sql);
  try {
    stmt.bind(params as any);
    const rows: any[] = [];
    while (stmt.step()) {
      rows.push(stmt.getAsObject());
    }
    return rows;
  } finally {
    stmt.free();
  }
}

function sqljsQueryOne(db: SqlJsDb, sql: string, params: unknown[] = []) {
  const rows = sqljsQueryAll(db, sql, params);
  return rows.length > 0 ? rows[0] : null;
}

function sqljsRun(db: SqlJsDb, sql: string, params: unknown[] = []) {
  db.run(sql, params as any);
}

// O schema Postgres usa INTEGER (0/1) para todos os campos booleanos — não há
// colunas boolean reais. O driver `pg` não converte boolean JS automaticamente
// (envia a string 'false'/'true', que quebra colunas INTEGER). Coerce aqui para
// evitar crashes em qualquer query que passe boolean como parâmetro.
function toPgParams(params: unknown[]): unknown[] {
  return params.map((p) => (typeof p === 'boolean' ? (p ? 1 : 0) : p));
}

function toPgSql(sql: string) {
  // SQLite-specific syntax → PostgreSQL equivalents

  // INSERT OR IGNORE INTO → INSERT INTO ... ON CONFLICT DO NOTHING
  let conflictSuffix = '';
  if (/INSERT\s+OR\s+IGNORE\s+INTO/i.test(sql)) {
    sql = sql.replace(/INSERT\s+OR\s+IGNORE\s+INTO/i, 'INSERT INTO');
    conflictSuffix = ' ON CONFLICT DO NOTHING';
  }

  // GROUP_CONCAT(expr, sep) → STRING_AGG(expr, sep)
  sql = sql.replace(/GROUP_CONCAT\s*\(/gi, 'STRING_AGG(');

  let out = '';
  let idx = 1;
  let inSingle = false;
  let inDouble = false;
  for (let i = 0; i < sql.length; i++) {
    const ch = sql[i];
    if (ch === "'" && !inDouble) {
      const prev = i > 0 ? sql[i - 1] : '';
      if (prev !== '\\') inSingle = !inSingle;
      out += ch;
      continue;
    }
    if (ch === '"' && !inSingle) {
      const prev = i > 0 ? sql[i - 1] : '';
      if (prev !== '\\') inDouble = !inDouble;
      out += ch;
      continue;
    }
    if (!inSingle && !inDouble && ch === '?') {
      out += `$${idx++}`;
      continue;
    }
    out += ch;
  }
  return out + conflictSuffix;
}

async function applyPgMigrations(options: { pool: Pool; migrationsDir: string }) {
  await options.pool.query('CREATE TABLE IF NOT EXISTS _migrations (id TEXT PRIMARY KEY, applied_at TEXT NOT NULL)');
  const appliedRows = await options.pool.query('SELECT id FROM _migrations');
  const applied = new Set(appliedRows.rows.map((r: any) => String(r.id)));
  const migrationFiles = readdirSync(options.migrationsDir)
    .filter((f) => f.endsWith('.sql'))
    .sort((a, b) => a.localeCompare(b));
  for (const file of migrationFiles) {
    if (applied.has(file)) continue;
    const sql = readFileSync(path.join(options.migrationsDir, file), 'utf-8');
    await options.pool.query(sql);
    await options.pool.query('INSERT INTO _migrations (id, applied_at) VALUES ($1, $2)', [file, nowIso()]);
  }
}

async function tryInitPostgres(databaseUrl: string, migrationsDir: string): Promise<DbHandle | null> {
  const MAX_ATTEMPTS = 10;
  const RETRY_DELAY_MS = 3000;

  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    try {
      const poolUsuarios = new Pool({ connectionString: databaseUrl, max: CONEXOES_USUARIOS });
      // 08/12/2026: relatório do admin sobre 8 milhões de visitas abria 2–3
      // "parallel workers" por consulta e tomava as 8 CPUs do banco (site lento
      // para todo mundo). No pool do admin cada consulta usa no máximo 1 CPU.
      const poolAdmin = new Pool({
        connectionString: databaseUrl,
        max: CONEXOES_ADMIN,
        options: '-c max_parallel_workers_per_gather=0 -c jit=off',
      });
      const pool = () => (contextoAdmin.getStore() ? poolAdmin : poolUsuarios);
      await poolUsuarios.query('SELECT 1');
      await applyPgMigrations({ pool: poolUsuarios, migrationsDir });
      console.log(`[db] PostgreSQL connected and migrations applied (attempt ${attempt})`);
      return {
        mode: 'pg',
        exec: async (sql: string) => {
          await pool().query(sql);
        },
        queryAll: async (sql: string, params: unknown[] = []) => {
          const r = await pool().query(toPgSql(sql), toPgParams(params) as any);
          return r.rows;
        },
        queryOne: async (sql: string, params: unknown[] = []) => {
          const r = await pool().query(toPgSql(sql), toPgParams(params) as any);
          return r.rows.length > 0 ? r.rows[0] : null;
        },
        run: async (sql: string, params: unknown[] = []) => {
          await pool().query(toPgSql(sql), toPgParams(params) as any);
        },
        persist: async () => {},
        close: async () => {
          await Promise.all([poolUsuarios.end(), poolAdmin.end()]);
        },
      };
    } catch (err) {
      if (attempt < MAX_ATTEMPTS) {
        console.warn(`[db] PostgreSQL not ready (attempt ${attempt}/${MAX_ATTEMPTS}), retrying in ${RETRY_DELAY_MS}ms...`, (err as Error).message);
        await new Promise((resolve) => setTimeout(resolve, RETRY_DELAY_MS));
      } else {
        console.error('[db] Failed to connect to PostgreSQL after all attempts:', err);
      }
    }
  }
  return null;
}

export async function initDb(options: {
  databaseFile: string;
  migrationsDir: string;
  databaseUrl?: string;
  pgMigrationsDir?: string;
}): Promise<DbHandle> {
  const databaseUrl = options.databaseUrl;
  if (databaseUrl) {
    const migrationsDir = options.pgMigrationsDir ? absolutePath(options.pgMigrationsDir) : absolutePath(options.migrationsDir);
    const pgDb = await tryInitPostgres(databaseUrl, migrationsDir);
    if (pgDb) return pgDb;
    console.warn('[db] PostgreSQL unavailable — falling back to SQLite (data will not persist to PG)');
  }

  const SQL = await initSqlJs({
    locateFile: (file: string) => locateSqlJsDistFile(file),
  });

  const dbFile = absolutePath(options.databaseFile);
  ensureDir(dbFile);

  const db = existsSync(dbFile) ? new SQL.Database(new Uint8Array(readFileSync(dbFile))) : new SQL.Database();
  db.exec('PRAGMA foreign_keys = ON;');

  // Só no SQLite (dev e testes); produção usa Postgres e não passa por aqui.
  //
  // No Windows a troca do arquivo falhava de forma intermitente com UNKNOWN
  // (-4094): antivírus/indexação segurando o banco por um instante fazia o
  // rename falhar, e o plano B reabria justamente o arquivo travado. E o nome
  // temporário usava só Date.now(), então duas gravações no mesmo milissegundo
  // (chamadas simultâneas) escreviam no MESMO temporário. Nome único e algumas
  // tentativas curtas antes de desistir.
  const persist = async () => {
    const tmp = `${dbFile}.${process.pid}.${Date.now()}.${Math.random().toString(36).slice(2)}.tmp`;
    writeFileSync(tmp, Buffer.from(db.export()));
    for (let tentativa = 0; tentativa < 8; tentativa += 1) {
      try {
        renameSync(tmp, dbFile);
        return;
      } catch {
        await new Promise((r) => setTimeout(r, 25 * (tentativa + 1)));
      }
    }
    try {
      writeFileSync(dbFile, readFileSync(tmp));
    } finally {
      try { unlinkSync(tmp); } catch { /* temporário já sumiu */ }
    }
  };

  sqljsRun(db, 'CREATE TABLE IF NOT EXISTS _migrations (id TEXT PRIMARY KEY, applied_at TEXT NOT NULL)');
  const applied = new Set(sqljsQueryAll(db, 'SELECT id FROM _migrations').map((r) => String(r.id)));
  const migrationFiles = readdirSync(absolutePath(options.migrationsDir))
    .filter((f) => f.endsWith('.sql'))
    .sort((a, b) => a.localeCompare(b));
  for (const file of migrationFiles) {
    if (applied.has(file)) continue;
    const sql = readFileSync(path.join(absolutePath(options.migrationsDir), file), 'utf-8');
    db.exec(sql);
    sqljsRun(db, 'INSERT INTO _migrations (id, applied_at) VALUES (?, ?)', [file, nowIso()]);
    await persist();
  }

  return {
    mode: 'sqljs',
    exec: async (sql: string) => {
      db.exec(sql);
    },
    queryAll: async (sql: string, params: unknown[] = []) => sqljsQueryAll(db, sql, params),
    queryOne: async (sql: string, params: unknown[] = []) => sqljsQueryOne(db, sql, params),
    run: async (sql: string, params: unknown[] = []) => {
      sqljsRun(db, sql, params);
    },
    persist,
    close: async () => {},
  };
}
