import {
  ExceptionFilter,
  Catch,
  ArgumentsHost,
  HttpException,
  HttpStatus,
} from '@nestjs/common';
import { Request, Response } from 'express';
import { LoggingService } from '../../logging/logging.service';
import { BusinessException } from '../exceptions/business.exception';
import { errorResponse } from '../helpers/response.helper';

@Catch()
export class GlobalExceptionFilter implements ExceptionFilter {
  constructor(private readonly logger: LoggingService) {}

  catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request>();

    let statusCode = HttpStatus.INTERNAL_SERVER_ERROR;
    let message = 'Internal server error';
    let errorCode = 'INTERNAL_SERVER_ERROR';
    let details: any;

    if (exception instanceof BusinessException) {
      const exceptionResponse = exception.getResponse() as any;
      statusCode = exception.getStatus();
      message = exceptionResponse.message || exception.message;
      errorCode = exceptionResponse.errorCode || 'BUSINESS_ERROR';
      details = exceptionResponse.details;
    } else if (exception instanceof HttpException) {
      statusCode = exception.getStatus();
      const exceptionResponse = exception.getResponse();
      if (typeof exceptionResponse === 'string') {
        message = exceptionResponse;
      } else if (typeof exceptionResponse === 'object') {
        const resp = exceptionResponse as any;
        message = resp.message || exception.message;
        details = Array.isArray(resp.message) ? resp.message : undefined;
        if (details) message = 'Validation failed';
      }
      errorCode = this.mapHttpStatusToErrorCode(statusCode);
    } else if (exception instanceof Error) {
      this.logger.error(exception.message, exception.stack, 'GlobalExceptionFilter');
    }

    this.logger.error(
      `[${request.method}] ${request.url} → ${statusCode} ${message}`,
      undefined,
      'GlobalExceptionFilter',
    );

    response.status(statusCode).json(errorResponse(message, errorCode, details));
  }

  private mapHttpStatusToErrorCode(status: number): string {
    const map: Record<number, string> = {
      400: 'BAD_REQUEST',
      401: 'UNAUTHORIZED',
      403: 'FORBIDDEN',
      404: 'NOT_FOUND',
      409: 'CONFLICT',
      422: 'UNPROCESSABLE_ENTITY',
      429: 'TOO_MANY_REQUESTS',
      500: 'INTERNAL_SERVER_ERROR',
      503: 'SERVICE_UNAVAILABLE',
    };
    return map[status] || 'HTTP_ERROR';
  }
}
