// Same Redis integration point as demo-service.
// The producer Queue and consumer Worker must point at the same Redis instance
// and queue name so jobs can move between services.
const redisUrl = new URL(process.env.REDIS_URL || 'redis://localhost:6379');

module.exports = {
  connection: {
    host: redisUrl.hostname,
    port: Number(redisUrl.port || 6379),
    username: redisUrl.username || undefined,
    password: redisUrl.password || undefined,
  },
};