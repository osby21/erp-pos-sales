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

// ============ CUENTAS POR COBRAR ============

// Obtener cuentas por cobrar
router.get('/receivable', authenticateToken, asyncHandler(async (req: Request, res: Response) => {
  const { clientId, status } = req.query;
  
  const where: any = {};
  
  if (clientId) where.clientId = parseInt(clientId as string);
  if (status) where.status = status;
  
  const accountReceives = await prisma.accountReceive.findMany({
    where,
    include: {
      client: true,
      sale: true,
      payments: true
    },
    orderBy: { dueDate: 'asc' }
  });
  
  // Calcular montos pendientes
  const receivables = accountReceives.map(ar => {
    const paidAmount = ar.payments.reduce((sum, p) => sum + parseFloat(p.amount.toString()), 0);
    const pendingAmount = parseFloat(ar.amount.toString()) - paidAmount;
    const isOverdue = new Date(ar.dueDate) < new Date() && pendingAmount > 0 && ar.status !== 'PAID';
    
    return {
      ...ar,
      paidAmount,
      pendingAmount,
      isOverdue
    };
  });
  
  // Filtrar por estado si se solicita
  let filteredReceivables = receivables;
  if (status === 'OVERDUE') {
    filteredReceivables = receivables.filter(r => r.isOverdue);
  } else if (status === 'PENDING') {
    filteredReceivables = receivables.filter(r => !r.isOverdue && r.pendingAmount > 0);
  }
  
  const summary = {
    total: filteredReceivables.length,
    totalAmount: filteredReceivables.reduce((sum, r) => sum + r.pendingAmount, 0),
    overdueCount: filteredReceivables.filter(r => r.isOverdue).length,
    overdueAmount: filteredReceivables.filter(r => r.isOverdue).reduce((sum, r) => sum + r.pendingAmount, 0)
  };
  
  res.json({ success: true, data: { summary, receivables: filteredReceivables } });
}));

// Registrar pago de cuenta por cobrar
router.post('/receivable/:id/pay', [
  authenticateToken,
  body('amount').isNumeric().withMessage('Monto requerido'),
  body('paymentMethod').isIn(['CASH', 'CARD', 'TRANSFER', 'CHECK', 'CREDIT']).withMessage('Método de pago inválido'),
  validateRequest,
], asyncHandler(async (req: AuthenticationRequest, res: Response) => {
  const { id } = req.params;
  const { amount, paymentMethod, reference } = req.body;
  
  const accountReceive = await prisma.accountReceive.findUnique({
    where: { id: parseInt(id) },
    include: {
      payments: true,
      client: true
    }
  });
  
  if (!accountReceive) {
    throw new AppError('Cuenta por cobrar no encontrada', 404, 'NOT_FOUND');
  }
  
  const paidAmount = accountReceive.payments.reduce((sum, p) => sum + parseFloat(p.amount.toString()), 0);
  const pendingAmount = parseFloat(accountReceive.amount.toString()) - paidAmount;
  
  if (parseFloat(amount.toString()) > pendingAmount) {
    throw new AppError('El monto del pago no puede ser mayor al saldo pendiente', 400, 'INVALID_AMOUNT');
  }
  
  await prisma.$transaction(async (tx) => {
    // Registrar pago
    await tx.payment.create({
      data: {
        accountReceiveId: accountReceive.id,
        amount: parseFloat(amount.toString()),
        paymentMethod: paymentMethod as any,
        reference: reference || null
      }
    });
    
    // Actualizar cuenta por cobrar
    const newPaidAmount = paidAmount + parseFloat(amount.toString());
    const newStatus = newPaidAmount >= parseFloat(accountReceive.amount.toString()) ? 'PAID' : 'PARTIAL';
    
    await tx.accountReceive.update({
      where: { id: parseInt(id) },
      data: {
        paidAmount: newPaidAmount,
        status: newStatus
      }
    });
    
    // Actualizar deuda del cliente
    if (accountReceive.clientId) {
      await tx.client.update({
        where: { id: accountReceive.clientId },
        data: { currentDebt: { decrement: parseFloat(amount.toString()) } }
      });
    }
  });
  
  res.json({ success: true, message: 'Pago registrado correctamente' });
}));

// ============ CUENTAS POR PAGAR ============

