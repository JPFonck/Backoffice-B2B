const svc = require('../services/customersService');

async function getCustomer(req, res) {
  const id = parseInt(req.params.id, 10);
  if (isNaN(id)) {
    return res.status(400).json({ error: 'Invalid id' });
  }
  try {
    const customer = await svc.findById(id);
    if (!customer) return res.status(404).json({ error: 'Customer not found' });
    return res.json(customer);
  } catch (err) {
    console.error('internal get customer error:', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
}

module.exports = { getCustomer };
