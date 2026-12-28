import { createClient, RedisClientType } from 'redis';
import { logger } from '../utils/logger';

let redisClient: RedisClientType | null = null;
let pendingConnection: Promise<RedisClientType> | null = null;

const initializeRedis = async (): Promise<RedisClientType> => {
  let client: RedisClientType | null = null;
  try {
    client = createClient({
      socket: {
        host: process.env.REDIS_HOST || 'localhost',
        port: parseInt(process.env.REDIS_PORT || '6379'),
      },
      password: process.env.REDIS_PASSWORD || undefined,
      database: parseInt(process.env.REDIS_DB || '0'),
    });

    client.on('error', (err) => {
      logger.error('Redis Client Error:', err);
    });
    client.on('connect', () => {
      logger.info('Redis connected successfully');
    });

    await client.connect();
    redisClient = client;
    return client;
  } catch (error) {
    // A failed client must never become the shared cache connection.
    if (client?.isOpen) client.destroy();
    logger.error('Failed to connect to Redis:', error);
    throw error;
  }
};

export const connectRedis = async (): Promise<RedisClientType> => {
  if (redisClient) return redisClient;
  if (pendingConnection) return pendingConnection;
  pendingConnection = initializeRedis();
  try {
    return await pendingConnection;
  } finally {
    pendingConnection = null;
  }
};

export const getRedisClient = (): RedisClientType => {
  if (!redisClient) {
    throw new Error('Redis client not initialized. Call connectRedis() first.');
  }
  return redisClient;
};

export const disconnectRedis = async (): Promise<void> => {
  if (pendingConnection) {
    try {
      await pendingConnection;
    } catch {
      return; // Initialization already logged and disposed of the failed client.
    }
  }
  if (redisClient) {
    try {
      await redisClient.quit();
      redisClient = null;
      logger.info('Redis disconnected successfully');
    } catch (error) {
      logger.error('Failed to disconnect from Redis:', error);
      throw error;
    }
  }
};

export const cacheGet = async <T>(key: string): Promise<T | null> => {
  try {
    const client = getRedisClient();
    const data = await client.get(key);
    return data ? JSON.parse(data) : null;
  } catch (error) {
    logger.error(`Cache get error for key ${key}:`, error);
    return null;
  }
};

export const cacheSet = async (
  key: string,
  value: any,
  ttl: number = 300
): Promise<void> => {
  try {
    const client = getRedisClient();
    await client.setEx(key, ttl, JSON.stringify(value));
  } catch (error) {
    logger.error(`Cache set error for key ${key}:`, error);
  }
};

export const cacheDelete = async (key: string): Promise<void> => {
  try {
    const client = getRedisClient();
    await client.del(key);
  } catch (error) {
    logger.error(`Cache delete error for key ${key}:`, error);
  }
};

export const cacheDeletePattern = async (pattern: string): Promise<void> => {
  try {
    const client = getRedisClient();
    const keys = await client.keys(pattern);
    if (keys.length > 0) {
      await client.del(keys);
    }
  } catch (error) {
    logger.error(`Cache delete pattern error for ${pattern}:`, error);
  }
};
