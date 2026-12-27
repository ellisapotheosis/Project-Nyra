import { PrismaClient } from '@prisma/client';

jest.mock('@prisma/client', () => ({ PrismaClient: jest.fn() }));
jest.mock('../src/utils/logger', () => ({ logger: { info: jest.fn(), error: jest.fn(), debug: jest.fn() } }));

const createMockDb = () => ({ $connect: jest.fn().mockResolvedValue(undefined), $disconnect: jest.fn().mockResolvedValue(undefined), $on: jest.fn() });

afterEach(() => { process.env.NODE_ENV = 'test'; jest.clearAllMocks(); });

it('connects and disconnects via the configured database client, propagating failures', async () => {
  const client = createMockDb();
  (PrismaClient as jest.Mock).mockReturnValue(client);
  const db = require('../src/config/database');
  await db.connectDatabase();
  await db.disconnectDatabase();
  expect(client.$connect).toHaveBeenCalledTimes(1);
  expect(client.$disconnect).toHaveBeenCalledTimes(1);
  client.$connect.mockRejectedValueOnce(new Error('synthetic connect failure'));
  client.$disconnect.mockRejectedValueOnce(new Error('synthetic disconnect failure'));
  await expect(db.connectDatabase()).rejects.toThrow('synthetic connect failure');
  await expect(db.disconnectDatabase()).rejects.toThrow('synthetic disconnect failure');
});

it('does not log raw query text or bound values even in development', () => {
  jest.isolateModules(() => {
    process.env.NODE_ENV = 'development';
    const { PrismaClient: isolatedPrisma } = require('@prisma/client');
    const { logger: isolatedLogger } = require('../src/utils/logger');
    const client = createMockDb();
    isolatedPrisma.mockReturnValue(client);
    require('../src/config/database');
    const callback = client.$on.mock.calls[0]?.[1];
    expect(callback).toEqual(expect.any(Function));
    callback({ query: 'SELECT synthetic_value', params: '["synthetic-private"]', duration: 3 });
    expect(isolatedLogger.debug).toHaveBeenCalledWith('Query:', { duration: '3ms' });
    expect(JSON.stringify(isolatedLogger.debug.mock.calls)).not.toContain('synthetic-private');
    expect(JSON.stringify(isolatedLogger.debug.mock.calls)).not.toContain('SELECT synthetic_value');
  });
});
