const {
  enqueueEmailNotification,
  getEmailNotificationStatus,
} = require('../queues/emailQueue');

// Controllers stay thin: validate/shape the request, ask the queue layer to do
// queue work, then return an HTTP response. The email is not sent in this app.
async function notify(req, res, next) {
  try {
    const { to, subject, message } = req.body;

    if (!to || !subject || !message) {
      return res.status(400).json({
        error: 'Body must include to, subject, and message.',
      });
    }

    const job = await enqueueEmailNotification({ to, subject, message });

    return res.status(202).json({
      message: 'Notification job queued.',
      jobId: job.id,
      statusUrl: `/notify/${job.id}/status`,
    });
  } catch (error) {
    return next(error);
  }
}

// Status reads are also routed through the queue layer. The controller knows
// about HTTP responses, while the queue layer knows how BullMQ stores job state.
async function getNotifyStatus(req, res, next) {
  try {
    const status = await getEmailNotificationStatus(req.params.jobId);

    if (!status) {
      return res.status(404).json({
        error: 'Notification job not found.',
      });
    }

    return res.status(200).json(status);
  } catch (error) {
    return next(error);
  }
}

module.exports = {
  notify,
  getNotifyStatus,
};