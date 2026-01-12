import { Router, Request, Response, NextFunction } from 'express';
import { body, validationResult } from 'express-validator';
import { PrismaClient, CountStatus, MovementType } from '@prisma/client';
import { authenticateToken, AuthenticationRequest } from '../middlewares/authMiddleware';
import { asyncHandler, AppError } from '../middlewares/errorHandler';

const router = Router();
const prisma = new PrismaClient();

const validateRequest = (req: Request, res: Response, next: NextFunction): void => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    res.status(400).json({ success: false, errors: errors.array() });
    return;
  }
  next();
};

// Interfaz para el cuerpo de la solicitud de conteo
interface CountCreateBody {
  warehouseId: number;
  locationId?: number;
  type: 'TOTAL' | 'PARCIAL' | 'CICLICO';
  observations?: string;
}

// Interfaz para items de conteo
interface CountItemBody {
  productId: number;
  countedQuantity: number;
  notes?: string;
}

// Obtener todos los conteos
router.get('/', authenticateToken, asyncHandler(async (req: Request, res: Response) => {
  const { status, warehouseId } = req.query;
  
  const where: any = {};
  if (status) where.status = status;
  if (warehouseId) where.warehouseId = parseInt(warehouseId as string);
  
  const [counts, total] = await Promise.all([
    prisma.physicalCount.findMany({
      where,
      include: {
        warehouse: true,
        user: {
          select: { id: true, firstName: true, lastName: true }
        },
        items: {
          include: {
            product: true
          }
        }
      },
      orderBy: { createdAt: 'desc' }
    }),
    prisma.physicalCount.count({ where }),
  ]);
  
  res.json({
    success: true,
    data: counts,
    pagination: { total }
  });
}));

// Obtener conteo por ID
router.get('/:id', authenticateToken, asyncHandler(async (req: Request, res: Response) => {
  const { id } = req.params;
  
  const count = await prisma.physicalCount.findUnique({
    where: { id: parseInt(id) },
    include: {
      warehouse: true,
      user: {
        select: { id: true, firstName: true, lastName: true, email: true }
      },
      items: {
        include: {
          product: {
            include: {
              category: true
            }
          }
        }
      }
    }
  });
  
  if (!count) {
    throw new AppError('Conteo no encontrado', 404, 'NOT_FOUND');
  }
  
  res.json({ success: true, data: count });
}));

// Crear nuevo conteo de inventario
router.post('/', [
  authenticateToken,
  body('warehouseId').isInt().withMessage('Almacén requerido'),
  body('type').isIn(['TOTAL', 'PARCIAL', 'CICLICO']).withMessage('Tipo inválido'),
  validateRequest,
], asyncHandler(async (req: AuthenticationRequest, res: Response) => {
  const body: CountCreateBody = req.body;
  const userId = req.user!.id;
  
  // Generar código de conteo
  const lastCount = await prisma.physicalCount.findFirst({
    orderBy: { id: 'desc' }
  });
  const nextId = (lastCount?.id || 0) + 1;
  const code = `CNT-${nextId.toString().padStart(6, '0')}`;
  
  const count = await prisma.physicalCount.create({
    data: {
      code,
      warehouseId: body.warehouseId,
      userId,
      status: CountStatus.DRAFT,
      observations: body.observations || null
    },
    include: {
      warehouse: true,
      user: {
        select: { id: true, firstName: true, lastName: true }
      }
    }
  });
  
  res.status(201).json({ success: true, data: count });
}));

