USE backoffice;

INSERT INTO customers (name, email, phone) VALUES
  ('ACME Corp',          'ops@acme.com',              '0990681503'),
  ('TechStart SAS',      'contact@techstart.io',      '0990681507'),
  ('Global Imports LLC', 'orders@globalimports.com',  '0990681513');

INSERT INTO products (sku, name, price, stock) VALUES
  ('LAPTOP-001',  'Laptop Pro 15',            1299.00, 10),
  ('MOUSE-001',   'Wireless Mouse',             29.99, 50),
  ('MONITOR-001', '4K Monitor 27in',           459.99,  5),
  ('HEADSET-001', 'Noise Cancelling Headset',  199.99,  0);

-- Orden de ejemplo en estado CREATED para ACME Corp (customer_id=1)
-- 1 item: 1x Laptop Pro 15 a 1299.00
INSERT INTO orders (customer_id, status, total) VALUES
  (1, 'CREATED', 1299.00);

INSERT INTO order_items (order_id, product_id, qty, unit_price, subtotal) VALUES
  (1, 1, 1, 1299.00, 1299.00);
