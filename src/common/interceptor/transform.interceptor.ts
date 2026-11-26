import {
  Injectable,
  NestInterceptor,
  ExecutionContext,
  CallHandler,
} from '@nestjs/common';
import { Observable } from 'rxjs';
import { map } from 'rxjs/operators';

interface ApiResponse<T = unknown> {
  success: true;
  statusCode: number;
  message?: string;
  data?: T;
  pagination?: {
    total: number;
    page: number;
    limit: number;
    totalPages: number;
  };
}

interface ResponseMetadata {
  message?: string;
  data?: unknown;
  pagination?: ApiResponse['pagination'];
}

@Injectable()
export class TransformInterceptor implements NestInterceptor {
  intercept(
    context: ExecutionContext,
    next: CallHandler,
  ): Observable<ApiResponse> {
    const response = context.switchToHttp().getResponse();

    return next.handle().pipe(
      map((result: unknown): ApiResponse => {
        const statusCode = response.statusCode;

        if (
          typeof result === 'object' &&
          result !== null &&
          !Array.isArray(result) &&
          'success' in result &&
          typeof result.success === 'boolean'
        ) {
          return {
            ...result,
            statusCode,
          } as ApiResponse;
        }

        if (
          typeof result === 'object' &&
          result !== null &&
          !Array.isArray(result) &&
          ('data' in result || 'pagination' in result)
        ) {
          const metadata = result as ResponseMetadata;

          return {
            success: true,
            statusCode,
            ...(metadata.message && { message: metadata.message }),
            ...(metadata.data !== undefined && { data: metadata.data }),
            ...(metadata.pagination && {
              pagination: metadata.pagination,
            }),
          };
        }

        return {
          success: true,
          statusCode,
          data: result,
        };
      }),
    );
  }
}
