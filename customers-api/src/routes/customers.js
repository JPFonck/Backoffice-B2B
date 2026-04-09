const { Router } = require('express');
const auth = require('../middleware/auth');
const ctrl = require('../controllers/customersController');

const router = Router();

router.post('/',    auth, ctrl.create);
router.get('/',     auth, ctrl.list);
router.get('/:id',  auth, ctrl.getOne);
router.put('/:id',  auth, ctrl.update);
router.delete('/:id', auth, ctrl.remove);

module.exports = router;
