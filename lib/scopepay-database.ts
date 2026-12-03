import { neon } from "@neondatabase/serverless";

type DatabaseRow = Record<string, unknown>;
export type QueryResult = { rows: DatabaseRow[]; rowCount: number | null };
export type QueryExecutor = (query: string, values: unknown[]) => Promise<QueryResult>;

/** Compile the application's prepared '?' parameters without touching SQL literals. */
export function postgresParameters(query: string, valueCount: number): string {
  let output = "";
  let index = 0;
  let parameters = 0;
  let hasNativeParameters = false;
  while (index < query.length) {
    const character = query[index];
    if (character === "'" || character === '"') {
      const quote = character;
      output += character;
      index++;
      while (index < query.length) {
        output += query[index];
        if (query[index] === quote) {
          if (query[index + 1] === quote) { output += query[++index]; }
          else { index++; break; }
        }
        index++;
      }
      continue;
    }
    if (query.slice(index, index + 2) === "--") {
      const end = query.indexOf("\n", index);
      if (end === -1) { output += query.slice(index); break; }
      output += query.slice(index, end + 1); index = end + 1; continue;
    }
    if (query.slice(index, index + 2) === "/*") {
      const start = index;
      let depth = 1; index += 2;
      while (index < query.length && depth > 0) {
        if (query.slice(index, index + 2) === "/*") { depth++; index += 2; }
        else if (query.slice(index, index + 2) === "*/") { depth--; index += 2; }
        else index++;
      }
      output += query.slice(start, index); continue;
    }
    if (character === "$") {
      const tag = query.slice(index).match(/^\$(?:[A-Za-z_][A-Za-z0-9_]*)?\$/)?.[0];
      if (tag) {
        const end = query.indexOf(tag, index + tag.length);
        if (end === -1) throw new Error("Unterminated SQL literal.");
        output += query.slice(index, end + tag.length); index = end + tag.length; continue;
      }
      if (/^\$\d+/.test(query.slice(index))) hasNativeParameters = true;
    }
    if (character === "?") output += `$${++parameters}`;
    else output += character;
    index++;
  }
  if (hasNativeParameters && parameters > 0) throw new Error("Do not mix SQL parameter styles.");
  if (!hasNativeParameters && parameters !== valueCount) throw new Error("Prepared SQL parameter count does not match bound values.");
  return output;
}

class PreparedStatement {
  constructor(private executeQuery: QueryExecutor, private query: string, private values: unknown[] = []) {}

  bind(...values: unknown[]): PreparedStatement {
    // Bindings are immutable: concurrent uses of one prepared statement cannot
    // substitute one visitor's values into another visitor's query.
    return new PreparedStatement(this.executeQuery, this.query, values);
  }

  private execute(): Promise<QueryResult> {
    return this.executeQuery(postgresParameters(this.query, this.values.length), this.values);
  }

  async first<T = DatabaseRow>(): Promise<T | null> {
    const result = await this.execute();
    return (result.rows[0] as T | undefined) ?? null;
  }

  async all<T = DatabaseRow>(): Promise<{ results: T[] }> {
    const result = await this.execute();
    return { results: result.rows as T[] };
  }

  async run(): Promise<{ meta: { changes: number } }> {
    const result = await this.execute();
    // CAS updates and ON CONFLICT depend on the database's affected-row count;
    // SELECT/RETURNING row array lengths are not interchangeable with it.
    return { meta: { changes: result.rowCount ?? 0 } };
  }
}

export function createDatabase(executeQuery: QueryExecutor) {
  return { prepare(query: string) { return new PreparedStatement(executeQuery, query); } };
}

export type ScopePayDatabase = ReturnType<typeof createDatabase>;
let cachedUrl = "";
let cachedDatabase: ScopePayDatabase | undefined;

export function getDatabase(): ScopePayDatabase {
  const connectionString = process.env.DATABASE_URL?.trim();
  if (!connectionString) throw new Error("Database connection is not configured.");
  if (cachedDatabase && cachedUrl === connectionString) return cachedDatabase;
  const sql = neon(connectionString);
  cachedDatabase = createDatabase(async (query, values) => {
    const result = await sql.query(query, values, {
      fullResults: true,
      fetchOptions: { signal: AbortSignal.timeout(15000) },
    });
    return { rows: result.rows as DatabaseRow[], rowCount: result.rowCount };
  });
  cachedUrl = connectionString;
  return cachedDatabase;
}
