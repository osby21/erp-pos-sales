import { Router, Request, Response, NextFunction } from 'express';
import { body, validationResult } from 'express-validator';
import { PrismaClient } from '@prisma/client';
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

// Interfaz para el cuerpo de la solicitud de cliente
interface ClientCreateBody {
  name: string;
  email?: string;
  phone?: string;
  taxId?: string;
  address?: string;
  creditLimit?: number;
  creditDays?: number;
  priceList?: number;
  notes?: string;
  isActive?: boolean;
}

// Obtener todos los clientes
router.get('/', authenticateToken, asyncHandler(async (req: Request, res: Response) => {
  const { search, isActive } = req.query;
  
  const where: any = {};
  
  if (search) {
    where.OR = [
      { name: { contains: search as string, mode: 'insensitive' } },
      { taxId: { contains: search as string, mode: 'insensitive' } },
      { email: { contains: search as string, mode: 'insensitive' } }
    ];
  }
  
  if (isActive !== undefined) {
    where.isActive = isActive === 'true';
  }
  
  const [clients, total] = await Promise.all([
    prisma.client.findMany({
      where,
      include: {
        _count: {
          select: {
            sales: true,
            accountReceives: true
          }
        }
      },
      orderBy: { name: 'asc' }
    }),
    prisma.client.count({ where })
  ]);
  
  res.json({
    success: true,
    data: clients,
    pagination: { total }
  });
}));

// Obtener cliente por ID
router.get('/:id', authenticateToken, asyncHandler(async (req: Request, res: Response) => {
  const { id } = req.params;
  
  const client = await prisma.client.findUnique({
    where: { id: parseInt(id) },
    include: {
      sales: {
        take: 10,
        orderBy: { createdAt: 'desc' },
        include: {
          items: true
        }
      },
      accountReceives: {
        include: {
          payments: true
        }
      }
    }
  });
  
  if (!client) {
    throw new AppError('Cliente no encontrado', 404, 'NOT_FOUND');
  }
  
  res.json({ success: true, data: client });
}));

// Crear nuevo cliente
router.post('/', [
  authenticateToken,
  body('name').notEmpty().withMessage('Nombre requerido'),
  validateRequest,
], asyncHandler(async (req: AuthenticationRequest, res: Response) => {
  const body: ClientCreateBody = req.body;
  
  // Verificar si ya existe cliente con mismo taxId
  if (body.taxId) {
    const existingClient = await prisma.client.findFirst({
      where: { taxId: body.taxId }
    });
    
    if (existingClient) {
      throw new AppError('Ya existe un cliente con este número de identificación', 409, 'DUPLICATE_TAX_ID');
    }
  }
  
  // Generar código automáticamente
  const lastClient = await prisma.client.findFirst({
    orderBy: { id: 'desc' }
  });
  const nextId = (lastClient?.id || 0) + 1;
  const code = `CLI-${nextId.toString().padStart(6, '0')}`;
  
  const client = await prisma.client.create({
    data: {
      code,
      name: body.name,
      email: body.email || null,
      phone: body.phone || null,
      taxId: body.taxId || null,
      address: body.address || null,
      creditLimit: body.creditLimit || 0,
      creditDays: body.creditDays || 30,
      priceList: body.priceList || 1,
      isActive: body.isActive ?? true
    }
  });
  
  res.status(201).json({ success: true, data: client });
}));

// Actualizar cliente
router.put('/:id', [
  authenticateToken,
  validateRequest,
], asyncHandler(async (req: AuthenticationRequest, res: Response) => {
  const { id } = req.params;
  const body: Partial<ClientCreateBody> = req.body;
  
  const existingClient = await prisma.client.findUnique({
    where: { id: parseInt(id) }
  });
  
  if (!existingClient) {
    throw new AppError('Cliente no encontrado', 404, 'NOT_FOUND');
  }
  
  // Verificar taxId único si se está cambiando
  if (body.taxId && body.taxId !== existingClient.taxId) {
    const duplicateClient = await prisma.client.findFirst({
      where: { taxId: body.taxId }
    });
    
    if (duplicateClient) {
      throw new AppError('Ya existe un cliente con este número de identificación', 409, 'DUPLICATE_TAX_ID');
    }
  }
  
  const client = await prisma.client.update({
    where: { id: parseInt(id) },
    data: {
      name: body.name,
      email: body.email,
      phone: body.phone,
      taxId: body.taxId,
      address: body.address,
      creditLimit: body.creditLimit,
      creditDays: body.creditDays,
      priceList: body.priceList,
      isActive: body.isActive
    }
  });
  
  res.json({ success: true, data: client });
}));

// Desactivar cliente
router.patch('/:id/deactivate', authenticateToken, asyncHandler(async (req: AuthenticationRequest, res: Response) => {
  const { id } = req.params;
  
  const client = await prisma.client.update({
    where: { id: parseInt(id) },
    data: { isActive: false }
  });
  
  res.json({ success: true, data: client });
}));

