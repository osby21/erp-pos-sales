import { Router, Request, Response } from 'express';
import { body, validationResult } from 'express-validator';
import { PrismaClient, PurchaseStatus } from '@prisma/client';
import { authenticateToken, AuthenticationRequest } from '../middlewares/authMiddleware';
import { asyncHandler, AppError } from '../middlewares/errorHandler';

const router = Router();
const prisma = new PrismaClient();

const validateRequest = (req: Request, res: Response, next: Function): void => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    res.status(400).json({ success: false, errors: errors.array() });
    return;
  }
  next();
};

// Interfaz para el cuerpo de la solicitud de compra
interface PurchaseCreateBody {
  supplierId: number;
  warehouseId: number;
  items: PurchaseItemBody[];
  observations?: string;
  expectedDate?: string;
}

interface PurchaseItemBody {
  productId: number;
  quantity: number;
  unitPrice: number;
}

// Interfaz para el cuerpo de recepción de compra
interface PurchaseReceiptBody {
  purchaseId: number;
  warehouseId: number;
  items: PurchaseReceiptItemBody[];
  observations?: string;
}

interface PurchaseReceiptItemBody {
  purchaseItemId?: number;
  productId: number;
  receivedQuantity: number;
  unitCost: number;
}

// Obtener todas las compras
router.get('/', authenticateToken, asyncHandler(async (req: Request, res: Response) => {
  const { status, supplierId, startDate, endDate } = req.query;
  
  const where: any = {};
  
  if (status) where.status = status;
  if (supplierId) where.supplierId = parseInt(supplierId as string);
  if (startDate || endDate) {
    where.createdAt = {};
    if (startDate) where.createdAt.gte = new Date(startDate as string);
    if (endDate) where.createdAt.lte = new Date(endDate as string);
  }
  
  const [purchases, total] = await Promise.all([
    prisma.purchase.findMany({
      where,
      include: {
        supplier: true,
        user: {
          select: { id: true, firstName: true, lastName: true, email: true }
        },
        warehouse: true,
        items: {
          include: {
            product: true
          }
        }
      },
      orderBy: { createdAt: 'desc' }
    }),
    prisma.purchase.count({ where }),
  ]);
  
  res.json({
    success: true,
    data: purchases,
    pagination: {
      total,
      totalPages: 1,
    },
  });
}));

// Obtener compra por ID
router.get('/:id', authenticateToken, asyncHandler(async (req: Request, res: Response) => {
  const { id } = req.params;
  
  const purchase = await prisma.purchase.findUnique({
    where: { id: parseInt(id) },
    include: {
      supplier: true,
      user: {
        select: { id: true, firstName: true, lastName: true, email: true }
      },
      warehouse: true,
      items: {
        include: {
          product: true
        }
      },
      accountPayables: {
        include: {
          payments: true
        }
      }
    }
  });
  
  if (!purchase) {
    throw new AppError('Orden de compra no encontrada', 404, 'NOT_FOUND');
  }
  
  res.json({ success: true, data: purchase });
}));

// Crear nueva orden de compra
router.post('/', [
  authenticateToken,
  body('supplierId').isInt().withMessage('Proveedor requerido'),
  body('warehouseId').isInt().withMessage('Almacén requerido'),
  body('items').isArray({ min: 1 }).withMessage('Items requeridos'),
  validateRequest,
], asyncHandler(async (req: AuthenticationRequest, res: Response) => {
  const body: PurchaseCreateBody = req.body;
  const userId = req.user!.id;
  
  // Calcular totales
  const itemsData = body.items.map(item => ({
    productId: item.productId,
    quantity: item.quantity,
    unitPrice: item.unitPrice,
    total: item.quantity * item.unitPrice
  }));
  
  const subtotal = itemsData.reduce((sum, item) => sum + item.total, 0);
  const taxAmount = subtotal * 0.18; // 18% de IVA por defecto
  const total = subtotal + taxAmount;
  
  const purchase = await prisma.purchase.create({
    data: {
      purchaseNo: `OC-${Date.now()}`,
      supplierId: body.supplierId,
      userId,
      warehouseId: body.warehouseId,
      observations: body.observations || null,
      expectedDate: body.expectedDate ? new Date(body.expectedDate) : null,
      status: PurchaseStatus.PENDING,
      subtotal,
      taxAmount,
      total,
      items: {
        create: itemsData
      }
    },
    include: {
      items: {
        include: {
          product: true
        }
      },
      supplier: true
    }
  });
  
  res.status(201).json({ success: true, data: purchase });
}));

