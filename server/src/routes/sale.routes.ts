import { Router, Request, Response, NextFunction } from 'express';
import { body, validationResult } from 'express-validator';
import { PrismaClient } from '@prisma/client';
import { authenticateToken, requireRole, AuthenticationRequest } from '../middlewares/authMiddleware';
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

// Listar ventas
router.get('/', authenticateToken, asyncHandler(async (req: Request, res: Response) => {
  const { page = '1', limit = '20', status, client, user, startDate, endDate, paymentMethod } = req.query;

  const skip = (parseInt(page as string) - 1) * parseInt(limit as string);
  const take = parseInt(limit as string);

  const where: any = {};

  if (status) where.status = status;
  if (client) where.clientId = parseInt(client as string);
  if (user) where.userId = parseInt(user as string);
  if (paymentMethod) where.paymentMethod = paymentMethod;

  if (startDate && endDate) {
    where.createdAt = {
      gte: new Date(startDate as string),
      lte: new Date(endDate as string),
    };
  }

  const [sales, total] = await Promise.all([
    prisma.sale.findMany({
      where,
      skip,
      take,
      orderBy: { createdAt: 'desc' },
      include: {
        client: { select: { id: true, name: true, taxId: true } },
        user: { select: { id: true, firstName: true, lastName: true } },
        items: { include: { product: { select: { id: true, sku: true, name: true } } } },
      },
    }),
    prisma.sale.count({ where }),
  ]);

  res.json({
    success: true,
    data: sales,
    pagination: {
      page: parseInt(page as string),
      limit: take,
      total,
      totalPages: Math.ceil(total / take),
    },
  });
}));

// Obtener venta por ID
router.get('/:id', authenticateToken, asyncHandler(async (req: Request, res: Response) => {
  const { id } = req.params;

  const sale = await prisma.sale.findUnique({
    where: { id: parseInt(id) },
    include: {
      client: true,
      user: { select: { id: true, firstName: true, lastName: true, email: true } },
      warehouse: true,
      items: { include: { product: { select: { id: true, sku: true, name: true, barcode: true } } } },
      accountReceives: { include: { payments: true } },
    },
  });

  if (!sale) {
    throw new AppError('Venta no encontrada', 404, 'NOT_FOUND');
  }

  res.json({ success: true, data: sale });
}));

