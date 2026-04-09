const pool = require('../db/connection');

function encodeCursor(id) {
  return Buffer.from(String(id)).toString('base64');
}

function decodeCursor(cursor) {
  return parseInt(Buffer.from(cursor, 'base64').toString('ascii'), 10);
}

function buildOrder(rows) {
  if (rows.length === 0) return null;
  return {
    id:           rows[0].id,
    customer_id:  rows[0].customer_id,
    status:       rows[0].status,
    total:        rows[0].total,
    confirmed_at: rows[0].confirmed_at,
    created_at:   rows[0].created_at,
    items: rows
      .filter((r) => r.product_id !== null)
      .map((r) => ({
        product_id: r.product_id,
        qty:        r.qty,
        unit_price: r.unit_price,
        subtotal:   r.subtotal,
      })),
  };
}

async function findOrderById(id) {
  const [rows] = await pool.execute(
    `SELECT o.id, o.customer_id, o.status, o.total, o.confirmed_at, o.created_at,
            oi.product_id, oi.qty, oi.unit_price, oi.subtotal
     FROM orders o
     LEFT JOIN order_items oi ON oi.order_id = o.id
     WHERE o.id = ?`,
    [id]
  );
  return buildOrder(rows);
}

async function createOrder({ customer_id, items }) {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    // Step 1: verify customer via Customers API internal endpoint
    let customerRes;
    try {
      customerRes = await fetch(
        `${process.env.CUSTOMERS_API_BASE}/internal/customers/${customer_id}`,
        { headers: { Authorization: `Bearer ${process.env.SERVICE_TOKEN}` } }
      );
    } catch {
      const err = new Error('Customers service unavailable');
      err.status = 503;
      throw err;
    }

    if (customerRes.status === 404) {
      const err = new Error('Customer not found');
      err.status = 422;
      throw err;
    }
    if (!customerRes.ok) {
      const err = new Error('Customers service unavailable');
      err.status = 503;
      throw err;
    }

    // Step 2: verify each product exists and has sufficient stock (FOR UPDATE locks rows)
    const snapshots = [];
    for (const item of items) {
      const [rows] = await conn.execute(
        'SELECT id, price, stock FROM products WHERE id = ? FOR UPDATE',
        [item.product_id]
      );
      if (rows.length === 0) {
        const err = new Error(`Product ${item.product_id} not found`);
        err.status = 422;
        throw err;
      }
      const product = rows[0];
      if (product.stock < item.qty) {
        const err = new Error(`Insufficient stock for product ${item.product_id}`);
        err.status = 422;
        throw err;
      }
      snapshots.push({ product_id: item.product_id, qty: item.qty, unit_price: Number(product.price) });
    }

    // Step 3: calculate total
    const total = Math.round(
      snapshots.reduce((sum, i) => sum + i.qty * i.unit_price, 0) * 100
    ) / 100;

    // Step 4: insert order
    const [orderResult] = await conn.execute(
      "INSERT INTO orders (customer_id, status, total) VALUES (?, 'CREATED', ?)",
      [customer_id, total]
    );
    const orderId = orderResult.insertId;

    // Steps 5-6: insert items and decrement stock
    for (const item of snapshots) {
      const subtotal = Math.round(item.qty * item.unit_price * 100) / 100;
      await conn.execute(
        'INSERT INTO order_items (order_id, product_id, qty, unit_price, subtotal) VALUES (?, ?, ?, ?, ?)',
        [orderId, item.product_id, item.qty, item.unit_price, subtotal]
      );
      await conn.execute(
        'UPDATE products SET stock = stock - ? WHERE id = ?',
        [item.qty, item.product_id]
      );
    }

    await conn.commit();
    return await findOrderById(orderId);
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}

async function listOrders({ cursor, limit, status, customer_id, from, to }) {
  const fetch = limit + 1;
  const conditions = [];
  const params = [];

  if (cursor) {
    conditions.push('id > ?');
    params.push(decodeCursor(cursor));
  }
  if (status)      { conditions.push('status = ?');       params.push(status); }
  if (customer_id) { conditions.push('customer_id = ?');  params.push(customer_id); }
  if (from)        { conditions.push('created_at >= ?');  params.push(from); }
  if (to)          { conditions.push('created_at <= ?');  params.push(to); }

  const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
  params.push(fetch);

  const [rows] = await pool.execute(
    `SELECT id, customer_id, status, total, confirmed_at, created_at
     FROM orders ${where} ORDER BY id ASC LIMIT ?`,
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

async function confirmOrder(id) {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    const [result] = await conn.execute(
      "UPDATE orders SET status = 'CONFIRMED', confirmed_at = NOW() WHERE id = ? AND status = 'CREATED'",
      [id]
    );

    if (result.affectedRows === 0) {
      await conn.rollback();
      return null;
    }

    await conn.commit();
    return await findOrderById(id);
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}

async function cancelOrder(id) {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    const [orderRows] = await conn.execute(
      'SELECT id, status, confirmed_at FROM orders WHERE id = ? FOR UPDATE',
      [id]
    );

    if (orderRows.length === 0) {
      await conn.rollback();
      return { error: 'not_found' };
    }

    const order = orderRows[0];

    if (order.status === 'CANCELED') {
      await conn.rollback();
      return { error: 'already_canceled' };
    }

    if (order.status === 'CONFIRMED') {
      const diffMs = Date.now() - new Date(order.confirmed_at).getTime();
      if (diffMs > 10 * 60 * 1000) {
        await conn.rollback();
        return { error: 'cancellation_window_expired' };
      }
    }

    const [items] = await conn.execute(
      'SELECT product_id, qty FROM order_items WHERE order_id = ?',
      [id]
    );

    await conn.execute(
      "UPDATE orders SET status = 'CANCELED' WHERE id = ?",
      [id]
    );

    for (const item of items) {
      await conn.execute(
        'UPDATE products SET stock = stock + ? WHERE id = ?',
        [item.qty, item.product_id]
      );
    }

    await conn.commit();
    const updated = await findOrderById(id);
    return { order: updated };
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}

module.exports = { createOrder, listOrders, findOrderById, confirmOrder, cancelOrder };
