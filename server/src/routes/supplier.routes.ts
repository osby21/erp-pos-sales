import { Router, Request, Response } from 'express';
import { PrismaClient } from '@prisma/client';
import { authenticateToken } from '../middlewares/authMiddleware';

const router = Router();
const prisma = new PrismaClient();

// Interfaz para el cuerpo de la solicitud de proveedor
interface SupplierCreateBody {
  name: string;
  code?: string;
  contactName?: string;
  email?: string;
  phone?: string;
  address?: string;
  city?: string;
  state?: string;
  country?: string;
  taxId?: string;
  paymentTerms?: number;
  creditLimit?: number;
  webSite?: string;
  notes?: string;
  isActive?: boolean;
}

// Interfaz para parámetros de cuenta corriente
interface AccountStatementParams {
  startDate?: string;
  endDate?: string;
}

// Obtener todos los proveedores
router.get('/', authenticateToken, async (req: Request, res: Response) => {
  try {
    const { search, isActive, city, state } = req.query;

    const where: any = {};

    // Búsqueda por nombre, código o email
    if (search) {
      where.OR = [
        { name: { contains: String(search), mode: 'insensitive' } },
        { code: { contains: String(search), mode: 'insensitive' } },
        { email: { contains: String(search), mode: 'insensitive' } },
        { contactName: { contains: String(search), mode: 'insensitive' } }
      ];
    }

    // Filtrar por estado
    if (isActive !== undefined) {
      where.isActive = isActive === 'true';
    }

    // Filtrar por ubicación
    if (city) {
      where.city = { contains: String(city), mode: 'insensitive' };
    }

    if (state) {
      where.state = { contains: String(state), mode: 'insensitive' };
    }

    const suppliers = await prisma.supplier.findMany({
      where,
      include: {
        _count: {
          select: {
            purchases: true,
            accountPayables: true
          }
        },
        purchases: {
          take: 5,
          orderBy: { createdAt: 'desc' },
          select: {
            id: true,
            purchaseNo: true,
            total: true,
            status: true,
            createdAt: true
          }
        }
      },
      orderBy: { name: 'asc' }
    });

    res.json(suppliers);
  } catch (error) {
    console.error('Error al obtener proveedores:', error);
    res.status(500).json({ error: 'Error al obtener proveedores' });
  }
});

// Obtener proveedor por ID
router.get('/:id', authenticateToken, async (req: Request, res: Response) => {
  try {
    const { id } = req.params;

    const supplier = await prisma.supplier.findUnique({
      where: { id: parseInt(id) },
      include: {
        purchases: {
          take: 10,
          orderBy: { createdAt: 'desc' },
          include: {
            items: {
              include: {
                product: true
              }
            }
          }
        },
        accountPayables: {
          include: {
            payments: true
          }
        }
      }
    });

    if (!supplier) {
      res.status(404).json({ error: 'Proveedor no encontrado' });
      return;
    }

    res.json(supplier);
  } catch (error) {
    console.error('Error al obtener proveedor:', error);
    res.status(500).json({ error: 'Error al obtener proveedor' });
  }
});

// Crear nuevo proveedor
router.post('/', authenticateToken, async (req: Request, res: Response) => {
  try {
    const body: SupplierCreateBody = req.body;

    // Generar código si no se proporciona
    let code = body.code;
    if (!code) {
      const lastSupplier = await prisma.supplier.findFirst({
        orderBy: { id: 'desc' }
      });
      const nextId = (lastSupplier?.id || 0) + 1;
      code = `PROV-${nextId.toString().padStart(5, '0')}`;
    }

    // Verificar código único
    const existingSupplier = await prisma.supplier.findUnique({
      where: { code }
    });

    if (existingSupplier) {
      res.status(400).json({ error: 'Ya existe un proveedor con este código' });
      return;
    }

    const supplier = await prisma.supplier.create({
      data: {
        name: body.name,
        code,
        contactName: body.contactName || null,
        email: body.email || null,
        phone: body.phone || null,
        address: body.address || null,
        taxId: body.taxId || null,
        paymentTerms: body.paymentTerms || 30,
        isActive: body.isActive ?? true
      }
    });

    res.status(201).json(supplier);
  } catch (error) {
    console.error('Error al crear proveedor:', error);
    res.status(500).json({ error: 'Error al crear proveedor' });
  }
});

