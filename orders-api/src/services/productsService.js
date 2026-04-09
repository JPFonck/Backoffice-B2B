const pool = require('../db/connection');

const FIELDS = 'id, sku, name, price, stock, created_at';

function encodeCursor(id) {
  return Buffer.from(String(id)).toString('base64');
}

function decodeCursor(cursor) {
  return parseInt(Buffer.from(cursor, 'base64').toString('ascii'), 10);
}

async function createProduct({ sku, name, price, stock }) {
  const [result] = await pool.execute(
    'INSERT INTO products (sku, name, price, stock) VALUES (?, ?, ?, ?)',
    [sku, name, price, stock ?? 0]
  );
  const [rows] = await pool.execute(
    `SELECT ${FIELDS} FROM products WHERE id = ?`,
    [result.insertId]
  );
  return rows[0];
}

async function listProducts({ cursor, limit }) {
  const fetch = limit + 1;
  const conditions = [];
  const params = [];

  if (cursor) {
    const lastId = decodeCursor(cursor);
    conditions.push('id > ?');
    params.push(lastId);
  }

  const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
  params.push(fetch);

  const [rows] = await pool.execute(
    `SELECT ${FIELDS} FROM products ${where} ORDER BY id ASC LIMIT ?`,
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

async function findProductById(id) {
  const [rows] = await pool.execute(
    `SELECT ${FIELDS} FROM products WHERE id = ?`,
    [id]
  );
  return rows[0] ?? null;
}

async function updateProduct(id, data) {
  const fields = [];
  const values = [];

  if (data.price !== undefined) { fields.push('price = ?'); values.push(data.price); }
  if (data.stock !== undefined) { fields.push('stock = ?'); values.push(data.stock); }

  values.push(id);

  const [result] = await pool.execute(
    `UPDATE products SET ${fields.join(', ')} WHERE id = ?`,
    values
  );

  if (result.affectedRows === 0) return null;
  return findProductById(id);
}

module.exports = { createProduct, listProducts, findProductById, updateProduct };
