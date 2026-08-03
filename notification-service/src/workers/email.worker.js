const { Worker } = require('bullmq');
const redisConfig = require('../config/redis');
const { sendEmail } = require('../services/mailer.service');

// The worker is the consumer side of the queue. It has no HTTP server; it waits
// for jobs in Redis and processes them independently from the API service.
const emailWorker = new Worker(
  'email-notifications',
  async (job) => {
    console.log(`Processing job ${job.id} (attempt ${job.attemptsMade + 1})`);
    return sendEmail(job.data);
  },
  redisConfig
);

emailWorker.on('completed', (job, result) => {
  console.log(`Job ${job.id} completed. Message ID: ${result.messageId}`);
  console.log(`Ethereal preview: ${result.previewUrl}`);
});

emailWorker.on('failed', (job, error) => {
  const attempts = job ? `${job.attemptsMade}/${job.opts.attempts}` : 'unknown';
  console.error(`Job ${job && job.id} failed after attempts ${attempts}:`, error.message);
});

module.exports = emailWorker;
