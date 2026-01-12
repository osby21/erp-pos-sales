import { Router, Request, Response } from 'express';
import { PrismaClient } from '@prisma/client';
import { authenticateToken } from '../middlewares/authMiddleware';

const router = Router();
const prisma = new PrismaClient();

// Interfaz para el cuerpo de la solicitud de ubicación
interface LocationCreateBody {
  name: string;
  warehouseId?: number;
  isActive?: boolean;
}

// Interfaz para el cuerpo de la solicitud de transferencia
interface TransferCreateBody {
  productId: number;
  fromLocationId: number;
  toLocationId: number;
  quantity: number;
  reason?: string;
}

// Interfaz para el cuerpo de movimiento de inventario
interface MovementCreateBody {
  productId: number;
  warehouseId: number;
  locationId?: number;
  quantity: number;
  type: 'IN_PURCHASE' | 'IN_RETURN' | 'IN_ADJUSTMENT' | 'OUT_SALE' | 'OUT_RETURN' | 'OUT_ADJUSTMENT' | 'OUT_MERMA' | 'OUT_TRANSFER_IN' | 'OUT_TRANSFER_OUT';
  reason?: string;
  reference?: string;
}

// Obtener todas las ubicaciones
router.get('/locations', authenticateToken, async (_req: Request, res: Response) => {
  try {
    const locations = await prisma.location.findMany({
      where: { isActive: true },
      include: {
        products: {
          include: {
            product: true
          }
        }
      },
      orderBy: { name: 'asc' }
    });
    res.json(locations);
  } catch (error) {
    console.error('Error al obtener ubicaciones:', error);
    res.status(500).json({ error: 'Error al obtener ubicaciones' });
  }
});

// Crear nueva ubicación
router.post('/locations', authenticateToken, async (req: Request, res: Response) => {
  try {
    const body: LocationCreateBody = req.body;
    
    // Generar código si no se proporciona
    const lastLocation = await prisma.location.findFirst({
      orderBy: { id: 'desc' }
    });
    const nextId = (lastLocation?.id || 0) + 1;
    const code = `LOC-${nextId.toString().padStart(4, '0')}`;
    
    const location = await prisma.location.create({
      data: {
        code,
        name: body.name,
        warehouseId: body.warehouseId || 1,
        isActive: body.isActive ?? true
      }
    });
    
    res.status(201).json(location);
  } catch (error) {
    console.error('Error al crear ubicación:', error);
    res.status(500).json({ error: 'Error al crear ubicación' });
  }
});

// Obtener inventario por ubicación
router.get('/inventory/:locationId', authenticateToken, async (req: Request, res: Response) => {
  try {
    const { locationId } = req.params;
    
    const inventory = await prisma.productLocation.findMany({
      where: { locationId: parseInt(locationId) },
      include: {
        product: {
          include: {
            category: true
          }
        }
      },
      orderBy: { product: { name: 'asc' } }
    });
    
    res.json(inventory);
  } catch (error) {
    console.error('Error al obtener inventario:', error);
    res.status(500).json({ error: 'Error al obtener inventario' });
  }
});

// Obtener todo el inventario con detalles
router.get('/inventory', authenticateToken, async (_req: Request, res: Response) => {
  try {
    const inventory = await prisma.productLocation.findMany({
      include: {
        product: {
          include: {
            category: true
          }
        },
        location: true
      },
      orderBy: { product: { name: 'asc' } }
    });
    
    res.json(inventory);
  } catch (error) {
    console.error('Error al obtener inventario:', error);
    res.status(500).json({ error: 'Error al obtener inventario' });
  }
});

// Actualizar inventario (entrada/salida/ajuste)
router.post('/movement', authenticateToken, async (req: Request, res: Response) => {
  try {
    const body: MovementCreateBody = req.body;
    const userId = (req as any).user.id;
    
    // Iniciar transacción para garantizar consistencia
    const result = await prisma.$transaction(async (tx) => {
      // Registrar movimiento
      const movement = await tx.inventoryMovement.create({
        data: {
          productId: body.productId,
          warehouseId: body.warehouseId,
          type: body.type,
          quantity: body.quantity,
          previousStock: 0,
          newStock: body.quantity,
          userId
        }
      });
      
      // Actualizar o crear registro de inventario
      const existingInventory = await tx.productLocation.findFirst({
        where: {
          productId: body.productId,
          warehouseId: body.warehouseId,
          locationId: body.locationId
        }
      });
      
      let newQuantity = existingInventory?.quantity || 0;
      
      switch (body.type) {
        case 'IN_PURCHASE':
        case 'IN_RETURN':
        case 'IN_ADJUSTMENT':
        case 'OUT_TRANSFER_IN':
          newQuantity += body.quantity;
          break;
        case 'OUT_SALE':
        case 'OUT_RETURN':
        case 'OUT_ADJUSTMENT':
        case 'OUT_MERMA':
        case 'OUT_TRANSFER_OUT':
          newQuantity = Math.max(0, newQuantity - body.quantity);
          break;
      }
      
      let inventory;
      if (existingInventory) {
        inventory = await tx.productLocation.update({
          where: { id: existingInventory.id },
          data: { quantity: newQuantity }
        });
      } else {
        inventory = await tx.productLocation.create({
          data: {
            productId: body.productId,
            warehouseId: body.warehouseId,
            locationId: body.locationId || null,
            quantity: newQuantity
          }
        });
      }
      
      return { movement, inventory };
    });
    
    res.json(result);
  } catch (error) {
    console.error('Error al registrar movimiento:', error);
    res.status(500).json({ error: 'Error al registrar movimiento de inventario' });
  }
});

