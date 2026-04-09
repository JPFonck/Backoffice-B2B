const { Router } = require('express');
const auth = require('../middleware/auth');
const ctrl = require('../controllers/ordersController');

const router = Router();

router.post('/',            auth, ctrl.create);
router.get('/',             auth, ctrl.list);
router.get('/:id',          auth, ctrl.getOne);
router.post('/:id/confirm', auth, ctrl.confirm);
router.post('/:id/cancel',  auth, ctrl.cancel);

module.exports = router;
