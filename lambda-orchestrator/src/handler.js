require('dotenv').config();
const { z } = require('zod');
const jwt   = require('jsonwebtoken');

// ─── Zod schema ──────────────────────────────────────────────────────────────

const bodySchema = z.object({
  customer_id:     z.number().int().positive(),
  items:           z.array(
    z.object({
      product_id: z.number().int().positive(),
      qty:        z.number().int().positive(),
    })
  ).min(1),
  idempotency_key: z.string().min(1),
  correlation_id:  z.string().optional(),
});

// ─── Helpers ─────────────────────────────────────────────────────────────────

function respond(statusCode, body) {
  return {
    statusCode,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  };
}

function errorResponse(statusCode, correlationId, failedStep, error) {
  return respond(statusCode, { success: false, correlationId, failedStep, error });
}

function makeJwt() {
  return jwt.sign(
    { sub: 'lambda-orchestrator', role: 'service' },
    process.env.JWT_SECRET,
    { expiresIn: '5m' }
  );
}

// Fetches a URL, returns { ok, status, data }.
// data is parsed JSON if Content-Type is JSON, otherwise raw text.
// If the network call throws, re-throws so the caller can map it to 503.
async function apiFetch(url, options = {}) {
  const res = await fetch(url, options);
  const contentType = res.headers.get('content-type') || '';
  const data = contentType.includes('application/json')
    ? await res.json()
    : await res.text();
  return { ok: res.ok, status: res.status, data };
}

// ─── Handler ─────────────────────────────────────────────────────────────────

module.exports.handler = async (event) => {
  // ── PASO 0: parsear y validar body ─────────────────────────────────────────
  let raw;
  try {
    raw = JSON.parse(event.body);
  } catch {
    return errorResponse(400, null, null, 'Invalid JSON body');
  }

  const parsed = bodySchema.safeParse(raw);
  if (!parsed.success) {
    return errorResponse(400, raw.correlation_id ?? null, null, parsed.error.errors[0].message);
  }

  const { customer_id, items, idempotency_key, correlation_id } = parsed.data;
  const correlationId = correlation_id ?? null;

  // ── PASO 1: generar JWT para Orders API ────────────────────────────────────
  const jwtToken = makeJwt();

  // ── PASO 2: validate_customer ──────────────────────────────────────────────
  let customer;
  try {
    const { ok, status, data } = await apiFetch(
      `${process.env.CUSTOMERS_API_BASE}/internal/customers/${customer_id}`,
      { headers: { Authorization: `Bearer ${process.env.SERVICE_TOKEN}` } }
    );
    if (!ok) {
      const msg = status === 404
        ? 'Customer not found'
        : (data?.error ?? 'Customers service error');
      return errorResponse(status === 404 ? 422 : status, correlationId, 'validate_customer', msg);
    }
    customer = data;
  } catch {
    return errorResponse(503, correlationId, 'validate_customer', 'Customers service unavailable');
  }

  // ── PASO 3: create_order ───────────────────────────────────────────────────
  let order;
  try {
    const { ok, status, data } = await apiFetch(
      `${process.env.ORDERS_API_BASE}/orders`,
      {
        method:  'POST',
        headers: {
          'Content-Type':  'application/json',
          'Authorization': `Bearer ${jwtToken}`,
        },
        body: JSON.stringify({ customer_id, items }),
      }
    );
    if (!ok) {
      return errorResponse(status, correlationId, 'create_order', data?.error ?? 'Failed to create order');
    }
    order = data;
  } catch {
    return errorResponse(503, correlationId, 'create_order', 'Orders service unavailable');
  }

  // ── PASO 4: confirm_order ──────────────────────────────────────────────────
  let confirmed;
  try {
    const { ok, status, data } = await apiFetch(
      `${process.env.ORDERS_API_BASE}/orders/${order.id}/confirm`,
      {
        method:  'POST',
        headers: {
          'Authorization':    `Bearer ${jwtToken}`,
          'X-Idempotency-Key': idempotency_key,
        },
      }
    );
    if (!ok) {
      return errorResponse(status, correlationId, 'confirm_order', data?.error ?? 'Failed to confirm order');
    }
    confirmed = data;
  } catch {
    return errorResponse(503, correlationId, 'confirm_order', 'Orders service unavailable');
  }

  // ── PASO 5: respuesta exitosa ──────────────────────────────────────────────
  return respond(201, {
    success: true,
    correlationId,
    data: {
      customer: {
        id:    customer.id,
        name:  customer.name,
        email: customer.email,
        phone: customer.phone,
      },
      order: {
        id:     confirmed.id,
        status: confirmed.status,
        total:  confirmed.total,
        items:  confirmed.items,
      },
    },
  });
};
