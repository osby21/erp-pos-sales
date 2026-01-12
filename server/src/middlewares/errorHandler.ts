import { Request, Response, NextFunction } from 'express';

// Tipos de errores de la aplicación
export class AppError extends Error {
  public statusCode: number;
  public code: string | null;
  public isOperational: boolean;

  constructor(message: string, statusCode: number = 500, code: string | null = null) {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
    this.isOperational = true;

    Error.captureStackTrace(this, this.constructor);
  }
}

// Manejador de errores centralizado
export const errorHandler = (
  err: Error,
  req: Request,
  res: Response,
  _next: NextFunction
): void => {
  let statusCode = err instanceof AppError ? err.statusCode : 500;
  let message = err.message || 'Error interno del servidor';
  let code = err instanceof AppError ? err.code : 'INTERNAL_ERROR';

  // Errores de Prisma
  if ('code' in err) {
    const prismaError = err as any;
    if (prismaError.code === 'P2002') {
      statusCode = 409;
      message = 'Ya existe un registro con esos valores únicos';
      code = 'DUPLICATE_ENTRY';
    }
    if (prismaError.code === 'P2025') {
      statusCode = 404;
      message = 'Registro no encontrado';
      code = 'NOT_FOUND';
    }
  }

  // Errores de validación
  if (err.name === 'ValidationError') {
    statusCode = 400;
    message = 'Error de validación';
    code = 'VALIDATION_ERROR';
  }

  // Errores de JWT
  if (err.name === 'JsonWebTokenError') {
    statusCode = 401;
    message = 'Token inválido';
    code = 'INVALID_TOKEN';
  }

  if (err.name === 'TokenExpiredError') {
    statusCode = 401;
    message = 'Token expirado';
    code = 'TOKEN_EXPIRED';
  }

  const errorResponse: any = {
    success: false,
    message,
    code,
  };

  if (process.env.NODE_ENV === 'development') {
    errorResponse.stack = err.stack;
  }

  // Registrar errores 500
  if (statusCode >= 500) {
    console.error('Error del servidor:', {
      message: err.message,
      stack: err.stack,
      url: req.url,
      method: req.method,
    });
  }

  res.status(statusCode).json(errorResponse);
};

// Ruta no encontrada
export const notFoundHandler = (req: Request, res: Response): void => {
  res.status(404).json({
    success: false,
    message: `Ruta no encontrada: ${req.url}`,
    code: 'NOT_FOUND',
  });
};

// Wrapper para funciones async
export const asyncHandler = (
  fn: (req: Request, res: Response, next: NextFunction) => Promise<any>
) => {
  return (req: Request, res: Response, next: NextFunction): void => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
};
