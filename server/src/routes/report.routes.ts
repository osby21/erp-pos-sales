import { Router, Request, Response } from 'express';
import { PrismaClient } from '@prisma/client';
import { authenticateToken } from '../middlewares/authMiddleware';
import { asyncHandler, AppError } from '../middlewares/errorHandler';

const router = Router();
const prisma = new PrismaClient();

// Interfaz para parámetros de reportes
interface ReportParams {
  startDate?: string;
  endDate?: string;
  warehouseId?: number | string;
  categoryId?: number | string;
  clientId?: number;
  supplierId?: number | string;
  productId?: number;
}

// Reporte de ventas por período
router.get('/sales', authenticateToken, asyncHandler(async (req: Request, res: Response) => {
  const { startDate, endDate, warehouseId } = req.query as ReportParams;
  
  const dateFilter: any = {};
  if (startDate) dateFilter.gte = new Date(startDate);
  if (endDate) dateFilter.lte = new Date(endDate);
  
  const where: any = {
    status: { not: 'CANCELLED' },
    ...(Object.keys(dateFilter).length > 0 ? { createdAt: dateFilter } : {})
  };
  
  if (warehouseId) where.warehouseId = parseInt(warehouseId as string);
  
  const sales = await prisma.sale.findMany({
    where,
    include: {
      client: true,
      user: {
        select: { id: true, firstName: true, lastName: true }
      },
      warehouse: true,
      items: {
        include: {
          product: {
            include: {
              category: true
            }
          }
        }
      }
    },
    orderBy: { createdAt: 'desc' }
  });
  
  // Calcular totales
  const totalSales = sales.length;
  const totalAmount = sales.reduce((sum, sale) => sum + parseFloat(sale.total.toString()), 0);
  const totalTax = sales.reduce((sum, sale) => sum + parseFloat(sale.taxAmount.toString()), 0);
  const totalDiscount = sales.reduce((sum, sale) => sum + parseFloat(sale.discountAmount.toString()), 0);
  
  // Ventas por día
  const salesByDay: { [key: string]: number } = {};
  sales.forEach(sale => {
    const dateKey = sale.createdAt.toISOString().split('T')[0];
    salesByDay[dateKey] = (salesByDay[dateKey] || 0) + parseFloat(sale.total.toString());
  });
  
  // Ventas por método de pago
  const salesByPaymentMethod: { [key: string]: number } = {};
  sales.forEach(sale => {
    const method = sale.paymentMethod || 'CASH';
    salesByPaymentMethod[method] = (salesByPaymentMethod[method] || 0) + parseFloat(sale.total.toString());
  });
  
  // Productos más vendidos
  const productSales: { [key: number]: { product: any; quantity: number; amount: number } } = {};
  sales.forEach(sale => {
    sale.items.forEach(detail => {
      if (!productSales[detail.productId]) {
        productSales[detail.productId] = {
          product: detail.product,
          quantity: 0,
          amount: 0
        };
      }
      productSales[detail.productId].quantity += detail.quantity;
      productSales[detail.productId].amount += parseFloat(detail.total.toString());
    });
  });
  
  const topProducts = Object.values(productSales)
    .sort((a, b) => b.quantity - a.quantity)
    .slice(0, 20);
  
  res.json({
    success: true,
    data: {
      summary: {
        totalSales,
        totalAmount,
        totalTax,
        totalDiscount,
        averageTicket: totalSales > 0 ? totalAmount / totalSales : 0
      },
      salesByDay,
      salesByPaymentMethod,
      topProducts,
      sales
    }
  });
}));

