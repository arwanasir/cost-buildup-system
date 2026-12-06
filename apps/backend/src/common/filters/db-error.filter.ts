import {
  ArgumentsHost,
  Catch,
  HttpException,
  HttpStatus,
} from '@nestjs/common';
import { BaseExceptionFilter } from '@nestjs/core';

/** Postgres "invalid_text_representation" — e.g. a malformed UUID in a path. */
const INVALID_TEXT_REPRESENTATION = '22P02';

function pgCode(err: any): string | undefined {
  return err?.code ?? err?.cause?.code;
}

/**
 * Maps malformed-identifier database errors to a 400 instead of leaking a 500.
 * Everything else falls through to Nest's default handling.
 */
@Catch()
export class DbErrorFilter extends BaseExceptionFilter {
  catch(exception: unknown, host: ArgumentsHost) {
    if (
      !(exception instanceof HttpException) &&
      pgCode(exception) === INVALID_TEXT_REPRESENTATION
    ) {
      const res = host.switchToHttp().getResponse();
      res.status(HttpStatus.BAD_REQUEST).json({
        statusCode: HttpStatus.BAD_REQUEST,
        error: 'Bad Request',
        message: 'Invalid identifier or value format.',
      });
      return;
    }
    super.catch(exception, host);
  }
}
