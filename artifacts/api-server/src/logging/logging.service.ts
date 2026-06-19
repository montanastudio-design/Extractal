import { Injectable, LoggerService } from '@nestjs/common';
import * as winston from 'winston';

@Injectable()
export class LoggingService implements LoggerService {
  private readonly logger: winston.Logger;

  constructor() {
    const { combine, timestamp, errors, json, colorize, printf } = winston.format;

    const consoleFormat = combine(
      colorize({ all: true }),
      timestamp({ format: 'YYYY-MM-DD HH:mm:ss' }),
      printf(({ level, message, timestamp: ts, context, ...meta }) => {
        const ctx = context ? `[${context}]` : '';
        const metaStr = Object.keys(meta).length ? ` ${JSON.stringify(meta)}` : '';
        return `${ts} ${level} ${ctx} ${message}${metaStr}`;
      }),
    );

    const jsonFormat = combine(
      timestamp(),
      errors({ stack: true }),
      json(),
    );

    this.logger = winston.createLogger({
      level: process.env.NODE_ENV === 'production' ? 'warn' : 'debug',
      transports: [
        new winston.transports.Console({
          format: process.env.NODE_ENV === 'production' ? jsonFormat : consoleFormat,
        }),
      ],
    });
  }

  log(message: string, context?: string) {
    this.logger.info(message, { context });
  }

  error(message: string, trace?: string, context?: string) {
    this.logger.error(message, { trace, context });
  }

  warn(message: string, context?: string) {
    this.logger.warn(message, { context });
  }

  debug(message: string, context?: string) {
    this.logger.debug(message, { context });
  }

  verbose(message: string, context?: string) {
    this.logger.verbose(message, { context });
  }

  security(message: string, meta?: Record<string, any>) {
    this.logger.warn(message, { type: 'SECURITY', ...meta });
  }

  audit(action: string, resource: string, meta?: Record<string, any>) {
    this.logger.info(`AUDIT: ${action} on ${resource}`, { type: 'AUDIT', action, resource, ...meta });
  }
}
