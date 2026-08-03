const { enqueueEmailNotification } = require('../queues/emailQueue');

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
    });
  } catch (error) {
    return next(error);
  }
}

module.exports = {
  notify,
};
