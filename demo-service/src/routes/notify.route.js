const express = require('express');
const {
  notify,
  getNotifyStatus,
} = require('../controllers/notify.controller');

// Routes map HTTP endpoints to controllers. In larger services this keeps API
// shape separate from business logic and infrastructure details.
const router = express.Router();

router.post('/notify', notify);
router.get('/notify/:jobId/status', getNotifyStatus);

module.exports = router;