// Reporte de inventario
router.get('/inventory', authenticateToken, asyncHandler(async (req: Request, res: Response) => {
  const { warehouseId, categoryId } = req.query as ReportParams;
  
  const where: any = {};
  if (warehouseId) where.warehouseId = parseInt(warehouseId as string);
  
  const inventory = await prisma.productLocation.findMany({
    where,
    include: {
      product: {
        include: {
          category: true
        }
      },
      warehouse: true,
      location: true
    },
    orderBy: { product: { name: 'asc' } }
  });
  
  // Filtrar por categoría si se especifica
  let filteredInventory = inventory;
  if (categoryId) {
    filteredInventory = inventory.filter(i => i.product.categoryId === parseInt(categoryId as string));
  }
  
  // Calcular valor del inventario
  const totalValue = filteredInventory.reduce((sum, item) => {
    return sum + (item.quantity * parseFloat(item.product.costPrice.toString()));
  }, 0);
  
  const totalRetailValue = filteredInventory.reduce((sum, item) => {
    return sum + (item.quantity * parseFloat(item.product.salePrice.toString()));
  }, 0);
  
  // Productos con stock bajo
  const lowStock = filteredInventory.filter(item => item.quantity <= item.product.minStock);
  
  // Productos sin stock
  const outOfStock = filteredInventory.filter(item => item.quantity === 0);
  
  // Resumen por categoría
  const byCategory: { [key: string]: { quantity: number; value: number } } = {};
  filteredInventory.forEach(item => {
    const categoryName = item.product.category?.name || 'Sin categoría';
    if (!byCategory[categoryName]) {
      byCategory[categoryName] = { quantity: 0, value: 0 };
    }
    byCategory[categoryName].quantity += item.quantity;
    byCategory[categoryName].value += item.quantity * parseFloat(item.product.costPrice.toString());
  });
  
  res.json({
    success: true,
    data: {
      summary: {
        totalItems: filteredInventory.length,
        totalQuantity: filteredInventory.reduce((sum, i) => sum + i.quantity, 0),
        totalCostValue: totalValue,
        totalRetailValue: totalRetailValue,
        potentialProfit: totalRetailValue - totalValue,
        lowStockCount: lowStock.length,
        outOfStockCount: outOfStock.length
      },
      byCategory,
      lowStock,
      outOfStock,
      inventory: filteredInventory
    }
  });
}));

// Reporte de cuenta corriente de clientes
router.get('/client-accounts', authenticateToken, asyncHandler(async (_req: Request, res: Response) => {
  const clients = await prisma.client.findMany({
    where: { isActive: true }
  });
  
  const clientAccounts = await Promise.all(
    clients.map(async (client) => {
      const accountReceives = await prisma.accountReceive.findMany({
        where: { clientId: client.id },
        include: { payments: true },
        orderBy: { createdAt: 'desc' }
      });
      
      let currentBalance = 0;
      accountReceives.forEach(ar => {
        const paid = ar.payments.reduce((sum, p) => sum + parseFloat(p.amount.toString()), 0);
        currentBalance += parseFloat(ar.amount.toString()) - paid;
      });
      
      const lastMovement = accountReceives[0];
      
      return {
        client: {
          id: client.id,
          name: client.name,
          taxId: client.taxId,
          creditLimit: client.creditLimit
        },
        currentBalance,
        availableCredit: parseFloat(client.creditLimit.toString()) - currentBalance,
        isOverdue: currentBalance > parseFloat(client.creditLimit.toString()),
        lastMovementDate: lastMovement?.createdAt
      };
    })
  );
  
  // Filtrar solo clientes con saldo
  const clientsWithDebt = clientAccounts.filter(ca => ca.currentBalance > 0);
  
  const totalDebt = clientsWithDebt.reduce((sum, ca) => sum + ca.currentBalance, 0);
  
  res.json({
    success: true,
    data: {
      summary: {
        totalClients: clientAccounts.length,
        clientsWithDebt: clientsWithDebt.length,
        totalDebt,
        overdueClients: clientsWithDebt.filter(ca => ca.isOverdue).length
      },
      accounts: clientAccounts,
      debtors: clientsWithDebt
    }
  });
}));

