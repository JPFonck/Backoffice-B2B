const pool = require('../db/connection');

const FIELDS = 'id, name, email, phone, created_at';

function encodeCursor(id) {
  return Buffer.from(String(id)).toString('base64');
}

function decodeCursor(cursor) {
  return parseInt(Buffer.from(cursor, 'base64').toString('ascii'), 10);
}

async function createCustomer({ name, email, phone }) {
  const [result] = await pool.execute(
    'INSERT INTO customers (name, email, phone) VALUES (?, ?, ?)',
    [name, email, phone ?? null]
  );
  const [rows] = await pool.execute(
    `SELECT ${FIELDS} FROM customers WHERE id = ?`,
    [result.insertId]
  );
  return rows[0];
}

async function listCustomers({ cursor, limit, search }) {
  const fetch = limit + 1;
  const params = [];
  const conditions = ['deleted_at IS NULL'];

  if (cursor) {
    const lastId = decodeCursor(cursor);
    conditions.push('id > ?');
    params.push(lastId);
  }

  if (search) {
    conditions.push('(name LIKE ? OR email LIKE ?)');
    const term = `%${search}%`;
    params.push(term, term);
  }

  const where = conditions.join(' AND ');
  params.push(fetch);

  const [rows] = await pool.execute(
    `SELECT ${FIELDS} FROM customers WHERE ${where} ORDER BY id ASC LIMIT ?`,
    params
  );

  let nextCursor = null;
  let data = rows;

  if (rows.length > limit) {
    data = rows.slice(0, limit);
    nextCursor = encodeCursor(data[data.length - 1].id);
  }

  return { data, nextCursor };
}

async function findById(id) {
  const [rows] = await pool.execute(
    `SELECT ${FIELDS} FROM customers WHERE id = ? AND deleted_at IS NULL`,
    [id]
  );
  return rows[0] ?? null;
}

async function updateCustomer(id, data) {
  const fields = [];
  const values = [];

  if (data.name !== undefined)  { fields.push('name = ?');  values.push(data.name); }
  if (data.email !== undefined) { fields.push('email = ?'); values.push(data.email); }
  if (data.phone !== undefined) { fields.push('phone = ?'); values.push(data.phone); }

  values.push(id);

  const [result] = await pool.execute(
    `UPDATE customers SET ${fields.join(', ')} WHERE id = ? AND deleted_at IS NULL`,
    values
  );

  if (result.affectedRows === 0) return null;
  return findById(id);
}

async function softDelete(id) {
  const [result] = await pool.execute(
    'UPDATE customers SET deleted_at = NOW() WHERE id = ? AND deleted_at IS NULL',
    [id]
  );
  return result.affectedRows > 0;
}

module.exports = { createCustomer, listCustomers, findById, updateCustomer, softDelete };
