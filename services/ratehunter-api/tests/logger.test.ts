import { logger } from '../src/utils/logger';

it('formats synthetic log records and metadata without a database or external service', () => {
  const consoleTransport = logger.transports.find(transport => transport.constructor.name === 'Console');
  expect(consoleTransport).toBeDefined();
  const format = consoleTransport!.format!;
  const withMetadata = format.transform({ [Symbol.for('level')]: 'info', level: 'info', message: 'synthetic message', count: 3 }, format.options);
  expect(String((withMetadata as any)[Symbol.for('message')])).toContain('synthetic message');
  expect(String((withMetadata as any)[Symbol.for('message')])).toContain('"count": 3');
  const noMetadata = format.transform({ [Symbol.for('level')]: 'info', level: 'info', message: 'synthetic plain' }, format.options);
  expect(String((noMetadata as any)[Symbol.for('message')])).toContain('synthetic plain');
});

afterAll(() => { logger.close(); });
