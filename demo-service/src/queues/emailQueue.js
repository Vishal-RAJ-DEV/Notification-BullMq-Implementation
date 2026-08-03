const { Queue } = require('bullmq');
const redisConfig = require('../config/redis');

// The producer owns the Queue instance. Controllers call this small queue layer
// instead of importing BullMQ directly, which keeps HTTP code decoupled from
// the queue library.
const emailQueue = new Queue('email-notifications', redisConfig);

async function enqueueEmailNotification(payload) {
  return emailQueue.add('send-email', payload, {
    attempts: 3,
    backoff: {
      type: 'exponential',
      delay: 2000,
    },
    // Keep recent completed jobs so the API can answer status checks.
    // Production systems usually keep this bounded to avoid unlimited Redis growth.
    removeOnComplete: {
      age: 3600,
      count: 100,
    },
    removeOnFail: false,
  });
}

async function getEmailNotificationStatus(jobId) {
  const job = await emailQueue.getJob(jobId);

  if (!job) {
    return null;
  }

  const state = await job.getState();

  return {
    id: job.id,
    name: job.name,
    state,
    attemptsMade: job.attemptsMade,
    attemptsAllowed: job.opts.attempts,
    failedReason: job.failedReason || null,
    createdAt: new Date(job.timestamp).toISOString(),
    processedAt: job.processedOn ? new Date(job.processedOn).toISOString() : null,
    finishedAt: job.finishedOn ? new Date(job.finishedOn).toISOString() : null,
    result: job.returnvalue || null,
  };
}

module.exports = {
  enqueueEmailNotification,
  getEmailNotificationStatus,
};