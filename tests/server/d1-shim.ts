import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * Adaptador liviano de D1Database sobre `node:sqlite` para tests de integración en Node 24.
 * Ejecuta las migraciones SQL reales generadas por Drizzle con FOREIGN KEYS activadas
 * y soporta `batch()` dentro de una transacción atómica.
 */
export function createTestD1(): { db: D1Database; sqlite: DatabaseSync } {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec('PRAGMA foreign_keys = ON;');

  const migrationsDir = join(process.cwd(), 'src', 'db', 'migrations');
  const sqlFiles = readdirSync(migrationsDir)
    .filter((f) => f.endsWith('.sql'))
    .sort();

  for (const file of sqlFiles) {
    const content = readFileSync(join(migrationsDir, file), 'utf-8');
    const statements = content
      .split('--> statement-breakpoint')
      .map((s) => s.trim())
      .filter(Boolean);
    for (const stmt of statements) {
      sqlite.exec(stmt);
    }
  }

  class ShimStatement {
    constructor(
      private readonly sqlStr: string,
      private readonly bound: SQLInputValue[] = [],
    ) {}

    bind(...values: unknown[]) {
      const normalized = values.map((v) => {
        if (v === undefined) return null;
        if (typeof v === 'boolean') return v ? 1 : 0;
        return v as SQLInputValue;
      });
      return new ShimStatement(this.sqlStr, normalized);
    }

    private execAll() {
      const stmt = sqlite.prepare(this.sqlStr);
      if (stmt.columns().length > 0) {
        const rows = stmt.all(...this.bound);
        return {
          results: rows,
          success: true,
          meta: { changes: 0, last_row_id: 0 },
        };
      }
      const res = stmt.run(...this.bound);
      return {
        results: [],
        success: true,
        meta: {
          changes: Number(res.changes),
          last_row_id: Number(res.lastInsertRowid),
        },
      };
    }

    async all() {
      return this.execAll();
    }

    async run() {
      return this.execAll();
    }

    async first(colName?: string) {
      const res = this.execAll();
      const row = res.results[0] as Record<string, unknown> | undefined;
      if (!row) return null;
      return colName ? row[colName] : row;
    }

    async raw(options?: { columnNames?: boolean }) {
      const stmt = sqlite.prepare(this.sqlStr);
      const cols = stmt.columns().map((c) => c.name);
      const rows = stmt.all(...this.bound) as Record<string, unknown>[];
      const matrix = rows.map((r) => cols.map((c) => r[c]));
      return options?.columnNames ? [cols, ...matrix] : matrix;
    }

    _executeSync() {
      return this.execAll();
    }
  }

  const d1 = {
    prepare(query: string) {
      return new ShimStatement(query);
    },
    async batch(statements: ShimStatement[]) {
      sqlite.exec('BEGIN');
      try {
        const results = statements.map((s) => s._executeSync());
        sqlite.exec('COMMIT');
        return results;
      } catch (err) {
        sqlite.exec('ROLLBACK');
        throw err;
      }
    },
    async exec(query: string) {
      sqlite.exec(query);
      return { count: 1, duration: 0 };
    },
    async dump() {
      return new ArrayBuffer(0);
    },
  };

  return { db: d1 as unknown as D1Database, sqlite };
}