// Reporte de compras
router.get('/purchases', authenticateToken, asyncHandler(async (req: Request, res: Response) => {
  const { startDate, endDate, supplierId } = req.query as ReportParams;
  
  const dateFilter: any = {};
  if (startDate) dateFilter.gte = new Date(startDate);
  if (endDate) dateFilter.lte = new Date(endDate);
  
  const where: any = {
    ...(Object.keys(dateFilter).length > 0 ? { createdAt: dateFilter } : {})
  };
  
  if (supplierId) where.supplierId = parseInt(supplierId as string);
  
  const purchases = await prisma.purchase.findMany({
    where,
    include: {
      supplier: true,
      items: {
        include: {
          product: true
        }
      }
    },
    orderBy: { createdAt: 'desc' }
  });
  
  const totalAmount = purchases.reduce((sum, order) => sum + parseFloat(order.total.toString()), 0);
  const pendingOrders = purchases.filter(o => o.status === 'PENDING' || o.status === 'ORDERED');
  const completedOrders = purchases.filter(o => o.status === 'RECEIVED');
  
  // Compras por proveedor
  const bySupplier: { [key: string]: number } = {};
  purchases.forEach(order => {
    const supplierName = order.supplier.name;
    bySupplier[supplierName] = (bySupplier[supplierName] || 0) + parseFloat(order.total.toString());
  });
  
  res.json({
    success: true,
    data: {
      summary: {
        totalOrders: purchases.length,
        totalAmount,
        pendingOrders: pendingOrders.length,
        completedOrders: completedOrders.length
      },
      bySupplier,
      purchases
    }
  });
}));

// Reporte de productos
router.get('/products', authenticateToken, asyncHandler(async (req: Request, res: Response) => {
  const { categoryId } = req.query as ReportParams;
  
  const where: any = { isActive: true };
  if (categoryId) where.categoryId = typeof categoryId === 'string' ? parseInt(categoryId) : categoryId;
  
  const products = await prisma.product.findMany({
    where,
    include: {
      category: true,
      productLocations: {
        include: {
          location: true
        }
      }
    },
    orderBy: { name: 'asc' }
  });
  
  // Calcular métricas por producto
  const productMetrics = products.map(product => {
    const totalStock = product.productLocations.reduce((sum: number, inv: any) => sum + inv.quantity, 0);
    const totalValue = totalStock * parseFloat(product.costPrice.toString());
    
    return {
      id: product.id,
      sku: product.sku,
      name: product.name,
      category: product.category,
      totalStock,
      totalValue,
      costPrice: product.costPrice,
      salePrice: product.salePrice,
      minStock: product.minStock,
      isLowStock: totalStock <= product.minStock,
      isOutOfStock: totalStock === 0,
      locations: product.productLocations
    };
  });
  
  const totalInventoryValue = productMetrics.reduce((sum, p) => sum + p.totalValue, 0);
  
  // Productos por categoría
  const byCategory: { [key: string]: number } = {};
  productMetrics.forEach(p => {
    const categoryName = p.category?.name || 'Sin categoría';
    byCategory[categoryName] = (byCategory[categoryName] || 0) + p.totalValue;
  });
  
  res.json({
    success: true,
    data: {
      summary: {
        totalProducts: products.length,
        totalInventoryValue,
        lowStockProducts: productMetrics.filter(p => p.isLowStock).length,
        outOfStockProducts: productMetrics.filter(p => p.isOutOfStock).length
      },
      byCategory,
      products: productMetrics
    }
  });
}));

