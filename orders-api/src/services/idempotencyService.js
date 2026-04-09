const pool = require('../db/connection');

async function findByKey(keyValue) {
  const [rows] = await pool.execute(
    `SELECT key_value, status, response_body
     FROM idempotency_keys
     WHERE key_value = ? AND expires_at > NOW()`,
    [keyValue]
  );
  return rows[0] ?? null;
}

async function insertProcessing(keyValue, targetType, targetId) {
  await pool.execute(
    `INSERT INTO idempotency_keys (key_value, target_type, target_id, status, expires_at)
     VALUES (?, ?, ?, 'processing', DATE_ADD(NOW(), INTERVAL 24 HOUR))`,
    [keyValue, targetType, targetId]
  );
}

async function complete(keyValue, responseBody) {
  await pool.execute(
    `UPDATE idempotency_keys SET status = 'completed', response_body = ?
     WHERE key_value = ?`,
    [JSON.stringify(responseBody), keyValue]
  );
}

async function fail(keyValue) {
  await pool.execute(
    `UPDATE idempotency_keys SET status = 'failed' WHERE key_value = ?`,
    [keyValue]
  );
}

module.exports = { findByKey, insertProcessing, complete, fail };