// Actualizar proveedor
router.put('/:id', authenticateToken, async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const body: Partial<SupplierCreateBody> = req.body;

    const existingSupplier = await prisma.supplier.findUnique({
      where: { id: parseInt(id) }
    });

    if (!existingSupplier) {
      res.status(404).json({ error: 'Proveedor no encontrado' });
      return;
    }

    // Verificar código único si se está cambiando
    if (body.code && body.code !== existingSupplier.code) {
      const duplicateSupplier = await prisma.supplier.findUnique({
        where: { code: body.code }
      });

      if (duplicateSupplier) {
        res.status(400).json({ error: 'Ya existe un proveedor con este código' });
        return;
      }
    }

    const supplier = await prisma.supplier.update({
      where: { id: parseInt(id) },
      data: {
        name: body.name,
        code: body.code,
        contactName: body.contactName,
        email: body.email,
        phone: body.phone,
        address: body.address,
        taxId: body.taxId,
        paymentTerms: body.paymentTerms,
        isActive: body.isActive
      }
    });

    res.json(supplier);
  } catch (error) {
    console.error('Error al actualizar proveedor:', error);
    res.status(500).json({ error: 'Error al actualizar proveedor' });
  }
});

// Desactivar proveedor
router.patch('/:id/deactivate', authenticateToken, async (req: Request, res: Response) => {
  try {
    const { id } = req.params;

    const supplier = await prisma.supplier.update({
      where: { id: parseInt(id) },
      data: { isActive: false }
    });

    res.json({ message: 'Proveedor desactivado correctamente', supplier });
  } catch (error) {
    console.error('Error al desactivar proveedor:', error);
    res.status(500).json({ error: 'Error al desactivar proveedor' });
  }
});

// Reactivar proveedor
router.patch('/:id/activate', authenticateToken, async (req: Request, res: Response) => {
  try {
    const { id } = req.params;

    const supplier = await prisma.supplier.update({
      where: { id: parseInt(id) },
      data: { isActive: true }
    });

    res.json({ message: 'Proveedor activado correctamente', supplier });
  } catch (error) {
    console.error('Error al activar proveedor:', error);
    res.status(500).json({ error: 'Error al activar proveedor' });
  }
});

// Obtener cuenta corriente del proveedor
router.get('/:id/account-statement', authenticateToken, async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const { startDate, endDate } = req.query as AccountStatementParams;

    const supplier = await prisma.supplier.findUnique({
      where: { id: parseInt(id) }
    });

    if (!supplier) {
      res.status(404).json({ error: 'Proveedor no encontrado' });
      return;
    }

    // Construir filtros de fecha
    const dateFilter: any = {};
    if (startDate) dateFilter.gte = new Date(startDate);
    if (endDate) dateFilter.lte = new Date(endDate);

    // Obtener órdenes de compra
    const purchases = await prisma.purchase.findMany({
      where: {
        supplierId: parseInt(id),
        ...(Object.keys(dateFilter).length > 0 ? { createdAt: dateFilter } : {})
      },
      include: {
        items: {
          include: {
            product: true
          }
        }
      },
      orderBy: { createdAt: 'asc' }
    });

    // Obtener cuentas por pagar
    const accountPayables = await prisma.accountPayable.findMany({
      where: {
        supplierId: parseInt(id),
        ...(Object.keys(dateFilter).length > 0 ? { createdAt: dateFilter } : {})
      },
      include: {
        payments: true
      },
      orderBy: { createdAt: 'asc' }
    });

    // Calcular saldos
    let totalPurchases = 0;
    let totalPaid = 0;
    let totalPending = 0;

    accountPayables.forEach(ap => {
      totalPurchases += Number(ap.amount);
      totalPaid += Number(ap.paidAmount);
      totalPending += Number(ap.amount) - Number(ap.paidAmount);
    });

    // Resumen por mes
    const monthlySummary: { [key: string]: { purchases: number; paid: number } } = {};
    purchases.forEach((order: any) => {
      const monthKey = new Date(order.createdAt).toISOString().slice(0, 7);
      if (!monthlySummary[monthKey]) {
        monthlySummary[monthKey] = { purchases: 0, paid: 0 };
      }
      monthlySummary[monthKey].purchases += Number(order.total);
    });

    accountPayables.forEach((ap: any) => {
      const monthKey = new Date(ap.createdAt).toISOString().slice(0, 7);
      if (!monthlySummary[monthKey]) {
        monthlySummary[monthKey] = { purchases: 0, paid: 0 };
      }
      monthlySummary[monthKey].paid += Number(ap.paidAmount);
    });

    res.json({
      supplier,
      summary: {
        totalPurchases,
        totalPaid,
        totalPending,
        overdueAmount: totalPending
      },
      monthlySummary,
      purchases,
      accountPayables
    });
  } catch (error) {
    console.error('Error al obtener cuenta corriente:', error);
    res.status(500).json({ error: 'Error al obtener cuenta corriente del proveedor' });
  }
});

