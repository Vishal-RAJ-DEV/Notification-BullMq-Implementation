const express = require('express');
const { notify } = require('../controllers/notify.controller');

// Routes map HTTP endpoints to controllers. In larger services this keeps API
// shape separate from business logic and infrastructure details.
const router = express.Router();

router.post('/notify', notify);

module.exports = router;