// Reporte de kardex
router.get('/kardex/:productId', authenticateToken, asyncHandler(async (req: Request, res: Response) => {
  const { productId } = req.params;
  const { startDate, endDate, warehouseId } = req.query as ReportParams;
  
  const product = await prisma.product.findUnique({
    where: { id: parseInt(productId) },
    include: {
      category: true
    }
  });
  
  if (!product) {
    throw new AppError('Producto no encontrado', 404, 'NOT_FOUND');
  }
  
  const dateFilter: any = {};
  if (startDate) dateFilter.gte = new Date(startDate);
  if (endDate) dateFilter.lte = new Date(endDate);
  
  const where: any = {
    productId: parseInt(productId),
    ...(Object.keys(dateFilter).length > 0 ? { createdAt: dateFilter } : {})
  };
  
  if (warehouseId) where.warehouseId = typeof warehouseId === 'string' ? parseInt(warehouseId) : warehouseId;
  
  const movements = await prisma.inventoryMovement.findMany({
    where,
    include: {
      warehouse: true,
      user: {
        select: { id: true, firstName: true, lastName: true }
      }
    },
    orderBy: { createdAt: 'asc' }
  });
  
  // Calcular existencias
  let currentStock = 0;
  const movementsWithBalance = movements.map(m => {
    const quantity = m.quantity;
    if (['IN_PURCHASE', 'IN_RETURN', 'IN_ADJUSTMENT', 'OUT_TRANSFER_IN'].includes(m.type)) {
      currentStock += quantity;
    } else {
      currentStock -= quantity;
    }
    return {
      ...m,
      balance: currentStock
    };
  });
  
  res.json({
    success: true,
    data: {
      product,
      movements: movementsWithBalance,
      currentStock
    }
  });
}));

// Reporte de rentabilidad
router.get('/profitability', authenticateToken, asyncHandler(async (req: Request, res: Response) => {
  const { startDate, endDate } = req.query as ReportParams;
  
  const dateFilter: any = {};
  if (startDate) dateFilter.gte = new Date(startDate);
  if (endDate) dateFilter.lte = new Date(endDate);
  
  const where: any = {
    status: { not: 'CANCELLED' },
    ...(Object.keys(dateFilter).length > 0 ? { createdAt: dateFilter } : {})
  };
  
  const sales = await prisma.sale.findMany({
    where,
    include: {
      items: {
        include: {
          product: true
        }
      }
    }
  });
  
  // Calcular rentabilidad por producto
  const productProfitability: { [key: number]: { 
    product: any; 
    quantity: number; 
    revenue: number; 
    cost: number; 
    profit: number;
    margin: number;
  } } = {};
  
  sales.forEach(sale => {
    sale.items.forEach(detail => {
      if (!productProfitability[detail.productId]) {
        productProfitability[detail.productId] = {
          product: detail.product,
          quantity: 0,
          revenue: 0,
          cost: 0,
          profit: 0,
          margin: 0
        };
      }
      
      const cost = detail.quantity * parseFloat(detail.costPrice.toString());
      const revenue = parseFloat(detail.total.toString());
      const profit = revenue - cost;
      
      productProfitability[detail.productId].quantity += detail.quantity;
      productProfitability[detail.productId].revenue += revenue;
      productProfitability[detail.productId].cost += cost;
      productProfitability[detail.productId].profit += profit;
    });
  });
  
  // Calcular márgenes
  Object.values(productProfitability).forEach(p => {
    p.margin = p.revenue > 0 ? (p.profit / p.revenue) * 100 : 0;
  });
  
  const products = Object.values(productProfitability)
    .sort((a, b) => b.profit - a.profit);
  
  const totalRevenue = products.reduce((sum, p) => sum + p.revenue, 0);
  const totalCost = products.reduce((sum, p) => sum + p.cost, 0);
  const totalProfit = products.reduce((sum, p) => sum + p.profit, 0);
  const overallMargin = totalRevenue > 0 ? (totalProfit / totalRevenue) * 100 : 0;
  
  res.json({
    success: true,
    data: {
      summary: {
        totalRevenue,
        totalCost,
        totalProfit,
        overallMargin,
        productCount: products.length
      },
      products
    }
  });
}));