// Reactivar cliente
router.patch('/:id/activate', authenticateToken, asyncHandler(async (req: AuthenticationRequest, res: Response) => {
  const { id } = req.params;
  
  const client = await prisma.client.update({
    where: { id: parseInt(id) },
    data: { isActive: true }
  });
  
  res.json({ success: true, data: client });
}));

// Obtener cuenta corriente de cliente
router.get('/:id/account-statement', authenticateToken, asyncHandler(async (req: Request, res: Response) => {
  const { id } = req.params;
  const { startDate, endDate } = req.query;
  
  const client = await prisma.client.findUnique({
    where: { id: parseInt(id) }
  });
  
  if (!client) {
    throw new AppError('Cliente no encontrado', 404, 'NOT_FOUND');
  }
  
  // Construir filtros de fecha
  const dateFilter: any = {};
  if (startDate) dateFilter.gte = new Date(startDate as string);
  if (endDate) dateFilter.lte = new Date(endDate as string);
  
  // Obtener cuentas por cobrar
  const accountReceives = await prisma.accountReceive.findMany({
    where: {
      clientId: parseInt(id),
      ...(Object.keys(dateFilter).length > 0 ? { createdAt: dateFilter } : {})
    },
    include: {
      sale: true,
      payments: true
    },
    orderBy: { createdAt: 'asc' }
  });
  
  // Calcular saldo
  let balance = 0;
  const movementsWithBalance = accountReceives.map(ar => {
    balance += parseFloat(ar.amount.toString()) - parseFloat(ar.paidAmount.toString());
    return {
      ...ar,
      pendingAmount: parseFloat(ar.amount.toString()) - parseFloat(ar.paidAmount.toString()),
      balance
    };
  });
  
  // Obtener ventas asociadas
  const sales = await prisma.sale.findMany({
    where: {
      clientId: parseInt(id),
      ...(Object.keys(dateFilter).length > 0 ? { createdAt: dateFilter } : {})
    },
    include: {
      items: {
        include: {
          product: true
        }
      }
    },
    orderBy: { createdAt: 'desc' }
  });
  
  // Obtener pagos asociados
  const payments = await prisma.payment.findMany({
    where: {
      accountReceive: {
        clientId: parseInt(id)
      },
      ...(Object.keys(dateFilter).length > 0 ? { createdAt: dateFilter } : {})
    },
    orderBy: { createdAt: 'desc' }
  });
  
  res.json({
    success: true,
    data: {
      client: {
        id: client.id,
        name: client.name,
        taxId: client.taxId,
        creditLimit: client.creditLimit,
        currentDebt: client.currentDebt
      },
      movements: movementsWithBalance,
      sales,
      payments,
      currentBalance: balance
    }
  });
}));

// Obtener saldo actual del cliente
router.get('/:id/balance', authenticateToken, asyncHandler(async (req: Request, res: Response) => {
  const { id } = req.params;
  
  const client = await prisma.client.findUnique({
    where: { id: parseInt(id) }
  });
  
  if (!client) {
    throw new AppError('Cliente no encontrado', 404, 'NOT_FOUND');
  }
  
  // Calcular saldo real desde cuentas por cobrar
  const accountReceives = await prisma.accountReceive.findMany({
    where: { clientId: parseInt(id) }
  });
  
  let currentBalance = 0;
  accountReceives.forEach(ar => {
    currentBalance += parseFloat(ar.amount.toString()) - parseFloat(ar.paidAmount.toString());
  });
  
  res.json({
    success: true,
    data: {
      clientId: parseInt(id),
      creditLimit: client.creditLimit,
      currentBalance,
      availableCredit: parseFloat(client.creditLimit.toString()) - currentBalance
    }
  });
}));

// Eliminar cliente
router.delete('/:id', authenticateToken, asyncHandler(async (req: AuthenticationRequest, res: Response) => {
  const { id } = req.params;
  
  // Verificar si tiene movimientos asociados
  const accountReceiveCount = await prisma.accountReceive.count({
    where: { clientId: parseInt(id) }
  });
  
  const saleCount = await prisma.sale.count({
    where: { clientId: parseInt(id) }
  });
  
  if (accountReceiveCount > 0 || saleCount > 0) {
    // Desactivar en lugar de eliminar
    await prisma.client.update({
      where: { id: parseInt(id) },
      data: { isActive: false }
    });
    res.json({ 
      success: true, 
      message: 'Cliente desactivado porque tiene movimientos asociados',
      deactivated: true 
    });
    return;
  }
  
  await prisma.client.delete({
    where: { id: parseInt(id) }
  });
  
  res.json({ success: true, message: 'Cliente eliminado correctamente' });
}));

export default router;
