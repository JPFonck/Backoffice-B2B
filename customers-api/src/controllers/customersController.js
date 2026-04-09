const { z } = require('zod');
const svc = require('../services/customersService');

const createSchema = z.object({
  name:  z.string().min(1),
  email: z.string().email(),
  phone: z.string().optional(),
});

const updateSchema = z.object({
  name:  z.string().min(1).optional(),
  email: z.string().email().optional(),
  phone: z.string().optional(),
}).refine(
  (obj) => obj.name !== undefined || obj.email !== undefined || obj.phone !== undefined,
  { message: 'At least one field is required' }
);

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
    const customer = await svc.createCustomer(parsed.data);
    return res.status(201).json(customer);
  } catch (err) {
    if (err.code === 'ER_DUP_ENTRY') {
      return res.status(409).json({ error: 'Email already exists' });
    }
    console.error('create customer error:', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
}

async function list(req, res) {
  const limit = Math.min(parseInt(req.query.limit, 10) || 20, 100);
  const cursor = req.query.cursor || null;
  const search = req.query.search || null;
  try {
    const result = await svc.listCustomers({ cursor, limit, search });
    return res.json(result);
  } catch (err) {
    console.error('list customers error:', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
}

async function getOne(req, res) {
  const id = parseId(req, res);
  if (id === null) return;
  try {
    const customer = await svc.findById(id);
    if (!customer) return res.status(404).json({ error: 'Customer not found' });
    return res.json(customer);
  } catch (err) {
    console.error('get customer error:', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
}

async function update(req, res) {
  const id = parseId(req, res);
  if (id === null) return;
  const parsed = updateSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ errors: parsed.error.errors });
  }
  try {
    const customer = await svc.updateCustomer(id, parsed.data);
    if (!customer) return res.status(404).json({ error: 'Customer not found' });
    return res.json(customer);
  } catch (err) {
    if (err.code === 'ER_DUP_ENTRY') {
      return res.status(409).json({ error: 'Email already exists' });
    }
    console.error('update customer error:', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
}

async function remove(req, res) {
  const id = parseId(req, res);
  if (id === null) return;
  try {
    const deleted = await svc.softDelete(id);
    if (!deleted) return res.status(404).json({ error: 'Customer not found' });
    return res.status(204).send();
  } catch (err) {
    console.error('delete customer error:', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
}

module.exports = { create, list, getOne, update, remove };
