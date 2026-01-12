import { Router, Request, Response } from 'express';
import { PrismaClient } from '@prisma/client';
import { authenticateToken } from '../middlewares/authMiddleware';
import { asyncHandler, AppError } from '../middlewares/errorHandler';

const router = Router();
const prisma = new PrismaClient();

// ============ CATEGORÍAS ============

router.get('/categories', authenticateToken, asyncHandler(async (_req: Request, res: Response) => {
  const categories = await prisma.category.findMany({
    where: { isActive: true },
    include: {
      _count: {
        select: { products: true }
      }
    },
    orderBy: { name: 'asc' }
  });
  
  res.json({ success: true, data: categories });
}));

router.post('/categories', authenticateToken, asyncHandler(async (req: Request, res: Response) => {
  const { name, description, parentId } = req.body;
  
  // Generar código automáticamente
  const lastCategory = await prisma.category.findFirst({
    orderBy: { id: 'desc' }
  });
  const nextId = (lastCategory?.id || 0) + 1;
  const code = `CAT-${nextId.toString().padStart(4, '0')}`;
  
  const category = await prisma.category.create({
    data: { code, name, description: description || null, parentId: parentId || null }
  });
  
  res.status(201).json({ success: true, data: category });
}));

router.put('/categories/:id', authenticateToken, asyncHandler(async (req: Request, res: Response) => {
  const { id } = req.params;
  const { name, description, parentId } = req.body;
  
  const category = await prisma.category.update({
    where: { id: parseInt(id) },
    data: { name, description, parentId }
  });
  
  res.json({ success: true, data: category });
}));

router.delete('/categories/:id', authenticateToken, asyncHandler(async (req: Request, res: Response) => {
  const { id } = req.params;
  
  // Verificar si tiene productos asociados
  const productCount = await prisma.product.count({
    where: { categoryId: parseInt(id) }
  });
  
  if (productCount > 0) {
    // Desactivar en lugar de eliminar
    await prisma.category.update({
      where: { id: parseInt(id) },
      data: { isActive: false }
    });
    res.json({ 
      success: true, 
      message: 'Categoría desactivada porque tiene productos asociados',
      deactivated: true 
    });
    return;
  }
  
  await prisma.category.delete({
    where: { id: parseInt(id) }
  });
  
  res.json({ success: true, message: 'Categoría eliminada correctamente' });
}));

// ============ ALMACENES ============

router.get('/warehouses', authenticateToken, asyncHandler(async (_req: Request, res: Response) => {
  const warehouses = await prisma.warehouse.findMany({
    where: { isActive: true },
    include: {
      _count: {
        select: { products: true, locations: true }
      }
    },
    orderBy: { name: 'asc' }
  });
  
  res.json({ success: true, data: warehouses });
}));

router.get('/warehouses/:id', authenticateToken, asyncHandler(async (req: Request, res: Response) => {
  const { id } = req.params;
  
  const warehouse = await prisma.warehouse.findUnique({
    where: { id: parseInt(id) },
    include: {
      locations: true,
      products: true
    }
  });
  
  if (!warehouse) {
    throw new AppError('Almacén no encontrado', 404, 'NOT_FOUND');
  }
  
  res.json({ success: true, data: warehouse });
}));

router.post('/warehouses', authenticateToken, asyncHandler(async (req: Request, res: Response) => {
  const { name, address } = req.body;
  
  // Generar código automáticamente
  const lastWarehouse = await prisma.warehouse.findFirst({
    orderBy: { id: 'desc' }
  });
  const nextId = (lastWarehouse?.id || 0) + 1;
  const code = `ALM-${nextId.toString().padStart(4, '0')}`;
  
  const warehouse = await prisma.warehouse.create({
    data: { code, name, address: address || null }
  });
  
  res.status(201).json({ success: true, data: warehouse });
}));