// Obtener saldo actual del proveedor
router.get('/:id/balance', authenticateToken, async (req: Request, res: Response) => {
  try {
    const { id } = req.params;

    const supplier = await prisma.supplier.findUnique({
      where: { id: parseInt(id) }
    });

    if (!supplier) {
      res.status(404).json({ error: 'Proveedor no encontrado' });
      return;
    }

    // Calcular saldo real desde cuentas por pagar
    const accountPayables = await prisma.accountPayable.findMany({
      where: { supplierId: parseInt(id) }
    });

    let totalDebt = 0;
    let totalPaid = 0;

    accountPayables.forEach(ap => {
      totalDebt += Number(ap.amount);
      totalPaid += Number(ap.paidAmount);
    });

    const pendingBalance = totalDebt - totalPaid;

    res.json({
      supplierId: parseInt(id),
      supplierName: supplier.name,
      totalDebt,
      totalPaid,
      pendingBalance,
      availableCredit: 0,
      hasOverdue: false
    });
  } catch (error) {
    console.error('Error al obtener saldo:', error);
    res.status(500).json({ error: 'Error al obtener saldo del proveedor' });
  }
});

// Obtener proveedores con deuda pendiente
router.get('/reports/pending-balance', authenticateToken, async (_req: Request, res: Response) => {
  try {
    const suppliers = await prisma.supplier.findMany({
      where: { isActive: true },
      include: {
        accountPayables: {
          include: {
            payments: true
          }
        }
      }
    });

    const suppliersWithBalance = suppliers.map((supplier: any) => {
      let totalDebt = 0;
      let totalPaid = 0;

      supplier.accountPayables.forEach((ap: any) => {
        totalDebt += Number(ap.amount);
        totalPaid += Number(ap.paidAmount);
      });

      const pendingBalance = totalDebt - totalPaid;

      return {
        ...supplier,
        totalDebt,
        totalPaid,
        pendingBalance,
        availableCredit: 0,
        hasOverdue: false
      };
    });

    // Filtrar solo los que tienen deuda pendiente
    const suppliersWithDebt = suppliersWithBalance.filter((s: any) => s.pendingBalance > 0);

    const totalDebt = suppliersWithDebt.reduce((sum: number, s: any) => sum + s.pendingBalance, 0);

    res.json({
      summary: {
        totalSuppliers: suppliers.length,
        suppliersWithDebt: suppliersWithDebt.length,
        totalDebt
      },
      suppliers: suppliersWithDebt
    });
  } catch (error) {
    console.error('Error al obtener proveedores con deuda:', error);
    res.status(500).json({ error: 'Error al obtener reporte de saldos' });
  }
});

// Obtener historial de compras con un proveedor
router.get('/:id/purchase-history', authenticateToken, async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const { startDate, endDate, status, limit } = req.query;

    const dateFilter: any = {};
    if (startDate) dateFilter.gte = new Date(String(startDate));
    if (endDate) dateFilter.lte = new Date(String(endDate));

    const where: any = {
      supplierId: parseInt(id),
      ...(Object.keys(dateFilter).length > 0 ? { createdAt: dateFilter } : {})
    };

    if (status) {
      where.status = status;
    }

    const purchases = await prisma.purchase.findMany({
      where,
      include: {
        items: {
          include: {
            product: true
          }
        },
        user: {
          select: { id: true, firstName: true, lastName: true }
        }
      },
      orderBy: { createdAt: 'desc' },
      take: parseInt(String(limit)) || 50
    });

    // Calcular estadísticas
    const stats = {
      totalOrders: purchases.length,
      totalAmount: purchases.reduce((sum: number, po: any) => sum + Number(po.total), 0),
      byStatus: {
        PENDING: purchases.filter((po: any) => po.status === 'PENDING').length,
        ORDERED: purchases.filter((po: any) => po.status === 'ORDERED').length,
        RECEIVED: purchases.filter((po: any) => po.status === 'RECEIVED').length,
        CANCELLED: purchases.filter((po: any) => po.status === 'CANCELLED').length
      }
    };

    res.json({
      supplierId: parseInt(id),
      stats,
      purchases
    });
  } catch (error) {
    console.error('Error al obtener historial de compras:', error);
    res.status(500).json({ error: 'Error al obtener historial de compras' });
  }
});

