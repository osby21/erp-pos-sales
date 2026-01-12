import { Router, Request, Response } from 'express';
import { body, query, validationResult } from 'express-validator';
import { PrismaClient } from '@prisma/client';
import { authenticateToken, requireRole, AuthenticationRequest } from '../middlewares/authMiddleware';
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

// Listar productos
router.get('/', authenticateToken, asyncHandler(async (req: Request, res: Response) => {
  const {
    page = '1',
    limit = '20',
    search,
    category,
    warehouse,
    lowStock,
    inactive,
    sortBy = 'name',
    sortOrder = 'asc',
  } = req.query;

  const skip = (parseInt(page as string) - 1) * parseInt(limit as string);
  const take = parseInt(limit as string);

  const where: any = {
    ...(search && {
      OR: [
        { name: { contains: search as string, mode: 'insensitive' } },
        { sku: { contains: search as string, mode: 'insensitive' } },
        { barcode: { contains: search as string, mode: 'insensitive' } },
      ],
    }),
    ...(category && { categoryId: parseInt(category as string) }),
    ...(warehouse && { warehouseId: parseInt(warehouse as string) }),
    ...(inactive !== 'true' && { isActive: true }),
  };

  const [products, total] = await Promise.all([
    prisma.product.findMany({
      where,
      skip,
      take,
      orderBy: { [sortBy as string]: sortOrder },
      include: { category: true, warehouse: true, location: true },
    }),
    prisma.product.count({ where }),
  ]);

  res.json({
    success: true,
    data: products,
    pagination: {
      page: parseInt(page as string),
      limit: take,
      total,
      totalPages: Math.ceil(total / take),
    },
  });
}));

// Obtener marcas unicas
router.get('/brands/list', authenticateToken, asyncHandler(async (req: Request, res: Response) => {
  const brands = await prisma.product.findMany({
    where: {
      brand: { not: null },
    },
    select: { brand: true },
    distinct: ['brand'],
  });

  const brandList = brands
    .map(b => b.brand)
    .filter((brand): brand is string => brand !== null)
    .sort();

  res.json({ success: true, data: brandList });
}));

// Obtener por ID
router.get('/:id', authenticateToken, asyncHandler(async (req: Request, res: Response) => {
  const { id } = req.params;

  const product = await prisma.product.findUnique({
    where: { id: parseInt(id) },
    include: {
      category: true,
      warehouse: true,
      location: true,
      kardex: { orderBy: { date: 'desc' }, take: 50 },
    },
  });

  if (!product) {
    throw new AppError('Producto no encontrado', 404, 'NOT_FOUND');
  }

  res.json({ success: true, data: product });
}));

// Crear producto
router.post('/', [
  authenticateToken,
  requireRole('ADMIN', 'WAREHOUSE'),
  body('sku').notEmpty().withMessage('SKU requerido'),
  body('name').notEmpty().withMessage('Nombre requerido'),
  body('costPrice').isNumeric().withMessage('Precio de costo invalido'),
  body('salePrice').isNumeric().withMessage('Precio de venta invalido'),
  validateRequest,
], asyncHandler(async (req: AuthenticationRequest, res: Response) => {
  const data = req.body;

  const existingSku = await prisma.product.findUnique({ where: { sku: data.sku } });
  if (existingSku) {
    throw new AppError('El SKU ya existe', 409, 'DUPLICATE_SKU');
  }

  if (data.barcode) {
    const existingBarcode = await prisma.product.findFirst({ where: { barcode: data.barcode } });
    if (existingBarcode) {
      throw new AppError('El codigo de barras ya existe', 409, 'DUPLICATE_BARCODE');
    }
  }

  const product = await prisma.product.create({
    data: {
      sku: data.sku,
      barcode: data.barcode,
      name: data.name,
      description: data.description,
      categoryId: data.categoryId ? parseInt(data.categoryId) : null,
      brand: data.brand,
      unit: data.unit || 'UNIDAD',
      costPrice: parseFloat(data.costPrice),
      salePrice: parseFloat(data.salePrice),
      taxRate: parseFloat(data.taxRate) || 0,
      minStock: parseInt(data.minStock) || 5,
      maxStock: data.maxStock ? parseInt(data.maxStock) : null,
      locationId: data.locationId ? parseInt(data.locationId) : null,
      warehouseId: data.warehouseId ? parseInt(data.warehouseId) : null,
      hasExpiration: data.hasExpiration || false,
      expirationDate: data.expirationDate ? new Date(data.expirationDate) : null,
      imageUrl: data.imageUrl,
    },
    include: { category: true, warehouse: true, location: true },
  });

  res.status(201).json({ success: true, data: product });
}));