// Transferir producto entre ubicaciones
router.post('/transfer', authenticateToken, async (req: Request, res: Response) => {
  try {
    const body: TransferCreateBody = req.body;
    const userId = (req as any).user.id;
    
    // Validar que las ubicaciones sean diferentes
    if (body.fromLocationId === body.toLocationId) {
      res.status(400).json({ error: 'Las ubicaciones de origen y destino deben ser diferentes' });
      return;
    }
    
    const result = await prisma.$transaction(async (tx) => {
      // Obtener las ubicaciones para obtener sus warehouses
      const sourceLocation = await tx.location.findUnique({
        where: { id: body.fromLocationId }
      });
      
      const destLocation = await tx.location.findUnique({
        where: { id: body.toLocationId }
      });
      
      if (!sourceLocation || !destLocation) {
        throw new Error('Una o ambas ubicaciones no existen');
      }
      
      // Verificar stock disponible en ubicación origen
      const sourceInventory = await tx.productLocation.findFirst({
        where: {
          productId: body.productId,
          warehouseId: sourceLocation.warehouseId,
          locationId: body.fromLocationId
        }
      });
      
      if (!sourceInventory || sourceInventory.quantity < body.quantity) {
        throw new Error('Stock insuficiente en la ubicación de origen');
      }
      
      // Registrar salida de origen
      const outMovement = await tx.inventoryMovement.create({
        data: {
          productId: body.productId,
          warehouseId: sourceLocation.warehouseId,
          type: 'OUT_TRANSFER_OUT',
          quantity: body.quantity,
          previousStock: sourceInventory.quantity,
          newStock: sourceInventory.quantity - body.quantity,
          userId
        }
      });
      
      // Registrar entrada en destino
      const destInventoryBefore = await tx.productLocation.findFirst({
        where: {
          productId: body.productId,
          warehouseId: destLocation.warehouseId,
          locationId: body.toLocationId
        }
      });
      
      const inMovement = await tx.inventoryMovement.create({
        data: {
          productId: body.productId,
          warehouseId: destLocation.warehouseId,
          type: 'OUT_TRANSFER_IN',
          quantity: body.quantity,
          previousStock: destInventoryBefore?.quantity || 0,
          newStock: (destInventoryBefore?.quantity || 0) + body.quantity,
          userId
        }
      });
      
      // Actualizar inventario origen
      await tx.productLocation.update({
        where: { id: sourceInventory.id },
        data: { quantity: sourceInventory.quantity - body.quantity }
      });
      
      // Actualizar o crear inventario destino
      const newDestQuantity = (destInventoryBefore?.quantity || 0) + body.quantity;
      
      if (destInventoryBefore) {
        await tx.productLocation.update({
          where: { id: destInventoryBefore.id },
          data: { quantity: newDestQuantity }
        });
      } else {
        await tx.productLocation.create({
          data: {
            productId: body.productId,
            warehouseId: destLocation.warehouseId,
            locationId: body.toLocationId,
            quantity: newDestQuantity
          }
        });
      }
      
      return { outMovement, inMovement, success: true };
    });
    
    res.json(result);
  } catch (error: any) {
    console.error('Error al transferir producto:', error);
    res.status(500).json({ error: error.message || 'Error al transferir producto' });
  }
});

// Obtener historial de movimientos
router.get('/movements', authenticateToken, async (req: Request, res: Response) => {
  try {
    const { productId, locationId, type, startDate, endDate } = req.query;
    
    const where: any = {};
    
    if (productId) where.productId = parseInt(productId as string);
    if (locationId) where.warehouseId = parseInt(locationId as string);
    if (type) where.type = type;
    if (startDate || endDate) {
      where.createdAt = {};
      if (startDate) where.createdAt.gte = new Date(startDate as string);
      if (endDate) where.createdAt.lte = new Date(endDate as string);
    }
    
    const movements = await prisma.inventoryMovement.findMany({
      where,
      include: {
        product: true,
        user: {
          select: { id: true, firstName: true, lastName: true, email: true }
        }
      },
      orderBy: { createdAt: 'desc' },
      take: 500
    });
    
    res.json(movements);
  } catch (error) {
    console.error('Error al obtener movimientos:', error);
    res.status(500).json({ error: 'Error al obtener historial de movimientos' });
  }
});

// Obtener productos con stock bajo
router.get('/low-stock', authenticateToken, async (req: Request, res: Response) => {
  try {
    const { minStock } = req.query;
    const threshold = parseInt(minStock as string) || 10;
    
    const inventory = await prisma.productLocation.findMany({
      where: {
        quantity: { lte: threshold }
      },
      include: {
        product: {
          include: {
            category: true
          }
        },
        location: true
      },
      orderBy: { quantity: 'asc' }
    });
    
    res.json(inventory);
  } catch (error) {
    console.error('Error al obtener productos con stock bajo:', error);
    res.status(500).json({ error: 'Error al obtener productos con stock bajo' });
  }
});

// Actualizar ubicación
router.put('/locations/:id', authenticateToken, async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const body: Partial<LocationCreateBody> = req.body;
    
    const location = await prisma.location.update({
      where: { id: parseInt(id) },
      data: {
        name: body.name,
        isActive: body.isActive
      }
    });
    
    res.json(location);
  } catch (error) {
    console.error('Error al actualizar ubicación:', error);
    res.status(500).json({ error: 'Error al actualizar ubicación' });
  }
});

// Eliminar ubicación (soft delete)
router.delete('/locations/:id', authenticateToken, async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    
    await prisma.location.update({
      where: { id: parseInt(id) },
      data: { isActive: false }
    });
    
    res.json({ message: 'Ubicación eliminada correctamente' });
  } catch (error) {
    console.error('Error al eliminar ubicación:', error);
    res.status(500).json({ error: 'Error al eliminar ubicación' });
  }
});

export default router;
