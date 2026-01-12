import dotenv from 'dotenv';

// Load environment variables first
dotenv.config();

import express, { Application, Request, Response, NextFunction } from 'express';
import cors from 'cors';
import helmet from 'helmet';
import compression from 'compression';
import morgan from 'morgan';
import rateLimit from 'express-rate-limit';
import { errorHandler } from './middlewares/errorHandler';
import { requestLogger, logger } from './middlewares/loggerMiddleware';
import { PrismaClient } from '@prisma/client';

// Rutas
import authRoutes from './routes/auth.routes';
import productRoutes from './routes/product.routes';
import inventoryRoutes from './routes/inventory.routes';
import saleRoutes from './routes/sale.routes';
import purchaseRoutes from './routes/purchase.routes';
import clientRoutes from './routes/client.routes';
import supplierRoutes from './routes/supplier.routes';
import reportRoutes from './routes/report.routes';
import configRoutes from './routes/config.routes';
import countRoutes from './routes/count.routes';
import accountRoutes from './routes/account.routes';

const prisma = new PrismaClient({
  log: process.env.NODE_ENV === 'development' ? ['query', 'error', 'warn'] : ['error'],
});

const app: Application = express();
const PORT = process.env.PORT || 5000;

// Configuración de seguridad
app.use(helmet({
  crossOriginResourcePolicy: { policy: 'cross-origin' },
  contentSecurityPolicy: false,
}));

// CORS
app.use(cors({
  origin: process.env.CORS_ORIGIN || 'http://localhost:3000',
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization'],
}));

// Rate limiting
const limiter = rateLimit({
  windowMs: parseInt(process.env.RATE_LIMIT_WINDOW_MS || '900000') || 15 * 60 * 1000,
  max: parseInt(process.env.RATE_LIMIT_MAX_REQUESTS || '100') || 100,
  message: { success: false, message: 'Demasiadas solicitudes' },
});
app.use('/api/', limiter);

// Compresión
app.use(compression());

// Parsing
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

// Logging
if (process.env.NODE_ENV !== 'test') {
  app.use(morgan('combined'));
}

// Request logging
app.use(requestLogger);

// Prisma disponible en solicitudes
app.use((req: Request, _res: Response, next: NextFunction) => {
  (req as any).prisma = prisma;
  next();
});

// Rutas API
app.use('/api/auth', authRoutes);
app.use('/api/products', productRoutes);
app.use('/api/inventory', inventoryRoutes);
app.use('/api/sales', saleRoutes);
app.use('/api/purchases', purchaseRoutes);
app.use('/api/clients', clientRoutes);
app.use('/api/suppliers', supplierRoutes);
app.use('/api/reports', reportRoutes);
app.use('/api/config', configRoutes);
app.use('/api/counts', countRoutes);
app.use('/api/accounts', accountRoutes);

// Health check
app.get('/api/health', (_req: Request, res: Response) => {
  res.json({
    success: true,
    message: 'Servidor ERP funcionando correctamente',
    timestamp: new Date().toISOString(),
  });
});

// 404
app.use((_req: Request, res: Response) => {
  res.status(404).json({
    success: false,
    message: 'Ruta no encontrada',
  });
});

// Error handler
app.use(errorHandler);

// Iniciar servidor
const startServer = async (): Promise<void> => {
  try {
    await prisma.$connect();
    console.log('✅ Conexión a base de datos establecida');

    await checkSequences(prisma);

    app.listen(PORT, () => {
      console.log(`🚀 Servidor ejecutándose en puerto ${PORT}`);
      console.log(`📋 API disponible en: http://localhost:${PORT}/api`);
    });
  } catch (error) {
    console.error('❌ Error al iniciar servidor:', error);
    process.exit(1);
  }
};

async function checkSequences(prisma: PrismaClient): Promise<void> {
  const sequences = [
    { name: 'purchase', prefix: 'OC', current: 0 },
    { name: 'sale', prefix: 'FAC', current: 0 },
    { name: 'transfer', prefix: 'TR', current: 0 },
    { name: 'count', prefix: 'CNT', current: 0 },
  ];

  for (const seq of sequences) {
    try {
      const existing = await prisma.sequence.findUnique({ where: { name: seq.name } });
      if (!existing) {
        await prisma.sequence.create({
          data: { name: seq.name, prefix: seq.prefix, current: seq.current },
        });
        console.log(`✅ Secuencia '${seq.name}' creada`);
      }
    } catch {
      // Ignorar errores duplicados
    }
  }
}

// Graceful shutdown
process.on('SIGTERM', async () => {
  console.log('🛑 SIGTERM recibido');
  await prisma.$disconnect();
  process.exit(0);
});

process.on('SIGINT', async () => {
  console.log('🛑 SIGINT recibido');
  await prisma.$disconnect();
  process.exit(0);
});

startServer();

export default app;
export { logger };
