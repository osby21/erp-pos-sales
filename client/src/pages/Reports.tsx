import { useEffect, useState } from 'react';
import { BarChart3, TrendingUp, DollarSign, Package, FileText, Download } from 'lucide-react';
import { apiGet } from '../utils/api';
import { formatCurrency, formatNumber } from '../utils/helpers';
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, PieChart, Pie, Cell } from 'recharts';

interface ReportData {
  summary: {
    totalSales: number;
    totalAmount: number;
    totalItems: number;
    totalQuantity: number;
  };
  salesByDay: Record<string, number>;
  byCategory: Record<string, number>;
  topProducts: Array<{ product: { name: string }; quantity: number; amount: number }>;
}

const COLORS = ['#3b82f6', '#22c55e', '#f59e0b', '#ef4444', '#8b5cf6', '#ec4899'];

export default function Reports() {
  const [salesReport, setSalesReport] = useState<ReportData | null>(null);
  const [inventoryReport, setInventoryReport] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [dateRange, setDateRange] = useState({ start: '', end: '' });

  useEffect(() => { fetchReports(); }, [dateRange]);

  const fetchReports = async () => {
    try {
      const params: any = {};
      if (dateRange.start) params.startDate = dateRange.start;
      if (dateRange.end) params.endDate = dateRange.end;
      
      const [sales, inventory] = await Promise.all([
        apiGet<ReportData>('/reports/sales', params),
        apiGet<any>('/reports/inventory', params),
      ]);
      setSalesReport(sales);
      setInventoryReport(inventory);
    } catch (error) { console.error('Error fetching reports:', error); }
    finally { setLoading(false); }
  };

  const salesChartData = salesReport ? Object.entries(salesReport.salesByDay).map(([date, amount]) => ({
    name: new Date(date).toLocaleDateString('es-AR', { day: '2-digit', month: '2-digit' }),
    amount
  })).slice(-7) : [];

  const categoryData = inventoryReport ? Object.entries(inventoryReport.byCategory).map(([name, value]) => ({
    name, value
  })) : [];

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary-600"></div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Reportes</h1>
          <p className="text-gray-500">Análisis y estadísticas del negocio</p>
        </div>
        <div className="flex items-center space-x-3">
          <input type="date" value={dateRange.start} onChange={(e) => setDateRange({ ...dateRange, start: e.target.value })} className="input" />
          <input type="date" value={dateRange.end} onChange={(e) => setDateRange({ ...dateRange, end: e.target.value })} className="input" />
          <button className="btn-secondary"><Download className="w-4 h-4 mr-2" />Exportar</button>
        </div>
      </div>

      {/* Sales Summary */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <div className="card">
          <div className="card-body">
            <div className="flex items-center justify-between">
              <div><p className="text-sm text-gray-500">Total Ventas</p><p className="text-2xl font-bold">{formatCurrency(salesReport?.summary.totalAmount || 0)}</p></div>
              <DollarSign className="w-8 h-8 text-success-500" />
            </div>
          </div>
        </div>
        <div className="card">
          <div className="card-body">
            <div className="flex items-center justify-between">
              <div><p className="text-sm text-gray-500">Transacciones</p><p className="text-2xl font-bold">{formatNumber(salesReport?.summary.totalSales || 0)}</p></div>
              <FileText className="w-8 h-8 text-primary-500" />
            </div>
          </div>
        </div>
        <div className="card">
          <div className="card-body">
            <div className="flex items-center justify-between">
              <div><p className="text-sm text-gray-500">Valor Inventario</p><p className="text-2xl font-bold">{formatCurrency(inventoryReport?.summary.totalCostValue || 0)}</p></div>
              <Package className="w-8 h-8 text-warning-500" />
            </div>
          </div>
        </div>
        <div className="card">
          <div className="card-body">
            <div className="flex items-center justify-between">
              <div><p className="text-sm text-gray-500">Items en Stock</p><p className="text-2xl font-bold">{formatNumber(inventoryReport?.summary.totalQuantity || 0)}</p></div>
              <TrendingUp className="w-8 h-8 text-primary-500" />
            </div>
          </div>
        </div>
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="card">
          <div className="card-header"><h3 className="text-lg font-semibold">Ventas por Día</h3></div>
          <div className="card-body">
            <ResponsiveContainer width="100%" height={300}>
              <LineChart data={salesChartData}>
                <CartesianGrid strokeDasharray="3 3" />
                <XAxis dataKey="name" />
                <YAxis />
                <Tooltip formatter={(value: number) => formatCurrency(value)} />
                <Line type="monotone" dataKey="amount" stroke="#3b82f6" strokeWidth={2} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="card">
          <div className="card-header"><h3 className="text-lg font-semibold">Inventario por Categoría</h3></div>
          <div className="card-body">
            <ResponsiveContainer width="100%" height={300}>
              <PieChart>
                <Pie data={categoryData} dataKey="value" nameKey="name" cx="50%" cy="50%" outerRadius={100} label={({ name, percent }) => `${name} ${(percent * 100).toFixed(0)}%`}>
                  {categoryData.map((_, index) => <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />)}
                </Pie>
                <Tooltip formatter={(value: number) => formatCurrency(value)} />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Top Products */}
      <div className="card">
        <div className="card-header"><h3 className="text-lg font-semibold">Productos Más Vendidos</h3></div>
        <div className="table-container">
          <table className="table">
            <thead>
              <tr><th>Producto</th><th className="text-right">Cantidad</th><th className="text-right">Monto</th></tr>
            </thead>
            <tbody className="divide-y">
              {salesReport?.topProducts.slice(0, 10).map((item, i) => (
                <tr key={i}>
                  <td>{item.product.name}</td>
                  <td className="text-right">{formatNumber(item.quantity)}</td>
                  <td className="text-right font-medium">{formatCurrency(item.amount)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