// Actualizar orden de compra
router.put('/:id', [
  authenticateToken,
  validateRequest,
], asyncHandler(async (req: AuthenticationRequest, res: Response) => {
  const { id } = req.params;
  const body: Partial<PurchaseCreateBody> = req.body;
  
  const existingPurchase = await prisma.purchase.findUnique({
    where: { id: parseInt(id) },
    include: { items: true }
  });
  
  if (!existingPurchase) {
    throw new AppError('Orden de compra no encontrada', 404, 'NOT_FOUND');
  }
  
  if (existingPurchase.status !== PurchaseStatus.PENDING) {
    throw new AppError('Solo se pueden modificar órdenes pendientes', 400, 'INVALID_STATUS');
  }
  
  const purchase = await prisma.purchase.update({
    where: { id: parseInt(id) },
    data: {
      supplierId: body.supplierId,
      warehouseId: body.warehouseId,
      observations: body.observations,
      expectedDate: body.expectedDate ? new Date(body.expectedDate) : undefined
    },
    include: {
      items: {
        include: {
          product: true
        }
      },
      supplier: true
    }
  });
  
  res.json({ success: true, data: purchase });
}));

// Cambiar estado de orden de compra
router.patch('/:id/status', [
  authenticateToken,
  body('status').isIn(['PENDING', 'ORDERED', 'PARTIAL_RECEIVED', 'RECEIVED', 'CANCELLED']).withMessage('Estado no válido'),
  validateRequest,
], asyncHandler(async (req: AuthenticationRequest, res: Response) => {
  const { id } = req.params;
  const { status } = req.body;
  
  const existingPurchase = await prisma.purchase.findUnique({
    where: { id: parseInt(id) }
  });
  
  if (!existingPurchase) {
    throw new AppError('Orden de compra no encontrada', 404, 'NOT_FOUND');
  }
  
  // Validar transiciones de estado
  if (existingPurchase.status === PurchaseStatus.RECEIVED && status !== 'CANCELLED') {
    throw new AppError('No se puede cambiar el estado de una orden ya recibida', 400, 'INVALID_STATUS');
  }
  
  if (existingPurchase.status === PurchaseStatus.CANCELLED) {
    throw new AppError('No se puede modificar una orden cancelada', 400, 'INVALID_STATUS');
  }
  
  const purchase = await prisma.purchase.update({
    where: { id: parseInt(id) },
    data: { status: status as PurchaseStatus }
  });
  
  res.json({ success: true, data: purchase });
}));

