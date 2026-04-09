require('dotenv').config();
const express = require('express');

const app = express();
app.use(express.json());

app.get('/health', (_req, res) => {
  res.json({ status: 'ok' });
});

app.use('/products', require('./routes/products'));
app.use('/orders',   require('./routes/orders'));

const PORT = process.env.PORT || 3002;
app.listen(PORT, () => {
  console.log(`orders-api running on port ${PORT}`);
});
