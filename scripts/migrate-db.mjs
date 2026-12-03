import { readFile } from "node:fs/promises";
import { neon } from "@neondatabase/serverless";

const databaseUrl = process.env.DATABASE_URL?.trim();
if (!databaseUrl) {
  console.error("DATABASE_URL must be configured before applying the PostgreSQL schema.");
  process.exitCode = 1;
} else {
  try {
    const schema = await readFile(new URL("../db/schema.sql", import.meta.url), "utf8");
    const statements = schema.split(";").map((statement) => statement.trim()).filter(Boolean);
    const sql = neon(databaseUrl);
    await sql.transaction(statements.map((statement) => sql.query(statement)), {
      isolationLevel: "Serializable",
      fetchOptions: { signal: AbortSignal.timeout(30000) },
    });
    console.log("ScopePay PostgreSQL schema applied successfully.");
  } catch {
    // Driver errors can contain the connection string. Never print their body.
    console.error("PostgreSQL schema setup failed. Check database connectivity and deployment permissions.");
    process.exitCode = 1;
  }
}