// Recibir orden de compra
router.post('/receive', [
  authenticateToken,
  body('purchaseId').isInt().withMessage('ID de compra requerido'),
  body('warehouseId').isInt().withMessage('Almacén requerido'),
  body('items').isArray({ min: 1 }).withMessage('Items requeridos'),
  validateRequest,
], asyncHandler(async (req: AuthenticationRequest, res: Response) => {
  const body: PurchaseReceiptBody = req.body;
  const userId = req.user!.id;
  
  // Validar orden de compra
  const purchase = await prisma.purchase.findUnique({
    where: { id: body.purchaseId },
    include: { items: true }
  });
  
  if (!purchase) {
    throw new AppError('Orden de compra no encontrada', 404, 'NOT_FOUND');
  }
  
  if (purchase.status === PurchaseStatus.RECEIVED) {
    throw new AppError('Esta orden ya ha sido recibida completamente', 400, 'ALREADY_RECEIVED');
  }
  
  const result = await prisma.$transaction(async (tx) => {
    // Actualizar inventario y registrar movimientos
    for (const item of body.items) {
      const product = await tx.product.findUnique({
        where: { id: item.productId }
      });
      
      if (!product) {
        throw new AppError(`Producto ${item.productId} no encontrado`, 404, 'NOT_FOUND');
      }
      
      // Registrar movimiento de entrada
      await tx.inventoryMovement.create({
        data: {
          productId: item.productId,
          warehouseId: body.warehouseId,
          type: 'IN_PURCHASE',
          quantity: item.receivedQuantity,
          previousStock: product.stock,
          newStock: product.stock + item.receivedQuantity,
          unitCost: item.unitCost,
          totalCost: item.unitCost * item.receivedQuantity,
          referenceType: 'Purchase',
          referenceId: purchase.id,
          userId
        }
      });
      
      // Actualizar stock del producto
      await tx.product.update({
        where: { id: item.productId },
        data: { stock: { increment: item.receivedQuantity } }
      });
      
      // Actualizar o crear inventario en ubicación
      const existingInventory = await tx.productLocation.findFirst({
        where: {
          productId: item.productId,
          warehouseId: body.warehouseId,
          locationId: null
        }
      });
      
      if (existingInventory) {
        await tx.productLocation.update({
          where: { id: existingInventory.id },
          data: { quantity: { increment: item.receivedQuantity } }
        });
      } else {
        await tx.productLocation.create({
          data: {
            productId: item.productId,
            warehouseId: body.warehouseId,
            locationId: null,
            quantity: item.receivedQuantity
          }
        });
      }
      
      // Crear entrada de kardex
      await tx.kardexEntry.create({
        data: {
          productId: item.productId,
          date: new Date(),
          type: 'IN_PURCHASE',
          documentNo: purchase.purchaseNo,
          inQuantity: item.receivedQuantity,
          balance: product.stock + item.receivedQuantity,
          unitCost: item.unitCost,
          totalCost: item.unitCost * item.receivedQuantity,
        }
      });
    }
    
    // Actualizar estado de la compra
    const updatedPurchase = await tx.purchase.update({
      where: { id: body.purchaseId },
      data: { status: PurchaseStatus.RECEIVED },
      include: {
        items: {
          include: {
            product: true
          }
        }
      }
    });
    
    // Crear cuenta por pagar
    await tx.accountPayable.create({
      data: {
        purchaseId: purchase.id,
        supplierId: purchase.supplierId,
        amount: purchase.total,
        dueDate: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000), // 30 días
        status: 'PENDING'
      }
    });
    
    return updatedPurchase;
  });
  
  res.status(201).json({ success: true, data: result });
}));

// Obtener recepciones
router.get('/receipts/list', authenticateToken, asyncHandler(async (req: Request, res: Response) => {
  const { purchaseId, startDate, endDate } = req.query;
  
  // Las recepciones son las compras con estado RECEIVED
  const where: any = {
    status: PurchaseStatus.RECEIVED
  };
  
  if (purchaseId) where.id = parseInt(purchaseId as string);
  if (startDate || endDate) {
    where.createdAt = {};
    if (startDate) where.createdAt.gte = new Date(startDate as string);
    if (endDate) where.createdAt.lte = new Date(endDate as string);
  }
  
  const receipts = await prisma.purchase.findMany({
    where,
    include: {
      supplier: true,
      user: {
        select: { id: true, firstName: true, lastName: true, email: true }
      },
      warehouse: true,
      items: {
        include: {
          product: true
        }
      }
    },
    orderBy: { createdAt: 'desc' }
  });
  
  res.json({ success: true, data: receipts });
}));

// Eliminar orden de compra (solo pendientes)
router.delete('/:id', [
  authenticateToken,
], asyncHandler(async (req: AuthenticationRequest, res: Response) => {
  const { id } = req.params;
  
  const purchase = await prisma.purchase.findUnique({
    where: { id: parseInt(id) }
  });
  
  if (!purchase) {
    throw new AppError('Orden de compra no encontrada', 404, 'NOT_FOUND');
  }
  
  if (purchase.status !== PurchaseStatus.PENDING) {
    throw new AppError('Solo se pueden eliminar órdenes pendientes', 400, 'INVALID_STATUS');
  }
  
  // Eliminar items primero
  await prisma.purchaseItem.deleteMany({
    where: { purchaseId: parseInt(id) }
  });
  
  // Eliminar orden
  await prisma.purchase.delete({
    where: { id: parseInt(id) }
  });
  
  res.json({ success: true, message: 'Orden de compra eliminada correctamente' });
}));

export default router;
