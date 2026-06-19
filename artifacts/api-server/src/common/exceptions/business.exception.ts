import { HttpException, HttpStatus } from '@nestjs/common';

export class BusinessException extends HttpException {
  constructor(
    message: string,
    public readonly errorCode: string,
    statusCode: HttpStatus = HttpStatus.BAD_REQUEST,
    public readonly details?: any,
  ) {
    super({ message, errorCode, details }, statusCode);
  }
}

export class NotFoundException extends BusinessException {
  constructor(resource: string, id?: string) {
    const msg = id ? `${resource} with id '${id}' not found` : `${resource} not found`;
    super(msg, 'NOT_FOUND', HttpStatus.NOT_FOUND);
  }
}

export class ConflictException extends BusinessException {
  constructor(message: string) {
    super(message, 'CONFLICT', HttpStatus.CONFLICT);
  }
}

export class ForbiddenException extends BusinessException {
  constructor(message = 'Access denied') {
    super(message, 'FORBIDDEN', HttpStatus.FORBIDDEN);
  }
}

export class UnauthorizedException extends BusinessException {
  constructor(message = 'Unauthorized') {
    super(message, 'UNAUTHORIZED', HttpStatus.UNAUTHORIZED);
  }
}

export class ValidationException extends BusinessException {
  constructor(details: any) {
    super('Validation failed', 'VALIDATION_ERROR', HttpStatus.UNPROCESSABLE_ENTITY, details);
  }
}
