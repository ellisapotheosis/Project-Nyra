import winston from 'winston';
import config from '../config';

const logFormat = winston.format.combine(
  winston.format.timestamp({ format: 'YYYY-MM-DD HH:mm:ss' }),
  winston.format.errors({ stack: true }),
  winston.format.splat(),
  winston.format.json()
);

const consoleFormat = winston.format.combine(
  winston.format.colorize(),
  winston.format.timestamp({ format: 'YYYY-MM-DD HH:mm:ss' }),
  winston.format.printf(({ timestamp, level, message, ...meta }) => {
    let msg = `${timestamp} [${level}]: ${message}`;
    if (Object.keys(meta).length > 0) {
      msg += ` ${JSON.stringify(meta)}`;
    }
    return msg;
  })
);

export const logger = winston.createLogger({
  level: config.logging.level,
  format: logFormat,
  transports: [
    new winston.transports.Console({
      format: consoleFormat
    }),
    new winston.transports.File({
      filename: 'logs/error.log',
      level: 'error'
    }),
    new winston.transports.File({
      filename: 'logs/combined.log'
    })
  ]
});

// Winston re-emits asynchronous transport errors on the shared logger. A
// single listener prevents an unhandled error event while reporting degraded
// telemetry once per process/module instance. Never send the transport error
// object or message through a failing logger or to the fallback reporter.
let transportErrorReported = false;
logger.on('error', () => {
  if (transportErrorReported) return;
  transportErrorReported = true;
  try { console.error('[twentycrm] logger_transport_error'); }
  catch { /* Best-effort fixed degradation notice; do not recurse. */ }
});

export default logger;