// Obtener cuentas por pagar
router.get('/payable', authenticateToken, asyncHandler(async (req: Request, res: Response) => {
  const { supplierId, status } = req.query;
  
  const where: any = {};
  
  if (supplierId) where.supplierId = parseInt(supplierId as string);
  if (status) where.status = status;
  
  const accountPayables = await prisma.accountPayable.findMany({
    where,
    include: {
      supplier: true,
      purchase: true,
      payments: true
    },
    orderBy: { dueDate: 'asc' }
  });
  
  // Calcular montos pendientes
  const payables = accountPayables.map(ap => {
    const paidAmount = ap.payments.reduce((sum, p) => sum + parseFloat(p.amount.toString()), 0);
    const pendingAmount = parseFloat(ap.amount.toString()) - paidAmount;
    const isOverdue = new Date(ap.dueDate) < new Date() && pendingAmount > 0 && ap.status !== 'PAID';
    
    return {
      ...ap,
      paidAmount,
      pendingAmount,
      isOverdue
    };
  });
  
  const summary = {
    total: payables.length,
    totalAmount: payables.reduce((sum, p) => sum + p.pendingAmount, 0),
    overdueCount: payables.filter(p => p.isOverdue).length,
    overdueAmount: payables.filter(p => p.isOverdue).reduce((sum, p) => sum + p.pendingAmount, 0)
  };
  
  res.json({ success: true, data: { summary, payables } });
}));

// Registrar pago de cuenta por pagar
router.post('/payable/:id/pay', [
  authenticateToken,
  body('amount').isNumeric().withMessage('Monto requerido'),
  body('paymentMethod').isIn(['CASH', 'CARD', 'TRANSFER', 'CHECK']).withMessage('Método de pago inválido'),
  validateRequest,
], asyncHandler(async (req: AuthenticationRequest, res: Response) => {
  const { id } = req.params;
  const { amount, paymentMethod, reference } = req.body;
  
  const accountPayable = await prisma.accountPayable.findUnique({
    where: { id: parseInt(id) },
    include: { payments: true }
  });
  
  if (!accountPayable) {
    throw new AppError('Cuenta por pagar no encontrada', 404, 'NOT_FOUND');
  }
  
  const paidAmount = accountPayable.payments.reduce((sum, p) => sum + parseFloat(p.amount.toString()), 0);
  const pendingAmount = parseFloat(accountPayable.amount.toString()) - paidAmount;
  
  if (parseFloat(amount.toString()) > pendingAmount) {
    throw new AppError('El monto del pago no puede ser mayor al saldo pendiente', 400, 'INVALID_AMOUNT');
  }
  
  // Registrar pago
  await prisma.payment.create({
    data: {
      accountPayableId: accountPayable.id,
      amount: parseFloat(amount.toString()),
      paymentMethod: paymentMethod as any,
      reference: reference || null
    }
  });
  
  // Actualizar cuenta por pagar
  const newPaidAmount = paidAmount + parseFloat(amount.toString());
  const newStatus = newPaidAmount >= parseFloat(accountPayable.amount.toString()) ? 'PAID' : 'PARTIAL';
  
  await prisma.accountPayable.update({
    where: { id: parseInt(id) },
    data: {
      paidAmount: newPaidAmount,
      status: newStatus
    }
  });
  
  res.json({ success: true, message: 'Pago registrado correctamente' });
}));

// ============ PAGOS ============

// Obtener pagos
router.get('/payments', authenticateToken, asyncHandler(async (req: Request, res: Response) => {
  const { accountReceiveId, accountPayableId, startDate, endDate } = req.query;
  
  const where: any = {};
  
  if (accountReceiveId) where.accountReceiveId = parseInt(accountReceiveId as string);
  if (accountPayableId) where.accountPayableId = parseInt(accountPayableId as string);
  
  if (startDate || endDate) {
    where.createdAt = {};
    if (startDate) where.createdAt.gte = new Date(startDate as string);
    if (endDate) where.createdAt.lte = new Date(endDate as string);
  }
  
  const payments = await prisma.payment.findMany({
    where,
    include: {
      accountReceive: {
        include: { client: true }
      },
      accountPayable: {
        include: { supplier: true }
      }
    },
    orderBy: { createdAt: 'desc' }
  });
  
  res.json({ success: true, data: payments });
}));

export default router;