// Actualizar producto
router.put('/:id', [
  authenticateToken,
  requireRole('ADMIN', 'WAREHOUSE'),
  validateRequest,
], asyncHandler(async (req: Request, res: Response) => {
  const { id } = req.params;
  const data = req.body;

  const existingProduct = await prisma.product.findUnique({
    where: { id: parseInt(id) },
  });

  if (!existingProduct) {
    throw new AppError('Producto no encontrado', 404, 'NOT_FOUND');
  }

  const product = await prisma.product.update({
    where: { id: parseInt(id) },
    data: {
      ...data,
      costPrice: data.costPrice ? parseFloat(data.costPrice) : undefined,
      salePrice: data.salePrice ? parseFloat(data.salePrice) : undefined,
      taxRate: data.taxRate ? parseFloat(data.taxRate) : undefined,
      minStock: data.minStock ? parseInt(data.minStock) : undefined,
      maxStock: data.maxStock ? parseInt(data.maxStock) : undefined,
      categoryId: data.categoryId ? parseInt(data.categoryId) : undefined,
      locationId: data.locationId ? parseInt(data.locationId) : undefined,
      warehouseId: data.warehouseId ? parseInt(data.warehouseId) : undefined,
    },
    include: { category: true, warehouse: true, location: true },
  });

  res.json({ success: true, data: product });
}));

// Ajustar stock
router.patch('/:id/stock', [
  authenticateToken,
  requireRole('ADMIN', 'WAREHOUSE'),
  body('quantity').isInt().withMessage('Cantidad debe ser entera'),
  body('type').isIn(['set', 'add', 'subtract']).withMessage('Tipo invalido'),
  body('reason').notEmpty().withMessage('Razon requerida'),
  validateRequest,
], asyncHandler(async (req: AuthenticationRequest, res: Response) => {
  const { id } = req.params;
  const { quantity, type, reason } = req.body;

  const product = await prisma.product.findUnique({
    where: { id: parseInt(id) },
  });

  if (!product) {
    throw new AppError('Producto no encontrado', 404, 'NOT_FOUND');
  }

  let newStock: number;
  let movementType: string;

  switch (type) {
    case 'set':
      newStock = quantity;
      movementType = quantity > product.stock ? 'IN_ADJUSTMENT' : 'OUT_ADJUSTMENT';
      break;
    case 'add':
      newStock = product.stock + quantity;
      movementType = 'IN_ADJUSTMENT';
      break;
    case 'subtract':
      newStock = product.stock - quantity;
      if (newStock < 0) {
        throw new AppError('Stock no puede ser negativo', 400, 'INVALID_STOCK');
      }
      movementType = 'OUT_ADJUSTMENT';
      break;
  }

  const updatedProduct = await prisma.product.update({
    where: { id: parseInt(id) },
    data: { stock: newStock },
    include: { warehouse: true },
  });

  await prisma.inventoryMovement.create({
    data: {
      productId: product.id,
      warehouseId: product.warehouseId!,
      type: movementType as any,
      quantity: type === 'set' ? newStock - product.stock : quantity,
      previousStock: product.stock,
      newStock,
      observations: reason,
      userId: req.user!.id,
    },
  });

  await prisma.kardexEntry.create({
    data: {
      productId: product.id,
      date: new Date(),
      type: movementType as any,
      documentNo: `ADJ-${Date.now()}`,
      inQuantity: movementType === 'IN_ADJUSTMENT' ? Math.abs(newStock - product.stock) : 0,
      outQuantity: movementType === 'OUT_ADJUSTMENT' ? Math.abs(newStock - product.stock) : 0,
      balance: newStock,
      unitCost: product.costPrice,
      totalCost: product.costPrice * newStock,
    },
  });

  res.json({
    success: true,
    data: updatedProduct,
    movement: {
      type: movementType,
      previousStock: product.stock,
      newStock,
      difference: newStock - product.stock,
    },
  });
}));

// Eliminar producto
router.delete('/:id', [
  authenticateToken,
  requireRole('ADMIN'),
], asyncHandler(async (req: Request, res: Response) => {
  const { id } = req.params;

  const product = await prisma.product.findUnique({
    where: { id: parseInt(id) },
  });

  if (!product) {
    throw new AppError('Producto no encontrado', 404, 'NOT_FOUND');
  }

  const movementCount = await prisma.inventoryMovement.count({
    where: { productId: parseInt(id) },
  });

  if (movementCount > 0) {
    await prisma.product.update({
      where: { id: parseInt(id) },
      data: { isActive: false },
    });
    res.json({
      success: true,
      message: 'Producto desactivado (tiene movimientos asociados)',
    });
  } else {
    await prisma.product.delete({
      where: { id: parseInt(id) },
    });
    res.json({
      success: true,
      message: 'Producto eliminado correctamente',
    });
  }
}));

// Kardex
router.get('/:id/kardex', authenticateToken, asyncHandler(async (req: Request, res: Response) => {
  const { id } = req.params;
  const { startDate, endDate, limit = '100' } = req.query;

  const where: any = { productId: parseInt(id) };

  if (startDate && endDate) {
    where.date = {
      gte: new Date(startDate as string),
      lte: new Date(endDate as string),
    };
  }

  const entries = await prisma.kardexEntry.findMany({
    where,
    orderBy: { date: 'asc' },
    take: parseInt(limit as string),
  });

  const totalIn = entries.reduce((sum, e) => sum + e.inQuantity, 0);
  const totalOut = entries.reduce((sum, e) => sum + e.outQuantity, 0);
  const totalCost = entries.reduce((sum, e) => sum + parseFloat(e.totalCost.toString()), 0);

  res.json({
    success: true,
    data: entries,
    summary: {
      totalIn,
      totalOut,
      balance: entries.length > 0 ? entries[entries.length - 1].balance : 0,
      totalCost,
    },
  });
}));

export default router;