// Iniciar conteo con productos del almacén
router.post('/:id/start', [
  authenticateToken,
  validateRequest,
], asyncHandler(async (req: AuthenticationRequest, res: Response) => {
  const { id } = req.params;
  const { includeZeroStock } = req.body;
  
  const existingCount = await prisma.physicalCount.findUnique({
    where: { id: parseInt(id) },
    include: { items: true }
  });
  
  if (!existingCount) {
    throw new AppError('Conteo no encontrado', 404, 'NOT_FOUND');
  }
  
  if (existingCount.status !== CountStatus.DRAFT) {
    throw new AppError('El conteo ya ha sido iniciado o completado', 400, 'INVALID_STATUS');
  }
  
  // Obtener inventario actual del almacén
  const inventory = await prisma.productLocation.findMany({
    where: { warehouseId: existingCount.warehouseId },
    include: {
      product: true
    }
  });
  
  // Crear items de conteo
  const countItemsData = inventory
    .filter(inv => includeZeroStock || inv.quantity > 0)
    .map(inv => ({
      countId: parseInt(id),
      productId: inv.productId,
      systemStock: inv.quantity,
      countedStock: 0,
      difference: -inv.quantity,
      isCounted: false
    }));
  
  // Si es conteo total, agregar productos que no están en inventario
  if ((existingCount as any).type === 'TOTAL') {
    const allProducts = await prisma.product.findMany({
      where: { isActive: true },
      select: { id: true, name: true }
    });
    
    const existingProductIds = inventory.map(inv => inv.productId);
    const missingProducts = allProducts.filter(p => !existingProductIds.includes(p.id));
    
    const missingItems = missingProducts.map(product => ({
      countId: parseInt(id),
      productId: product.id,
      systemStock: 0,
      countedStock: 0,
      difference: 0,
      isCounted: false
    }));
    
    countItemsData.push(...missingItems);
  }
  
  // Bulk insert de items
  if (countItemsData.length > 0) {
    await prisma.countItem.createMany({
      data: countItemsData
    });
  }
  
  // Actualizar estado
  const count = await prisma.physicalCount.update({
    where: { id: parseInt(id) },
    data: { status: CountStatus.IN_PROGRESS, startedAt: new Date() },
    include: {
      warehouse: true,
      items: {
        include: {
          product: true
        }
      }
    }
  });
  
  res.json({ success: true, data: count });
}));

// Registrar conteo de un producto
router.post('/:id/items', [
  authenticateToken,
  body('productId').isInt().withMessage('Producto requerido'),
  body('countedQuantity').isInt().withMessage('Cantidad contada requerida'),
  validateRequest,
], asyncHandler(async (req: AuthenticationRequest, res: Response) => {
  const { id } = req.params;
  const body: CountItemBody = req.body;
  
  const count = await prisma.physicalCount.findUnique({
    where: { id: parseInt(id) },
    include: { items: true }
  });
  
  if (!count) {
    throw new AppError('Conteo no encontrado', 404, 'NOT_FOUND');
  }
  
  if (count.status !== CountStatus.IN_PROGRESS) {
    throw new AppError('El conteo no está en proceso', 400, 'INVALID_STATUS');
  }
  
  // Buscar item existente
  const existingItem = await prisma.countItem.findFirst({
    where: {
      countId: parseInt(id),
      productId: body.productId
    }
  });
  
  if (!existingItem) {
    throw new AppError('Producto no encontrado en el conteo', 404, 'NOT_FOUND');
  }
  
  // Obtener stock actual del sistema
  const inventory = await prisma.productLocation.findFirst({
    where: {
      productId: body.productId,
      warehouseId: count.warehouseId
    }
  });
  
  const systemStock = inventory?.quantity || 0;
  const difference = body.countedQuantity - systemStock;
  
  // Actualizar item
  const item = await prisma.countItem.update({
    where: { id: existingItem.id },
    data: {
      countedStock: body.countedQuantity,
      systemStock,
      difference,
      isCounted: true,
      countedAt: new Date()
    },
    include: {
      product: true
    }
  });
  
  // Verificar si todos los items han sido contados
  const pendingItems = await prisma.countItem.count({
    where: {
      countId: parseInt(id),
      isCounted: false
    }
  });
  
  if (pendingItems === 0) {
    await prisma.physicalCount.update({
      where: { id: parseInt(id) },
      data: { status: CountStatus.COMPLETED, completedAt: new Date() }
    });
  }
  
  res.json({ success: true, data: item });
}));

