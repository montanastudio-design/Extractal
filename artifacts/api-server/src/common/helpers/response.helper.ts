export interface SuccessResponse<T = any> {
  success: true;
  message: string;
  data: T;
  meta?: any;
}

export interface ErrorResponse {
  success: false;
  message: string;
  errorCode: string;
  details?: any;
}

export function successResponse<T>(
  data: T,
  message = 'Success',
  meta?: any,
): SuccessResponse<T> {
  const response: SuccessResponse<T> = { success: true, message, data };
  if (meta !== undefined) response.meta = meta;
  return response;
}

export function errorResponse(
  message: string,
  errorCode: string,
  details?: any,
): ErrorResponse {
  const response: ErrorResponse = { success: false, message, errorCode };
  if (details !== undefined) response.details = details;
  return response;
}

export function paginatedResponse<T>(
  data: T[],
  total: number,
  page: number,
  limit: number,
  message = 'Success',
): SuccessResponse<T[]> {
  return successResponse(data, message, {
    total,
    page,
    limit,
    totalPages: Math.ceil(total / limit),
    hasNextPage: page * limit < total,
    hasPrevPage: page > 1,
  });
}