router.put('/warehouses/:id', authenticateToken, asyncHandler(async (req: Request, res: Response) => {
  const { id } = req.params;
  const { name, address, isActive } = req.body;
  
  const warehouse = await prisma.warehouse.update({
    where: { id: parseInt(id) },
    data: { name, address, isActive }
  });
  
  res.json({ success: true, data: warehouse });
}));

// ============ UBICACIONES ============

router.get('/locations', authenticateToken, asyncHandler(async (req: Request, res: Response) => {
  const { warehouseId } = req.query;
  
  const where: any = { isActive: true };
  if (warehouseId) where.warehouseId = parseInt(warehouseId as string);
  
  const locations = await prisma.location.findMany({
    where,
    include: {
      warehouse: true,
      _count: {
        select: { products: true }
      }
    },
    orderBy: { name: 'asc' }
  });
  
  res.json({ success: true, data: locations });
}));

router.post('/locations', authenticateToken, asyncHandler(async (req: Request, res: Response) => {
  const { name, warehouseId } = req.body;
  
  // Generar código automáticamente
  const lastLocation = await prisma.location.findFirst({
    orderBy: { id: 'desc' }
  });
  const nextId = (lastLocation?.id || 0) + 1;
  const code = `LOC-${nextId.toString().padStart(4, '0')}`;
  
  const location = await prisma.location.create({
    data: { code, name, warehouseId }
  });
  
  res.status(201).json({ success: true, data: location });
}));

router.put('/locations/:id', authenticateToken, asyncHandler(async (req: Request, res: Response) => {
  const { id } = req.params;
  const { name, warehouseId, isActive } = req.body;
  
  const location = await prisma.location.update({
    where: { id: parseInt(id) },
    data: { name, warehouseId, isActive }
  });
  
  res.json({ success: true, data: location });
}));

// ============ CONFIGURACIÓN DE EMPRESA ============

router.get('/company', authenticateToken, asyncHandler(async (_req: Request, res: Response) => {
  let config = await prisma.companyConfig.findFirst();
  
  if (!config) {
    config = await prisma.companyConfig.create({
      data: {
        companyName: 'Mi Empresa',
        taxId: '00000000',
        currency: 'USD',
        taxRate: 0
      }
    });
  }
  
  res.json({ success: true, data: config });
}));

router.put('/company', authenticateToken, asyncHandler(async (req: Request, res: Response) => {
  const data = req.body;
  
  const config = await prisma.companyConfig.findFirst();
  
  if (config) {
    await prisma.companyConfig.update({
      where: { id: config.id },
      data
    });
  } else {
    await prisma.companyConfig.create({ data });
  }
  
  res.json({ success: true, message: 'Configuración actualizada correctamente' });
}));

// ============ SECUENCIAS DE DOCUMENTOS ============

router.get('/sequences', authenticateToken, asyncHandler(async (_req: Request, res: Response) => {
  const sequences = await prisma.sequence.findMany({
    orderBy: { name: 'asc' }
  });
  
  res.json({ success: true, data: sequences });
}));

router.put('/sequences/:name', authenticateToken, asyncHandler(async (req: Request, res: Response) => {
  const { name } = req.params;
  const { prefix, current, padding, isActive } = req.body;
  
  const sequence = await prisma.sequence.update({
    where: { name },
    data: { prefix, current, padding, isActive }
  });
  
  res.json({ success: true, data: sequence });
}));

// ============ PROVEEDORES (CONFIGURACIÓN) ============

router.get('/suppliers', authenticateToken, asyncHandler(async (req: Request, res: Response) => {
  const { search, isActive } = req.query;
  
  const where: any = {};
  
  if (search) {
    where.OR = [
      { name: { contains: search as string, mode: 'insensitive' } },
      { taxId: { contains: search as string, mode: 'insensitive' } }
    ];
  }
  
  if (isActive !== undefined) {
    where.isActive = isActive === 'true';
  }
  
  const suppliers = await prisma.supplier.findMany({
    where,
    include: {
      _count: {
        select: { purchases: true }
      }
    },
    orderBy: { name: 'asc' }
  });
  
  res.json({ success: true, data: suppliers });
}));

export default router;
