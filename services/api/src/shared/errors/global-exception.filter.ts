import {
  ArgumentsHost,
  BadRequestException,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Inject,
  Logger,
} from '@nestjs/common';
import { CLOCK, type Clock } from '../clock/clock';
import type { HttpRequest, HttpResponse } from '../http/http.types';
import { DomainError } from './domain-errors';

interface ErrorEnvelope {
  statusCode: number;
  code: string;
  message: string;
  details: unknown;
  path: string;
  timestamp: string;
}

@Catch()
export class GlobalExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(GlobalExceptionFilter.name);

  constructor(@Inject(CLOCK) private readonly clock: Clock) {}

  catch(exception: unknown, host: ArgumentsHost): void {
    const http = host.switchToHttp();
    const response = http.getResponse<HttpResponse>();
    const request = http.getRequest<HttpRequest>();
    const envelope = this.toEnvelope(exception, request.originalUrl || request.url);
    if (envelope.statusCode === HttpStatus.INTERNAL_SERVER_ERROR) {
      this.logger.error('Unhandled request error', exception instanceof Error ? exception.stack : undefined);
    }
    response.status(envelope.statusCode).json(envelope);
  }

  private toEnvelope(exception: unknown, path: string): ErrorEnvelope {
    if (exception instanceof DomainError) {
      return this.envelope(exception.statusCode, exception.code, exception.message, exception.details, path);
    }
    if (exception instanceof BadRequestException) {
      const body = exception.getResponse();
      const details = typeof body === 'object' && body !== null && 'message' in body
        ? (body as { message: unknown }).message
        : body;
      return this.envelope(400, 'VALIDATION_ERROR', 'Request validation failed', details, path);
    }
    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      const code = this.codeForStatus(status);
      const body = exception.getResponse();
      const message = typeof body === 'object' && body !== null && 'message' in body
        ? String((body as { message: unknown }).message)
        : exception.message;
      return this.envelope(status, code, message, null, path);
    }
    return this.envelope(500, 'INTERNAL_ERROR', 'An unexpected error occurred', null, path);
  }

  private codeForStatus(status: number): string {
    switch (status) {
      case 400: return 'VALIDATION_ERROR';
      case 401: return 'UNAUTHORIZED';
      case 403: return 'FORBIDDEN';
      case 404: return 'NOT_FOUND';
      case 409: return 'CONFLICT';
      default: return 'INTERNAL_ERROR';
    }
  }

  private envelope(
    statusCode: number,
    code: string,
    message: string,
    details: unknown,
    path: string,
  ): ErrorEnvelope {
    return { statusCode, code, message, details, path, timestamp: this.clock.now().toISOString() };
  }
}
