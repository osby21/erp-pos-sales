import { useEffect, useState } from 'react';
import { Search, Eye, FileText, Download, Calendar } from 'lucide-react';
import { apiGet } from '../utils/api';
import { formatCurrency, formatDate, cn } from '../utils/helpers';
import toast from 'react-hot-toast';

interface Sale {
  id: number;
  invoiceNo: string;
  total: number;
  taxAmount: number;
  discountAmount: number;
  status: string;
  paymentMethod: string;
  createdAt: string;
  client: { id: number; name: string } | null;
  user: { id: number; firstName: string; lastName: string };
  items: Array<{
    id: number;
    quantity: number;
    unitPrice: number;
    total: number;
    product: { name: string; sku: string };
  }>;
}

interface SalesResponse {
  success: boolean;
  data: Sale[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

export default function Sales() {
  const [sales, setSales] = useState<Sale[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [selectedSale, setSelectedSale] = useState<Sale | null>(null);
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  useEffect(() => {
    fetchSales();
  }, [statusFilter, dateFrom, dateTo]);

  const fetchSales = async () => {
    try {
      const params: any = {};
      if (statusFilter) params.status = statusFilter;
      if (dateFrom) params.startDate = dateFrom;
      if (dateTo) params.endDate = dateTo;
      
      const response = await apiGet<SalesResponse>('/sales', params);
      setSales(response.data || []);
    } catch (error) {
      console.error('Error fetching sales:', error);
      toast.error('Error al cargar ventas');
    } finally {
      setLoading(false);
    }
  };

  const filteredSales = sales.filter(sale =>
    sale.invoiceNo.toLowerCase().includes(search.toLowerCase()) ||
    sale.client?.name?.toLowerCase().includes(search.toLowerCase())
  );

  const totalSales = filteredSales.reduce((sum, sale) => sum + Number(sale.total), 0);

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary-600"></div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Ventas</h1>
          <p className="text-gray-500">Historial de ventas y facturación</p>
        </div>
        <div className="flex items-center space-x-3">
          <button className="btn-secondary">
            <Download className="w-4 h-4 mr-2" />
            Exportar
          </button>
        </div>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="card">
          <div className="card-body">
            <p className="text-sm text-gray-500">Total Ventas</p>
            <p className="text-2xl font-bold">{formatCurrency(totalSales)}</p>
          </div>
        </div>
        <div className="card">
          <div className="card-body">
            <p className="text-sm text-gray-500">Cantidad de Ventas</p>
            <p className="text-2xl font-bold">{filteredSales.length}</p>
          </div>
        </div>
        <div className="card">
          <div className="card-body">
            <p className="text-sm text-gray-500">Promedio por Venta</p>
            <p className="text-2xl font-bold">
              {filteredSales.length > 0 ? formatCurrency(totalSales / filteredSales.length) : formatCurrency(0)}
            </p>
          </div>
        </div>
      </div>

      {/* Filters */}
      <div className="card">
        <div className="card-body">
          <div className="flex flex-col sm:flex-row gap-4">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-400" />
              <input
                type="text"
                placeholder="Buscar por número de factura o cliente..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="input pl-10"
              />
            </div>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="input w-full sm:w-40"
            >
              <option value="">Todos los estados</option>
              <option value="PAID">Pagada</option>
              <option value="PENDING">Pendiente</option>
              <option value="CANCELLED">Cancelada</option>
            </select>
            <input
              type="date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              className="input w-full sm:w-40"
            />
            <input
              type="date"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              className="input w-full sm:w-40"
            />
          </div>
        </div>
      </div>

      {/* Sales Table */}
      <div className="card">
        <div className="table-container">
          <table className="table">
            <thead>
              <tr>
                <th>Factura</th>
                <th>Fecha</th>
                <th>Cliente</th>
                <th>Vendedor</th>
                <th className="text-right">Total</th>
                <th className="text-center">Pago</th>
                <th className="text-center">Estado</th>
                <th className="text-right">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-200">
              {filteredSales.map((sale) => (
                <tr key={sale.id}>
                  <td className="font-mono text-sm">{sale.invoiceNo}</td>
                  <td>{formatDate(sale.createdAt)}</td>
                  <td>{sale.client?.name || 'Consumidor Final'}</td>
                  <td>{sale.user.firstName} {sale.user.lastName}</td>
                  <td className="text-right font-medium">{formatCurrency(Number(sale.total))}</td>
                  <td className="text-center">
                    <span className={cn(
                      'badge',
                      sale.status === 'PAID' ? 'badge-success' :
                      sale.status === 'PENDING' ? 'badge-warning' : 'badge-danger'
                    )}>
                      {sale.status === 'PAID' ? 'Pagada' : sale.status === 'PENDING' ? 'Pendiente' : 'Cancelada'}
                    </span>
                  </td>
                  <td className="text-center">
                    <span className="badge badge-primary">
                      {sale.paymentMethod}
                    </span>
                  </td>
                  <td className="text-right">
                    <button
                      onClick={() => setSelectedSale(sale)}
                      className="p-2 text-gray-400 hover:text-primary-600"
                    >
                      <Eye className="w-4 h-4" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {filteredSales.length === 0 && (
          <div className="text-center py-12">
            <FileText className="w-12 h-12 text-gray-300 mx-auto mb-4" />
            <p className="text-gray-500">No se encontraron ventas</p>
          </div>
        )}
      </div>

      {/* Sale Detail Modal */}
      {selectedSale && (
        <div className="fixed inset-0 z-50 flex items-center justify-center">
          <div className="absolute inset-0 bg-gray-900/50" onClick={() => setSelectedSale(null)} />
          <div className="relative bg-white rounded-xl shadow-xl w-full max-w-2xl mx-4 max-h-[90vh] overflow-y-auto">
            <div className="p-6 border-b border-gray-200 flex justify-between items-center">
              <div>
                <h2 className="text-xl font-semibold">Detalle de Venta</h2>
                <p className="text-sm text-gray-500">{selectedSale.invoiceNo}</p>
              </div>
              <button
                onClick={() => setSelectedSale(null)}
                className="p-2 hover:bg-gray-100 rounded-lg"
              >
                ×
              </button>
            </div>
            <div className="p-6 space-y-6">
              {/* Info */}
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <p className="text-sm text-gray-500">Fecha</p>
                  <p className="font-medium">{formatDate(selectedSale.createdAt, {
                    year: 'numeric',
                    month: 'long',
                    day: 'numeric',
                    hour: '2-digit',
                    minute: '2-digit'
                  })}</p>
                </div>
                <div>
                  <p className="text-sm text-gray-500">Cliente</p>
                  <p className="font-medium">{selectedSale.client?.name || 'Consumidor Final'}</p>
                </div>
                <div>
                  <p className="text-sm text-gray-500">Vendedor</p>
                  <p className="font-medium">{selectedSale.user.firstName} {selectedSale.user.lastName}</p>
                </div>
                <div>
                  <p className="text-sm text-gray-500">Método de Pago</p>
                  <p className="font-medium">{selectedSale.paymentMethod}</p>
                </div>
              </div>

              {/* Items */}
              <div>
                <h3 className="font-semibold mb-3">Items</h3>
                <div className="border rounded-lg overflow-hidden">
                  <table className="w-full">
                    <thead className="bg-gray-50">
                      <tr>
                        <th className="px-4 py-2 text-left text-xs font-medium text-gray-500">Producto</th>
                        <th className="px-4 py-2 text-right text-xs font-medium text-gray-500">Cantidad</th>
                        <th className="px-4 py-2 text-right text-xs font-medium text-gray-500">Precio</th>
                        <th className="px-4 py-2 text-right text-xs font-medium text-gray-500">Subtotal</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y">
                      {selectedSale.items.map((item) => (
                        <tr key={item.id}>
                          <td className="px-4 py-2">
                            <p className="text-sm">{item.product.name}</p>
                            <p className="text-xs text-gray-500">{item.product.sku}</p>
                          </td>
                          <td className="px-4 py-2 text-right text-sm">{item.quantity}</td>
                          <td className="px-4 py-2 text-right text-sm">{formatCurrency(Number(item.unitPrice))}</td>
                          <td className="px-4 py-2 text-right text-sm font-medium">{formatCurrency(Number(item.total))}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Totals */}
              <div className="border-t pt-4">
                <div className="space-y-2 max-w-xs ml-auto">
                  <div className="flex justify-between text-sm">
                    <span className="text-gray-500">Subtotal</span>
                    <span>{formatCurrency(Number(selectedSale.total) - Number(selectedSale.taxAmount))}</span>
                  </div>
                  <div className="flex justify-between text-sm">
                    <span className="text-gray-500">IVA</span>
                    <span>{formatCurrency(Number(selectedSale.taxAmount))}</span>
                  </div>
                  {Number(selectedSale.discountAmount) > 0 && (
                    <div className="flex justify-between text-sm">
                      <span className="text-gray-500">Descuento</span>
                      <span>-{formatCurrency(Number(selectedSale.discountAmount))}</span>
                    </div>
                  )}
                  <div className="flex justify-between text-lg font-bold pt-2 border-t">
                    <span>Total</span>
                    <span className="text-primary-600">{formatCurrency(Number(selectedSale.total))}</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