// Crear venta
router.post('/', [
  authenticateToken,
  body('items').isArray({ min: 1 }).withMessage('Items requeridos'),
  body('paymentMethod').isIn(['CASH', 'CARD', 'TRANSFER', 'CHECK', 'CREDIT', 'MIXED']),
  validateRequest,
], asyncHandler(async (req: AuthenticationRequest, res: Response) => {
  const { clientId, warehouseId, items, paymentMethod, discountAmount, observations, clientName, clientTaxId } = req.body;

  const config = await prisma.companyConfig.findFirst();
  const seq = await prisma.sequence.findUnique({ where: { name: 'sale' } });

  const series = config?.invoiceSeries || seq!.prefix;
  const correlative = seq!.current + 1;
  const invoiceNo = `${series}-${String(correlative).padStart(8, '0')}`;

  let subtotal = 0;
  let taxAmount = 0;
  let costTotal = 0;
  const saleItems: any[] = [];

  for (const item of items) {
    const product = await prisma.product.findUnique({
      where: { id: item.productId },
    });

    if (!product) {
      throw new AppError(`Producto ${item.productId} no encontrado`, 404, 'NOT_FOUND');
    }

    if (product.stock < item.quantity) {
      throw new AppError(
        `Stock insuficiente para ${product.name}. Disponible: ${product.stock}`,
        400,
        'INSUFFICIENT_STOCK'
      );
    }

    const unitPrice = parseFloat(item.unitPrice || product.salePrice.toString());
    const itemTotal = unitPrice * item.quantity;
    const tax = itemTotal * (parseFloat(product.taxRate.toString()) / 100);

    subtotal += itemTotal;
    taxAmount += tax;
    costTotal += parseFloat(product.costPrice.toString()) * item.quantity;

    saleItems.push({
      productId: item.productId,
      quantity: item.quantity,
      unitPrice,
      discount: item.discount || 0,
      taxRate: product.taxRate,
      total: itemTotal - (item.discount || 0),
      costPrice: product.costPrice,
    });
  }

  const total = subtotal + taxAmount - (parseFloat(discountAmount as string) || 0);
  const profitMargin = total - costTotal;

  const result = await prisma.$transaction(async (tx) => {
    await tx.sequence.update({
      where: { name: 'sale' },
      data: { current: correlative },
    });

    const sale = await tx.sale.create({
      data: {
        invoiceNo,
        series,
        correlative,
        clientId: clientId ? parseInt(clientId) : null,
        userId: req.user!.id,
        warehouseId: parseInt(warehouseId),
        paymentMethod: paymentMethod as any,
        subtotal,
        discountAmount: parseFloat(discountAmount as string) || 0,
        taxAmount,
        total,
        costTotal,
        profitMargin,
        observations,
        clientName,
        clientTaxId,
        items: { create: saleItems },
      },
      include: { items: true },
    });

    for (const item of saleItems) {
      const product = await tx.product.findUnique({ where: { id: item.productId } });

      await tx.product.update({
        where: { id: item.productId },
        data: { stock: product!.stock - item.quantity },
      });

      await tx.inventoryMovement.create({
        data: {
          productId: item.productId,
          warehouseId: parseInt(warehouseId),
          type: 'OUT_SALE',
          quantity: -item.quantity,
          previousStock: product!.stock,
          newStock: product!.stock - item.quantity,
          referenceType: 'Sale',
          referenceId: sale.id,
          unitCost: product!.costPrice,
          totalCost: parseFloat(product!.costPrice.toString()) * item.quantity,
          userId: req.user!.id,
        },
      });

      await tx.kardexEntry.create({
        data: {
          productId: item.productId,
          date: new Date(),
          type: 'OUT_SALE',
          documentNo: invoiceNo,
          outQuantity: item.quantity,
          balance: product!.stock - item.quantity,
          unitCost: product!.costPrice,
          totalCost: parseFloat(product!.costPrice.toString()) * item.quantity,
        },
      });
    }

    if (paymentMethod === 'CREDIT' || paymentMethod === 'MIXED') {
      const client = clientId ? await tx.client.findUnique({ where: { id: parseInt(clientId) } }) : null;

      await tx.accountReceive.create({
        data: {
          saleId: sale.id,
          clientId: clientId ? parseInt(clientId) : null,
          amount: total,
          dueDate: new Date(Date.now() + (client?.creditDays || 30) * 24 * 60 * 60 * 1000),
        },
      });

      if (clientId) {
        await tx.client.update({
          where: { id: parseInt(clientId) },
          data: { currentDebt: { increment: total } },
        });
      }
    }

    return sale;
  });

  res.status(201).json({
    success: true,
    data: result,
  });
}));

