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
    removeOnComplete: true,
    removeOnFail: false,
  });
}

module.exports = {
  enqueueEmailNotification,
};
