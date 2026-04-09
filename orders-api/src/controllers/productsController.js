const { z } = require('zod');
const svc = require('../services/productsService');

const createSchema = z.object({
  sku:   z.string().min(1),
  name:  z.string().min(1),
  price: z.number().positive(),
  stock: z.number().int().min(0).optional(),
});

const updateSchema = z.object({
  price: z.number().positive().optional(),
  stock: z.number().int().min(0).optional(),
}).refine(
  (obj) => obj.price !== undefined || obj.stock !== undefined,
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
    const product = await svc.createProduct(parsed.data);
    return res.status(201).json(product);
  } catch (err) {
    if (err.code === 'ER_DUP_ENTRY') {
      return res.status(409).json({ error: 'SKU already exists' });
    }
    console.error('create product error:', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
}

async function list(req, res) {
  const limit = Math.min(parseInt(req.query.limit, 10) || 20, 100);
  const cursor = req.query.cursor || null;
  try {
    const result = await svc.listProducts({ cursor, limit });
    return res.json(result);
  } catch (err) {
    console.error('list products error:', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
}

async function getOne(req, res) {
  const id = parseId(req, res);
  if (id === null) return;
  try {
    const product = await svc.findProductById(id);
    if (!product) return res.status(404).json({ error: 'Product not found' });
    return res.json(product);
  } catch (err) {
    console.error('get product error:', err);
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
    const product = await svc.updateProduct(id, parsed.data);
    if (!product) return res.status(404).json({ error: 'Product not found' });
    return res.json(product);
  } catch (err) {
    console.error('update product error:', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
}

module.exports = { create, list, getOne, update };
