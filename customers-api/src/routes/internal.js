const { Router } = require('express');
const serviceAuth = require('../middleware/serviceAuth');
const ctrl = require('../controllers/internalController');

const router = Router();

router.get('/customers/:id', serviceAuth, ctrl.getCustomer);

module.exports = router;