// Dashboard principal
router.get('/dashboard', authenticateToken, asyncHandler(async (_req: Request, res: Response) => {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  
  const startOfMonth = new Date(today.getFullYear(), today.getMonth(), 1);
  const startOfLastMonth = new Date(today.getFullYear(), today.getMonth() - 1, 1);
  const endOfLastMonth = new Date(today.getFullYear(), today.getMonth(), 0);
  
  // Ventas de hoy
  const todaySales = await prisma.sale.findMany({
    where: {
      createdAt: { gte: today },
      status: { not: 'CANCELLED' }
    }
  });
  
  const todayRevenue = todaySales.reduce((sum, s) => sum + parseFloat(s.total.toString()), 0);
  const todayCount = todaySales.length;
  
  // Ventas del mes actual
  const monthSales = await prisma.sale.findMany({
    where: {
      createdAt: { gte: startOfMonth },
      status: { not: 'CANCELLED' }
    }
  });
  
  const monthRevenue = monthSales.reduce((sum, s) => sum + parseFloat(s.total.toString()), 0);
  const monthCount = monthSales.length;
  
  // Ventas del mes anterior
  const lastMonthSales = await prisma.sale.findMany({
    where: {
      createdAt: { gte: startOfLastMonth, lte: endOfLastMonth },
      status: { not: 'CANCELLED' }
    }
  });
  
  const lastMonthRevenue = lastMonthSales.reduce((sum, s) => sum + parseFloat(s.total.toString()), 0);
  
  // Variación porcentual
  const revenueGrowth = lastMonthRevenue > 0 
    ? ((monthRevenue - lastMonthRevenue) / lastMonthRevenue) * 100 
    : 0;
  
  // Productos con stock bajo
  const lowStockItems = await prisma.productLocation.findMany({
    where: {
      quantity: { lte: 10 }
    },
    include: {
      product: true,
      warehouse: true,
      location: true
    },
    take: 10
  });
  
  // Ventas recientes
  const recentSales = await prisma.sale.findMany({
    where: { status: { not: 'CANCELLED' } },
    include: {
      client: true,
      user: {
        select: { id: true, firstName: true, lastName: true }
      }
    },
    orderBy: { createdAt: 'desc' },
    take: 10
  });
  
  // Pedidos pendientes
  const pendingOrders = await prisma.purchase.count({
    where: { status: { in: ['PENDING', 'ORDERED'] } }
  });
  
  // Cuentas por cobrar vencidas
  const overdueReceivables = await prisma.accountReceive.count({
    where: {
      status: { in: ['PENDING', 'PARTIAL'] },
      dueDate: { lt: new Date() }
    }
  });
  
  // Total deuda de clientes
  const clients = await prisma.client.findMany({
    where: { isActive: true }
  });
  
  let totalClientDebt = 0;
  for (const client of clients) {
    const accountReceives = await prisma.accountReceive.findMany({
      where: { clientId: client.id },
      include: { payments: true }
    });
    
    accountReceives.forEach(ar => {
      const paid = ar.payments.reduce((sum, p) => sum + parseFloat(p.amount.toString()), 0);
      totalClientDebt += parseFloat(ar.amount.toString()) - paid;
    });
  }
  
  res.json({
    success: true,
    data: {
      sales: {
        today: {
          revenue: todayRevenue,
          count: todayCount
        },
        month: {
          revenue: monthRevenue,
          count: monthCount,
          growth: revenueGrowth
        },
        lastMonthRevenue
      },
      inventory: {
        lowStockCount: lowStockItems.length,
        lowStockItems: lowStockItems.map(item => ({
          id: item.id,
          product: item.product,
          warehouse: item.warehouse,
          location: item.location,
          quantity: item.quantity
        }))
      },
      recentSales: recentSales.map(sale => ({
        id: sale.id,
        invoiceNo: sale.invoiceNo,
        total: sale.total,
        status: sale.status,
        client: sale.client,
        user: sale.user,
        createdAt: sale.createdAt
      })),
      pendingOrders,
      overdueReceivables,
      totalClientDebt
    }
  });
}));

export default router;
