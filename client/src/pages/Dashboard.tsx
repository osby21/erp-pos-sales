import { useEffect, useState } from 'react';
import { 
  TrendingUp, 
  TrendingDown, 
  DollarSign, 
  ShoppingCart, 
  Package, 
  Users,
  AlertTriangle
} from 'lucide-react';
import { apiGet } from '../utils/api';
import { formatCurrency, formatNumber } from '../utils/helpers';
import { 
  LineChart, 
  Line, 
  XAxis, 
  YAxis, 
  CartesianGrid, 
  Tooltip, 
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell
} from 'recharts';

interface DashboardData {
  sales: {
    today: { revenue: number; count: number };
    month: { revenue: number; count: number; growth: number };
    lastMonthRevenue: number;
  };
  inventory: {
    lowStockCount: number;
    lowStockItems: Array<{ id: number; product: { name: string }; quantity: number }>;
  };
  recentSales: Array<{ id: number; client: { name: string }; total: number; createdAt: string }>;
  pendingOrders: number;
  totalClientDebt: number;
}

interface SalesByDay {
  [key: string]: number;
}

interface ChartData {
  name: string;
  value: number;
}

const COLORS = ['#3b82f6', '#22c55e', '#f59e0b', '#ef4444', '#8b5cf6'];

export default function Dashboard() {
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetchDashboard();
  }, []);

  const fetchDashboard = async () => {
    try {
      const result = await apiGet<DashboardData>('/reports/dashboard');
      console.log("DATAAA :::::::re ", result.data)
      setData(result.data);
    } catch (error) {
      console.error('Error fetching dashboard:', error);
    } finally {
      setLoading(false);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary-600"></div>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="text-center py-12">
        <p className="text-gray-500">Error al cargar los datos del dashboard</p>
      </div>
    );
  }

  const stats = [
    {
      name: 'Ventas de Hoy',
      value: formatCurrency(data.sales.today.revenue),
      icon: DollarSign,
      color: 'bg-primary-500',
    },
    {
      name: 'Ventas del Mes',
      value: formatCurrency(data.sales.month.revenue),
      icon: ShoppingCart,
      color: 'bg-success-500',
      trend: data.sales.month.growth,
    },
    {
      name: 'Pedidos Pendientes',
      value: data.pendingOrders.toString(),
      icon: Package,
      color: 'bg-warning-500',
    },
    {
      name: 'Cartera Vencida',
      value: formatCurrency(data.totalClientDebt),
      icon: Users,
      color: 'bg-danger-500',
    },
  ];

  // Preparar datos para gráfico de ventas
  const salesData = Object.entries(data.sales.today.revenue > 0 ? {
    'Hoy': data.sales.today.revenue,
    'Mes Actual': data.sales.month.revenue,
    'Mes Anterior': data.sales.lastMonthRevenue
  } : { 'Sin datos': 0 }).map(([name, value]) => ({ name, value }));

  return (
    <div className="space-y-6">
      {/* Header */}
      <div>
        <h1 className="text-2xl font-bold text-gray-900">Dashboard</h1>
        <p className="text-gray-500">Resumen general del sistema</p>
      </div>

      {/* Stats Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
        {stats.map((stat) => (
          <div key={stat.name} className="card">
            <div className="card-body">
              <div className="flex items-center justify-between">
                <div className={`p-2 rounded-lg ${stat.color}`}>
                  <stat.icon className="w-5 h-5 text-white" />
                </div>
                {stat.trend !== undefined && (
                  <span className={`flex items-center text-sm ${
                    stat.trend >= 0 ? 'text-success-600' : 'text-danger-600'
                  }`}>
                    {stat.trend >= 0 ? (
                      <TrendingUp className="w-4 h-4 mr-1" />
                    ) : (
                      <TrendingDown className="w-4 h-4 mr-1" />
                    )}
                    {Math.abs(stat.trend).toFixed(1)}%
                  </span>
                )}
              </div>
              <div className="mt-4">
                <p className="text-sm text-gray-500">{stat.name}</p>
                <p className="text-2xl font-bold text-gray-900">{stat.value}</p>
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* Charts and Info */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Sales Chart */}
        <div className="card">
          <div className="card-header">
            <h3 className="text-lg font-semibold text-gray-900">Resumen de Ventas</h3>
          </div>
          <div className="card-body">
            <ResponsiveContainer width="100%" height={300}>
              <PieChart>
                <Pie
                  data={salesData}
                  cx="50%"
                  cy="50%"
                  innerRadius={60}
                  outerRadius={100}
                  fill="#8884d8"
                  paddingAngle={5}
                  dataKey="value"
                  label={({ name, percent }) => `${name}: ${(percent * 100).toFixed(0)}%`}
                >
                  {salesData.map((_, index) => (
                    <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip formatter={(value: number) => formatCurrency(value)} />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Low Stock Alert */}
        <div className="card">
          <div className="card-header">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-semibold text-gray-900">Stock Bajo</h3>
              <span className="badge-warning">{data.inventory.lowStockCount} productos</span>
            </div>
          </div>
          <div className="card-body max-h-80 overflow-y-auto scrollbar-thin">
            {data.inventory.lowStockItems.length === 0 ? (
              <p className="text-gray-500 text-center py-8">No hay productos con stock bajo</p>
            ) : (
              <div className="space-y-3">
                {data.inventory.lowStockItems.slice(0, 10).map((item) => (
                  <div key={item.id} className="flex items-center justify-between p-3 bg-gray-50 rounded-lg">
                    <div className="flex items-center space-x-3">
                      <AlertTriangle className="w-5 h-5 text-warning-500" />
                      <span className="text-sm font-medium text-gray-900">{item.product.name}</span>
                    </div>
                    <span className="text-sm font-bold text-danger-600">{item.quantity} unidades</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Recent Sales */}
      <div className="card">
        <div className="card-header">
          <h3 className="text-lg font-semibold text-gray-900">Ventas Recientes</h3>
        </div>
        <div className="table-container">
          <table className="table">
            <thead>
              <tr>
                <th>ID</th>
                <th>Cliente</th>
                <th>Fecha</th>
                <th className="text-right">Total</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-200">
              {data.recentSales.map((sale) => (
                <tr key={sale.id}>
                  <td className="font-medium">#{sale.id}</td>
                  <td>{sale.client?.name || 'Cliente General'}</td>
                  <td>{new Date(sale.createdAt).toLocaleDateString()}</td>
                  <td className="text-right font-medium">{formatCurrency(sale.total)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