// Aplicar ajustes del conteo al inventario
router.post('/:id/apply', [
  authenticateToken,
], asyncHandler(async (req: AuthenticationRequest, res: Response) => {
  const { id } = req.params;
  const userId = req.user!.id;
  
  const count = await prisma.physicalCount.findUnique({
    where: { id: parseInt(id) },
    include: {
      items: true,
      warehouse: true
    }
  });
  
  if (!count) {
    throw new AppError('Conteo no encontrado', 404, 'NOT_FOUND');
  }
  
  if (count.status !== CountStatus.COMPLETED) {
    throw new AppError('El conteo debe estar completado antes de aplicar ajustes', 400, 'INVALID_STATUS');
  }
  
  // Filtrar solo items con diferencias
  const itemsWithDifferences = count.items.filter(item => item.difference !== 0);
  
  const result = await prisma.$transaction(async (tx) => {
    const adjustments = [];
    
    for (const item of itemsWithDifferences) {
      // Registrar movimiento de ajuste
      const difference = item.difference ?? 0;
      const movementType: MovementType = difference > 0 ? MovementType.IN_ADJUSTMENT : MovementType.OUT_ADJUSTMENT;
      await tx.inventoryMovement.create({
        data: {
          productId: item.productId,
          warehouseId: count.warehouseId,
          type: movementType,
          quantity: Math.abs(difference),
          previousStock: item.systemStock || 0,
          newStock: item.countedStock || 0,
          observations: `Ajuste por conteo #${count.code}`,
          userId
        }
      });
      
      // Actualizar o crear inventario
      const existingInventory = await tx.productLocation.findFirst({
        where: {
          productId: item.productId,
          warehouseId: count.warehouseId
        }
      });
      
      const newQuantity = (existingInventory?.quantity || 0) + difference;
      
      if (existingInventory) {
        await tx.productLocation.update({
          where: { id: existingInventory.id },
          data: { quantity: Math.max(0, newQuantity) }
        });
      } else {
        await tx.productLocation.create({
          data: {
            productId: item.productId,
            warehouseId: count.warehouseId,
            locationId: null,
            quantity: Math.max(0, newQuantity)
          }
        });
      }
      
      // Actualizar stock del producto
      await tx.product.update({
        where: { id: item.productId },
        data: { stock: Math.max(0, newQuantity) }
      });
      
      // Crear entrada de kardex
      await tx.kardexEntry.create({
        data: {
          productId: item.productId,
          date: new Date(),
          type: movementType,
          documentNo: count.code,
          inQuantity: difference > 0 ? Math.abs(difference) : 0,
          outQuantity: difference < 0 ? Math.abs(difference) : 0,
          balance: item.countedStock || 0,
          unitCost: 0,
          totalCost: 0
        }
      });
      
      adjustments.push({
        productId: item.productId,
        systemStock: item.systemStock,
        countedStock: item.countedStock,
        difference
      });
    }
    
    // Actualizar estado del conteo
    await tx.physicalCount.update({
      where: { id: parseInt(id) },
      data: { status: CountStatus.APPLIED, appliedAt: new Date() }
    });
    
    return { adjustments, count: adjustments.length };
  });
  
  res.json({
    success: true,
    message: 'Ajustes aplicados correctamente',
    appliedAdjustments: result.count,
    adjustments: result.adjustments
  });
}));

// Obtener resumen del conteo
router.get('/:id/summary', authenticateToken, asyncHandler(async (req: Request, res: Response) => {
  const { id } = req.params;
  
  const count = await prisma.physicalCount.findUnique({
    where: { id: parseInt(id) },
    include: { items: true }
  });
  
  if (!count) {
    throw new AppError('Conteo no encontrado', 404, 'NOT_FOUND');
  }
  
  const summary = {
    totalItems: count.items.length,
    countedItems: count.items.filter(i => i.isCounted).length,
    pendingItems: count.items.filter(i => !i.isCounted).length,
    reconciledItems: count.items.filter(i => i.isCounted && i.difference === 0).length,
    differenceItems: count.items.filter(i => i.isCounted && i.difference !== 0).length,
    positiveDifferences: count.items.filter(i => (i.difference ?? 0) > 0).length,
    negativeDifferences: count.items.filter(i => (i.difference ?? 0) < 0).length,
    totalPositiveDifference: count.items
      .filter(i => (i.difference ?? 0) > 0)
      .reduce((sum, i) => sum + Math.abs(i.difference ?? 0), 0),
    totalNegativeDifference: count.items
      .filter(i => (i.difference ?? 0) < 0)
      .reduce((sum, i) => sum + Math.abs(i.difference ?? 0), 0)
  };
  
  res.json({
    success: true,
    data: {
      id: count.id,
      code: count.code,
      type: (count as any).type,
      status: count.status,
      warehouseId: count.warehouseId,
      createdAt: count.createdAt,
      summary
    }
  });
}));

// Cancelar conteo
router.patch('/:id/cancel', [
  authenticateToken,
], asyncHandler(async (req: AuthenticationRequest, res: Response) => {
  const { id } = req.params;
  
  const count = await prisma.physicalCount.findUnique({
    where: { id: parseInt(id) },
    include: {
      warehouse: true,
      items: true
    }
  });
  
  if (!count) {
    throw new AppError('Conteo no encontrado', 404, 'NOT_FOUND');
  }
  
  if (count.status === CountStatus.APPLIED) {
    throw new AppError('No se puede cancelar un conteo ya aplicado', 400, 'INVALID_STATUS');
  }
  
  await prisma.physicalCount.update({
    where: { id: parseInt(id) },
    data: { status: CountStatus.CANCELLED }
  });
  
  res.json({ success: true, message: 'Conteo cancelado correctamente' });
}));

export default router;
