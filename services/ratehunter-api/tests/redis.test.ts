import { createClient } from 'redis';
import { cacheGet, cacheSet, cacheDelete, cacheDeletePattern, connectRedis, disconnectRedis, getRedisClient } from '../src/config/redis';

jest.mock('redis', () => ({ createClient: jest.fn() }));
jest.mock('../src/utils/logger', () => ({ logger: { info: jest.fn(), error: jest.fn() } }));

const clients = () => ({
  on: jest.fn(), connect: jest.fn().mockResolvedValue(undefined),
  quit: jest.fn().mockResolvedValue(undefined), get: jest.fn(), setEx: jest.fn(),
  isOpen: false, destroy: jest.fn(),
  del: jest.fn().mockResolvedValue(1), keys: jest.fn().mockResolvedValue([]),
});

beforeEach(() => jest.resetAllMocks());
afterEach(async () => { await disconnectRedis(); });

it('does not publish a failed connection and permits a fresh retry', async () => {
  const failed = clients();
  failed.connect.mockRejectedValueOnce(new Error('synthetic connection failure'));
  const healthy = clients();
  (createClient as jest.Mock).mockReturnValueOnce(failed).mockReturnValueOnce(healthy);
  await expect(connectRedis()).rejects.toThrow('synthetic connection failure');
  expect(() => getRedisClient()).toThrow('not initialized');
  await expect(connectRedis()).resolves.toBe(healthy);
});

it('shares a pending connection without publishing an unready client', async () => {
  const client = clients();
  let ready!: () => void;
  client.connect.mockImplementationOnce(() => new Promise<void>(resolve => { ready = resolve; }));
  (createClient as jest.Mock).mockReturnValue(client);
  const first = connectRedis();
  const second = connectRedis();
  expect(() => getRedisClient()).toThrow('not initialized');
  expect(createClient).toHaveBeenCalledTimes(1);
  ready();
  await expect(first).resolves.toBe(client);
  await expect(second).resolves.toBe(client);
});

it('round-trips JSON and applies the cache TTL', async () => {
  const client = clients();
  (createClient as jest.Mock).mockReturnValueOnce(client);
  await connectRedis();
  await cacheSet('synthetic-key', { value: 12 }, 45);
  expect(client.setEx).toHaveBeenCalledWith('synthetic-key', 45, '{"value":12}');
  client.get.mockResolvedValueOnce('{"value":12}');
  await expect(cacheGet('synthetic-key')).resolves.toEqual({ value: 12 });
});


it('disposes a partially opened client after initialization failure', async () => {
  const client = clients();
  client.isOpen = true;
  client.connect.mockRejectedValueOnce(new Error('synthetic failure'));
  (createClient as jest.Mock).mockReturnValue(client);
  await expect(connectRedis()).rejects.toThrow('synthetic failure');
  expect(client.destroy).toHaveBeenCalledTimes(1);
  expect(() => getRedisClient()).toThrow('not initialized');
});

it('disconnects a pending client only after connection succeeds', async () => {
  const client = clients();
  let ready!: () => void;
  client.connect.mockImplementationOnce(() => new Promise<void>(resolve => { ready = resolve; }));
  (createClient as jest.Mock).mockReturnValue(client);
  const first = connectRedis();
  const closing = disconnectRedis();
  expect(client.quit).not.toHaveBeenCalled();
  ready();
  await first;
  await closing;
  expect(client.quit).toHaveBeenCalledTimes(1);
  expect(() => getRedisClient()).toThrow('not initialized');
});

it('disconnects safely when pending initialization fails', async () => {
  const client = clients();
  client.connect.mockRejectedValueOnce(new Error('synthetic failure'));
  (createClient as jest.Mock).mockReturnValue(client);
  const first = connectRedis();
  await disconnectRedis();
  await expect(first).rejects.toThrow('synthetic failure');
  expect(client.quit).not.toHaveBeenCalled();
});

it('uses a connected client and clears it on successful disconnect', async () => {
  const client = clients();
  (createClient as jest.Mock).mockReturnValue(client);
  await connectRedis();
  await expect(connectRedis()).resolves.toBe(client);
  expect(getRedisClient()).toBe(client);
  for (const [event, listener] of client.on.mock.calls) {
    if (event === 'error') listener(new Error('synthetic event'));
    if (event === 'connect') listener();
  }
  expect(createClient).toHaveBeenCalledTimes(1);
  await disconnectRedis();
  expect(() => getRedisClient()).toThrow('not initialized');
});

it('surfaces a failed quit while preserving the connection for retry', async () => {
  const client = clients();
  client.quit.mockRejectedValueOnce(new Error('synthetic close failure'));
  (createClient as jest.Mock).mockReturnValue(client);
  await connectRedis();
  await expect(disconnectRedis()).rejects.toThrow('synthetic close failure');
  expect(getRedisClient()).toBe(client);
  await disconnectRedis();
});

it('handles cache misses, malformed data, and provider errors without leaking responses', async () => {
  const client = clients();
  (createClient as jest.Mock).mockReturnValue(client);
  await connectRedis();
  client.get.mockResolvedValueOnce(null).mockResolvedValueOnce('{invalid').mockRejectedValueOnce(new Error('synthetic get failure'));
  await expect(cacheGet('missing')).resolves.toBeNull();
  await expect(cacheGet('invalid')).resolves.toBeNull();
  await expect(cacheGet('error')).resolves.toBeNull();
  client.setEx.mockRejectedValueOnce(new Error('synthetic set failure'));
  await expect(cacheSet('key', {})).resolves.toBeUndefined();
  expect(client.setEx).toHaveBeenCalledWith('key', 300, '{}');
  client.del.mockRejectedValueOnce(new Error('synthetic delete failure'));
  await expect(cacheDelete('key')).resolves.toBeUndefined();
  await cacheDelete('key');
  expect(client.del).toHaveBeenCalledWith('key');
});

it('deletes only matched keys and handles an empty or failed scan', async () => {
  const client = clients();
  (createClient as jest.Mock).mockReturnValue(client);
  await connectRedis();
  client.keys.mockResolvedValueOnce(['synthetic:a', 'synthetic:b']).mockResolvedValueOnce([]).mockRejectedValueOnce(new Error('synthetic lookup failure'));
  await cacheDeletePattern('synthetic:*');
  await cacheDeletePattern('synthetic:empty*');
  await cacheDeletePattern('synthetic:error*');
  expect(client.del).toHaveBeenCalledTimes(1);
  expect(client.del).toHaveBeenCalledWith(['synthetic:a', 'synthetic:b']);
});
