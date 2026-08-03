// Shared integration point for BullMQ's Redis connection.
// In production this file is where you would centralize Redis host, TLS, auth,
// and connection tuning so queue code does not hard-code infrastructure details.
const redisUrl = new URL(process.env.REDIS_URL || 'redis://localhost:6379');

module.exports = {
  connection: {
    host: redisUrl.hostname,
    port: Number(redisUrl.port || 6379),
    username: redisUrl.username || undefined,
    password: redisUrl.password || undefined,
  },
};