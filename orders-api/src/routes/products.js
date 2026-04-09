const { Router } = require('express');
const auth = require('../middleware/auth');
const ctrl = require('../controllers/productsController');

const router = Router();

router.post('/',    auth, ctrl.create);
router.get('/',     auth, ctrl.list);
router.get('/:id',  auth, ctrl.getOne);
router.patch('/:id', auth, ctrl.update);

module.exports = router;
