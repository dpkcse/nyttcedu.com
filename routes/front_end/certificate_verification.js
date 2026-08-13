var express = require('express');
var router = express.Router();
var controller = require('../../controllers/front_controller/CertificationController');

// Deliberately public and read-only. Keep before the authenticated admin router.
router.get('/verify/:token', controller.VerifyCertificateByToken);

module.exports = router;
