import assert from "node:assert/strict";
import { neon } from "@neondatabase/serverless";

// Optional real PostgreSQL check. Run only after db:migrate and DATABASE_URL
// configuration. All writes use a fresh synthetic ID and are cleaned up.
const databaseUrl = process.env.DATABASE_URL?.trim();
if (!databaseUrl) {
  console.error("DATABASE_URL is required for real PostgreSQL verification.");
  process.exitCode = 1;
} else {
  const sql = neon(databaseUrl);
  const id = crypto.randomUUID();
  const bucket = `smoke:${id}`;
  const eventId = `evt_smoke_${id}`;
  const now = new Date().toISOString();
  const query = (text, values = []) => sql.query(text, values, { fullResults: true, fetchOptions: { signal: AbortSignal.timeout(15000) } });
  try {
    const project = { id, title: "Database verification project", clientName: "Synthetic Client", freelancerName: "Synthetic Designer", description: "Synthetic database verification only.", deliverables: ["Synthetic deliverable"], includedRevisions: 1, baseAmount: 20000, currency: "sgd", paymentMode: "preview", scopeApprovedAt: null, basePayment: null, changes: [], analysis: null, deliveryUrl: null, timeline: [], createdAt: now, updatedAt: now, version: 1 };
    await query("INSERT INTO scopepay_projects (id, owner_hash, buyer_hash, payload, version, created_at, updated_at) VALUES ($1, $2, $3, $4, 1, $5, $5)", [id, `smoke-owner:${id}`, `smoke-buyer:${id}`, JSON.stringify(project), now]);
    const updates = await Promise.all([1, 2].map(() => query("UPDATE scopepay_projects SET version = 2 WHERE id = $1 AND version = 1", [id])));
    assert.equal(updates.reduce((sum, result) => sum + result.rowCount, 0), 1);
    console.log("PASS real PostgreSQL optimistic locking permits one concurrent writer");

    const duplicates = await Promise.all([1, 2].map(() => query("INSERT INTO scopepay_stripe_events (id, project_id, processed_at) VALUES ($1, $2, $3) ON CONFLICT (id) DO NOTHING", [eventId, id, now])));
    assert.equal(duplicates.reduce((sum, result) => sum + result.rowCount, 0), 1);
    console.log("PASS real PostgreSQL duplicate event insertion records one row");

    const budgets = await Promise.all([1, 2, 3, 4].map(() => query("INSERT INTO scopepay_usage_budgets (bucket, used) VALUES ($1, 1) ON CONFLICT(bucket) DO UPDATE SET used = scopepay_usage_budgets.used + 1 WHERE scopepay_usage_budgets.used < 2 RETURNING used", [bucket])));
    assert.equal(budgets.reduce((sum, result) => sum + result.rowCount, 0), 2);
    const budget = await query("SELECT used FROM scopepay_usage_budgets WHERE bucket = $1", [bucket]);
    assert.equal(budget.rows[0].used, 2);
    console.log("PASS real PostgreSQL atomic counter enforces its concurrent budget");

    const read = await query("SELECT payload, version FROM scopepay_projects WHERE id = $1", [id]);
    assert.equal(JSON.parse(read.rows[0].payload).baseAmount, 20000);
    assert.equal(read.rows[0].version, 2);
    console.log("PASS real PostgreSQL preserves project payload and version types");
  } catch {
    console.error("PostgreSQL verification failed. Check schema setup, connectivity and permissions.");
    process.exitCode = 1;
  } finally {
    try {
      await sql.transaction([
        sql.query("DELETE FROM scopepay_stripe_events WHERE id = $1 AND project_id = $2", [eventId, id]),
        sql.query("DELETE FROM scopepay_usage_budgets WHERE bucket = $1", [bucket]),
        sql.query("DELETE FROM scopepay_projects WHERE id = $1 AND owner_hash = $2", [id, `smoke-owner:${id}`]),
      ]);
      console.log("Synthetic PostgreSQL verification records removed.");
    } catch {
      console.error("Synthetic verification record cleanup did not complete.");
      process.exitCode = 1;
    }
  }
}
