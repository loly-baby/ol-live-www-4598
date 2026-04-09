import IORedis from 'ioredis';

declare global {
  var __clipopsRedis: IORedis | undefined;
}

export function getRedis() {
  if (!global.__clipopsRedis) {
    global.__clipopsRedis = new IORedis(process.env.REDIS_URL || 'redis://127.0.0.1:6379', {
      maxRetriesPerRequest: null,
      enableReadyCheck: false,
    });
  }
  return global.__clipopsRedis;
}