// Eliminar proveedor (solo si no tiene movimientos)
router.delete('/:id', authenticateToken, async (req: Request, res: Response) => {
  try {
    const { id } = req.params;

    // Verificar si tiene órdenes de compra asociadas
    const purchaseCount = await prisma.purchase.count({
      where: { supplierId: parseInt(id) }
    });

    // Verificar si tiene cuentas por pagar asociadas
    const accountPayableCount = await prisma.accountPayable.count({
      where: { supplierId: parseInt(id) }
    });

    if (purchaseCount > 0 || accountPayableCount > 0) {
      // Desactivar en lugar de eliminar
      await prisma.supplier.update({
        where: { id: parseInt(id) },
        data: { isActive: false }
      });
      res.json({
        message: 'Proveedor desactivado porque tiene movimientos asociados',
        deactivated: true
      });
      return;
    }

    await prisma.supplier.delete({
      where: { id: parseInt(id) }
    });

    res.json({ message: 'Proveedor eliminado correctamente' });
  } catch (error) {
    console.error('Error al eliminar proveedor:', error);
    res.status(500).json({ error: 'Error al eliminar proveedor' });
  }
});

// Obtener contactos de un proveedor
router.get('/:id/contacts', authenticateToken, async (req: Request, res: Response) => {
  try {
    const { id } = req.params;

    const supplier = await prisma.supplier.findUnique({
      where: { id: parseInt(id) },
      select: {
        id: true,
        name: true,
        contactName: true,
        email: true,
        phone: true
      }
    });

    if (!supplier) {
      res.status(404).json({ error: 'Proveedor no encontrado' });
      return;
    }

    // Construir lista de contactos
    const contacts = [];

    if (supplier.contactName) {
      contacts.push({
        type: 'PRINCIPAL',
        name: supplier.contactName,
        phone: supplier.phone,
        email: supplier.email
      });
    }

    if (supplier.name) {
      contacts.push({
        type: 'GENERAL',
        name: supplier.name,
        phone: supplier.phone,
        email: supplier.email
      });
    }

    res.json(contacts);
  } catch (error) {
    console.error('Error al obtener contactos:', error);
    res.status(500).json({ error: 'Error al obtener contactos del proveedor' });
  }
});

// Obtener productos comprados a un proveedor
router.get('/:id/products', authenticateToken, async (req: Request, res: Response) => {
  try {
    const { id } = req.params;

    // Obtener productos de las órdenes de compra
    const purchases = await prisma.purchase.findMany({
      where: { supplierId: parseInt(id) },
      include: {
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

    // Agrupar por producto
    const productStats: { [key: number]: { product: any; totalQuantity: number; totalAmount: number; lastPurchase: Date } } = {};

    purchases.forEach((order: any) => {
      order.items.forEach((item: any) => {
        if (!productStats[item.productId]) {
          productStats[item.productId] = {
            product: item.product,
            totalQuantity: 0,
            totalAmount: 0,
            lastPurchase: order.createdAt
          };
        }

        productStats[item.productId].totalQuantity += item.quantity;
        productStats[item.productId].totalAmount += Number(item.total);
        
        if (order.createdAt > productStats[item.productId].lastPurchase) {
          productStats[item.productId].lastPurchase = order.createdAt;
        }
      });
    });

    const products = Object.values(productStats).sort((a: any, b: any) => b.totalAmount - a.totalAmount);

    res.json({
      supplierId: parseInt(id),
      totalProducts: products.length,
      products
    });
  } catch (error) {
    console.error('Error al obtener productos:', error);
    res.status(500).json({ error: 'Error al obtener productos del proveedor' });
  }
});

export default router;
