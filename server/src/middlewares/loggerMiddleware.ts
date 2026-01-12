import winston from 'winston';
import { v4 as uuidv4 } from 'uuid';
import { Request, Response, NextFunction } from 'express';

// Formato de logs
const logFormat = winston.format.combine(
  winston.format.timestamp({ format: 'YYYY-MM-DD HH:mm:ss' }),
  winston.format.errors({ stack: true }),
  winston.format.printf(({ level, message, timestamp, stack, ...metadata }) => {
    let log = `${timestamp} [${level.toUpperCase()}]: ${message}`;
    if (Object.keys(metadata).length > 0) {
      log += ` ${JSON.stringify(metadata)}`;
    }
    if (stack) {
      log += `\n${stack}`;
    }
    return log;
  })
);

// Logger
const logger = winston.createLogger({
  level: process.env.LOG_LEVEL || 'info',
  format: logFormat,
  transports: [
    new winston.transports.Console({
      format: winston.format.combine(winston.format.colorize(), logFormat),
    }),
    new winston.transports.File({
      filename: 'logs/error.log',
      level: 'error',
      maxsize: 5242880,
      maxFiles: 5,
    }),
    new winston.transports.File({
      filename: 'logs/combined.log',
      maxsize: 5242880,
      maxFiles: 5,
    }),
  ],
});

// Request logger
export const requestLogger = (req: Request, res: Response, next: NextFunction): void => {
  const requestId = uuidv4();
  (req as any).requestId = requestId;
  const start = Date.now();

  res.on('finish', () => {
    const duration = Date.now() - start;
    const logData = {
      requestId,
      method: req.method,
      url: req.originalUrl,
      status: res.statusCode,
      duration: `${duration}ms`,
      userAgent: req.get('user-agent'),
      ip: req.ip,
    };

    if (res.statusCode >= 400) {
      logger.warn('HTTP Request', logData);
    } else {
      logger.info('HTTP Request', logData);
    }
  });

  next();
};

// Audit logger
export const auditLogger = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  const originalSend = res.send;

  res.send = function (body: any) {
    const user = (req as any).user;
    if (user && shouldAudit(req.method, req.originalUrl)) {
      const auditData = {
        userId: user.id,
        action: `${req.method} ${req.originalUrl.split('/').slice(3).join('/')}`,
        entity: getEntityFromUrl(req.originalUrl),
        entityId: extractEntityId(req.originalUrl),
        oldValues: (req.body as any).oldValues || null,
        newValues: sanitizeData(req.body),
        ipAddress: req.ip,
        userAgent: req.get('user-agent') || null,
      };

      logAudit(auditData);
    }

    return originalSend.call(res, body);
  };

  next();
};

// Funciones auxiliares
function shouldAudit(method: string, url: string): boolean {
  const auditMethods = ['POST', 'PUT', 'PATCH', 'DELETE'];
  const auditEndpoints = [
    '/users', '/products', '/inventory', '/sales',
    '/purchases', '/config', '/counts'
  ];

  return auditMethods.includes(method) &&
    auditEndpoints.some(endpoint => url.includes(endpoint));
}

function getEntityFromUrl(url: string): string {
  const parts = url.split('/');
  return parts[3] || 'unknown';
}

function extractEntityId(url: string): number | null {
  const matches = url.match(/\/(\d+)/);
  return matches ? parseInt(matches[1]) : null;
}

function sanitizeData(data: any): any {
  const sanitized = { ...data };
  delete sanitized.password;
  delete sanitized.refreshToken;
  delete sanitized.token;
  return sanitized;
}

async function logAudit(data: {
  userId: number;
  action: string;
  entity: string;
  entityId: number | null;
  oldValues: any;
  newValues: any;
  ipAddress: string | undefined;
  userAgent: string | null;
}): Promise<void> {
  try {
    const { PrismaClient } = await import('@prisma/client');
    const prisma = new PrismaClient();

    await prisma.auditLog.create({
      data: {
        userId: data.userId,
        action: data.action,
        entity: data.entity,
        entityId: data.entityId,
        oldValues: data.oldValues,
        newValues: data.newValues,
        ipAddress: data.ipAddress,
        userAgent: data.userAgent,
      },
    });
  } catch (error) {
    logger.error('Error al registrar auditoría:', error);
  }
}

export { logger };
