import { randomUUID } from "node:crypto";
import { runWithReader, runWithWriter } from "./duckdb";

export type Manifest = Record<string, string>;

export async function submissionState(origin: string) {
  return runWithReader(async (conn) => {
    const current = await conn.runAndReadAll(
      "SELECT doc_path, content_hash FROM indexnow_current WHERE origin = ? AND content_hash IS NOT NULL",
      [origin],
    );
    const pages: Manifest = Object.fromEntries(current.getRowsJson().map(([p, hash]) => [String(p), String(hash)]));
    const last = await conn.runAndReadAll(
      `SELECT batch_id, mode, state, http_status, url_count, started_at, finished_at, error
       FROM indexnow_batches WHERE origin = ? ORDER BY started_at DESC LIMIT 1`, [origin],
    );
    return { pages, lastBatch: last.getRowObjectsJson()[0] ?? null };
  });
}

export async function beginBatch(
  origin: string, paths: string[], previous: Manifest, pages: Manifest, full: boolean,
) {
  const id = randomUUID();
  await runWithWriter(async (conn) => {
    await conn.run("BEGIN TRANSACTION");
    try {
      // 仅在单实例发布锁内调用，仍在进行中的旧批次来自上次异常退出。
      await conn.run(
        `UPDATE indexnow_batches SET state='interrupted', finished_at=now()
         WHERE origin=? AND state='pending'`, [origin],
      );
      await conn.run(
        `INSERT INTO indexnow_batches(batch_id, origin, mode, url_count, state)
         VALUES (?, ?, ?, ?, 'pending')`, [id, origin, full ? "full" : "incremental", paths.length],
      );
      const rows = await conn.createAppender("indexnow_urls");
      try {
        for (const item of paths) {
          rows.appendVarchar(id);
          rows.appendVarchar(item);
          rows.appendVarchar(!(item in pages) ? "deleted" : item in previous ? "updated" : "added");
          if (item in pages) rows.appendVarchar(pages[item]);
          else rows.appendNull();
          rows.endRow();
        }
      } finally {
        rows.closeSync();
      }
      await conn.run("COMMIT");
    } catch (error) {
      await conn.run("ROLLBACK");
      throw error;
    }
  });
  return id;
}

// 回执和最终状态原子落盘。网络超时记 NULL，HTTP 202 只代表已接收、待验证。
export async function recordAttempt(id: string, attempt: number, status: number, retry: boolean) {
  await runWithWriter(async (conn) => {
    await conn.run("BEGIN TRANSACTION");
    try {
      await conn.run(
        "INSERT INTO indexnow_attempts(batch_id, attempt, http_status) VALUES (?, ?, ?)",
        [id, attempt, status || null],
      );
      if (!retry) {
        const state = status === 200 ? "accepted" : status === 202 ? "pending_verification" : "failed";
        await conn.run(
          `UPDATE indexnow_batches SET state=?, finished_at=now(), http_status=?, error=? WHERE batch_id=?`,
          [state, status || null, state === "failed" ? (status ? "HTTP " + status : "network") : null, id],
        );
      }
      await conn.run("COMMIT");
    } catch (error) {
      await conn.run("ROLLBACK");
      throw error;
    }
  });
}

export async function failCheck(id: string, reason: string) {
  await runWithWriter((conn) => conn.run(
    `UPDATE indexnow_batches SET state='failed', finished_at=now(), error=?
     WHERE batch_id=? AND state='pending'`, [reason, id],
  ));
}