// Cancelar venta
router.put('/:id/cancel', [
  authenticateToken,
  requireRole('ADMIN', 'SALES'),
  body('reason').notEmpty().withMessage('Razón requerida'),
  validateRequest,
], asyncHandler(async (req: AuthenticationRequest, res: Response) => {
  const { id } = req.params;
  const { reason } = req.body;

  const sale = await prisma.sale.findUnique({
    where: { id: parseInt(id) },
    include: { items: true },
  });

  if (!sale) {
    throw new AppError('Venta no encontrada', 404, 'NOT_FOUND');
  }

  if (sale.status === 'CANCELLED') {
    throw new AppError('La venta ya está cancelada', 400, 'ALREADY_CANCELLED');
  }

  if (sale.status === 'PAID') {
    throw new AppError('No se puede cancelar una venta pagada', 400, 'INVALID_STATUS');
  }

  await prisma.$transaction(async (tx) => {
    for (const item of sale.items) {
      const product = await tx.product.findUnique({ where: { id: item.productId } });

      await tx.product.update({
        where: { id: item.productId },
        data: { stock: product!.stock + item.quantity },
      });

      await tx.inventoryMovement.create({
        data: {
          productId: item.productId,
          warehouseId: sale.warehouseId,
          type: 'IN_RETURN',
          quantity: item.quantity,
          previousStock: product!.stock,
          newStock: product!.stock + item.quantity,
          referenceType: 'SaleCancellation',
          referenceId: sale.id,
          observations: `Cancelación: ${reason}`,
          userId: req.user!.id,
        },
      });

      await tx.kardexEntry.create({
        data: {
          productId: item.productId,
          date: new Date(),
          type: 'IN_RETURN',
          documentNo: `CAN-${sale.invoiceNo}`,
          inQuantity: item.quantity,
          balance: product!.stock + item.quantity,
          unitCost: product!.costPrice,
          totalCost: parseFloat(product!.costPrice.toString()) * item.quantity,
        },
      });
    }

    if (sale.status === 'PENDING' || sale.status === 'PARTIAL_PAID') {
      await tx.accountReceive.update({
        where: { saleId: sale.id },
        data: { status: 'CANCELLED' },
      });

      if (sale.clientId) {
        await tx.client.update({
          where: { id: sale.clientId },
          data: { currentDebt: { decrement: sale.total } },
        });
      }
    }

    await tx.sale.update({
      where: { id: parseInt(id) },
      data: { status: 'CANCELLED' },
    });
  });

  res.json({
    success: true,
    message: 'Venta cancelada correctamente',
  });
}));

// Resumen diario
router.get('/reports/daily-summary', authenticateToken, asyncHandler(async (req: Request, res: Response) => {
  const { date } = req.query;
  const targetDate = date ? new Date(date as string) : new Date();
  const startOfDay = new Date(targetDate.setHours(0, 0, 0, 0));
  const endOfDay = new Date(targetDate.setHours(23, 59, 59, 999));

  const sales = await prisma.sale.findMany({
    where: {
      createdAt: { gte: startOfDay, lte: endOfDay },
      status: { not: 'CANCELLED' },
    },
    include: {
      items: true,
      user: { select: { id: true, firstName: true, lastName: true } },
    },
  });

  const summary = {
    totalSales: sales.length,
    totalAmount: sales.reduce((sum, s) => sum + parseFloat(s.total.toString()), 0),
    totalTax: sales.reduce((sum, s) => sum + parseFloat(s.taxAmount.toString()), 0),
    totalProfit: sales.reduce((sum, s) => sum + parseFloat(s.profitMargin.toString()), 0),
    byPaymentMethod: {} as Record<string, { count: number; amount: number }>,
    bySeller: {} as Record<number, { name: string; count: number; amount: number }>,
  };

  for (const sale of sales) {
    const method = sale.paymentMethod;
    if (!summary.byPaymentMethod[method]) {
      summary.byPaymentMethod[method] = { count: 0, amount: 0 };
    }
    summary.byPaymentMethod[method].count++;
    summary.byPaymentMethod[method].amount += parseFloat(sale.total.toString());
  }

  for (const sale of sales) {
    const sellerId = sale.userId;
    if (!summary.bySeller[sellerId]) {
      summary.bySeller[sellerId] = {
        name: `${sale.user.firstName} ${sale.user.lastName}`,
        count: 0,
        amount: 0,
      };
    }
    summary.bySeller[sellerId].count++;
    summary.bySeller[sellerId].amount += parseFloat(sale.total.toString());
  }

  res.json({
    success: true,
    data: {
      date: startOfDay,
      summary,
      recentSales: sales.slice(0, 10),
    },
  });
}));

export default router;
