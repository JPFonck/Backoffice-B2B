const { z } = require('zod');
const ordersSvc = require('../services/ordersService');
const idempotencySvc = require('../services/idempotencyService');

const createSchema = z.object({
  customer_id: z.number().int().positive(),
  items: z.array(
    z.object({
      product_id: z.number().int().positive(),
      qty:        z.number().int().positive(),
    })
  ).min(1),
});

function parseId(req, res) {
  const id = parseInt(req.params.id, 10);
  if (isNaN(id)) {
    res.status(400).json({ error: 'Invalid id' });
    return null;
  }
  return id;
}

async function create(req, res) {
  const parsed = createSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ errors: parsed.error.errors });
  }
  try {
    const order = await ordersSvc.createOrder(parsed.data);
    return res.status(201).json(order);
  } catch (err) {
    if (err.status) {
      return res.status(err.status).json({ error: err.message });
    }
    console.error('create order error:', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
}

async function list(req, res) {
  const limit = Math.min(parseInt(req.query.limit, 10) || 20, 100);
  const cursor      = req.query.cursor      || null;
  const status      = req.query.status      || null;
  const customer_id = req.query.customer_id ? parseInt(req.query.customer_id, 10) : null;
  const from        = req.query.from        || null;
  const to          = req.query.to          || null;

  if (from && isNaN(Date.parse(from))) {
    return res.status(400).json({ error: 'Invalid from date format, use ISO 8601 (e.g. 2024-01-01)' });
  }
  if (to && isNaN(Date.parse(to))) {
    return res.status(400).json({ error: 'Invalid to date format, use ISO 8601 (e.g. 2024-01-01)' });
  }

  try {
    const result = await ordersSvc.listOrders({ cursor, limit, status, customer_id, from, to });
    return res.json(result);
  } catch (err) {
    console.error('list orders error:', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
}

async function getOne(req, res) {
  const id = parseId(req, res);
  if (id === null) return;
  try {
    const order = await ordersSvc.findOrderById(id);
    if (!order) return res.status(404).json({ error: 'Order not found' });
    return res.json(order);
  } catch (err) {
    console.error('get order error:', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
}

async function confirm(req, res) {
  const key = req.headers['x-idempotency-key'];
  if (!key) {
    return res.status(400).json({ error: 'X-Idempotency-Key header required' });
  }

  const id = parseId(req, res);
  if (id === null) return;

  try {
    // Check existing idempotency key
    const existing = await idempotencySvc.findByKey(key);
    if (existing) {
      if (existing.status === 'completed') {
        return res.json(existing.response_body);
      }
      if (existing.status === 'processing') {
        return res.status(409).json({ error: 'Duplicate request in progress' });
      }
    }

    // Validate order state before reserving the key
    const order = await ordersSvc.findOrderById(id);
    if (!order) {
      return res.status(404).json({ error: 'Order not found' });
    }
    if (order.status === 'CANCELED') {
      return res.status(409).json({ error: 'Order is already canceled' });
    }
    if (order.status === 'CONFIRMED') {
      return res.status(422).json({ error: 'Order is already confirmed' });
    }

    // Reserve the key
    try {
      await idempotencySvc.insertProcessing(key, 'order', id);
    } catch (err) {
      if (err.code === 'ER_DUP_ENTRY') {
        return res.status(409).json({ error: 'Duplicate request in progress' });
      }
      throw err;
    }

    // Confirm the order
    try {
      const confirmed = await ordersSvc.confirmOrder(id);
      if (!confirmed) {
        await idempotencySvc.fail(key);
        return res.status(422).json({ error: 'Order could not be confirmed' });
      }
      await idempotencySvc.complete(key, confirmed);
      return res.json(confirmed);
    } catch (err) {
      await idempotencySvc.fail(key);
      throw err;
    }
  } catch (err) {
    console.error('confirm order error:', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
}

async function cancel(req, res) {
  const id = parseId(req, res);
  if (id === null) return;

  try {
    const result = await ordersSvc.cancelOrder(id);

    if (result.error === 'not_found') {
      return res.status(404).json({ error: 'Order not found' });
    }
    if (result.error === 'already_canceled') {
      return res.status(409).json({ error: 'Order is already canceled' });
    }
    if (result.error === 'cancellation_window_expired') {
      return res.status(422).json({ error: 'Cancellation window has expired (10 minutes after confirmation)' });
    }

    return res.json(result.order);
  } catch (err) {
    console.error('cancel order error:', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
}

module.exports = { create, list, getOne, confirm, cancel };
