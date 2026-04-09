require('dotenv').config();
const express = require('express');

const app = express();
app.use(express.json());

app.get('/health', (_req, res) => {
  res.json({ status: 'ok' });
});

app.use('/customers', require('./routes/customers'));
app.use('/internal',  require('./routes/internal'));

const PORT = process.env.PORT || 3001;
app.listen(PORT, () => {
  console.log(`customers-api running on port ${PORT}`);
});
