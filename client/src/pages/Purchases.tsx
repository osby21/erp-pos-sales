import { useEffect, useState } from 'react';
import { Plus, Search, Eye, Package, Truck, CheckCircle, Clock } from 'lucide-react';
import { apiGet, apiPost, apiPatch } from '../utils/api';
import { formatCurrency, formatDate, cn } from '../utils/helpers';
import toast from 'react-hot-toast';

interface PurchaseOrder {
  id: number;
  purchaseNo: string;
  total: number;
  status: string;
  createdAt: string;
  expectedDate: string | null;
  supplier: { id: number; name: string };
  items: Array<{ id: number; quantity: number; unitPrice: number; product: { name: string } }>;
}

const statusLabels: Record<string, string> = {
  PENDING: 'Pendiente',
  ORDERED: 'Aprobada',
  RECEIVED: 'Recibida',
  CANCELLED: 'Cancelada',
};

export default function Purchases() {
  const [orders, setOrders] = useState<PurchaseOrder[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [showModal, setShowModal] = useState(false);
  const [selectedOrder, setSelectedOrder] = useState<PurchaseOrder | null>(null);
  const [formData, setFormData] = useState({
    supplierId: 0,
    items: [{ productId: 0, quantity: 1, unitPrice: 0 }],
    expectedDate: '',
  });

  useEffect(() => {
    fetchOrders();
  }, [statusFilter]);

  const fetchOrders = async () => {
    try {
      const params: any = {};
      if (statusFilter) params.status = statusFilter;
      const response = await apiGet<{ data: PurchaseOrder[] }>('/purchases', params);
      setOrders(response.data);
    } catch (error) {
      console.error('Error fetching orders:', error);
      toast.error('Error al cargar ordenes');
    } finally {
      setLoading(false);
    }
  };

  const handleStatusChange = async (id: number, status: string) => {
    try {
      await apiPatch(`/purchases/${id}/status`, { status });
      toast.success('Estado actualizado');
      fetchOrders();
    } catch (error: any) {
      toast.error(error.response?.data?.message || 'Error al actualizar estado');
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary-600"></div>
      </div>
    );
  }

  const filteredOrders = orders.filter(order =>
    order.purchaseNo.toLowerCase().includes(search.toLowerCase()) ||
    order.supplier.name.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Compras</h1>
          <p className="text-gray-500">Gestion de ordenes de compra</p>
        </div>
        <button onClick={() => setShowModal(true)} className="btn-primary">
          <Plus className="w-4 h-4 mr-2" />
          Nueva Orden
        </button>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <div className="card">
          <div className="card-body flex items-center space-x-3">
            <Clock className="w-8 h-8 text-warning-500" />
            <div>
              <p className="text-sm text-gray-500">Pendientes</p>
              <p className="text-2xl font-bold">{orders.filter(o => o.status === 'PENDING').length}</p>
            </div>
          </div>
        </div>
        <div className="card">
          <div className="card-body flex items-center space-x-3">
            <Truck className="w-8 h-8 text-primary-500" />
            <div>
              <p className="text-sm text-gray-500">Aprobadas</p>
              <p className="text-2xl font-bold">{orders.filter(o => o.status === 'ORDERED').length}</p>
            </div>
          </div>
        </div>
        <div className="card">
          <div className="card-body flex items-center space-x-3">
            <CheckCircle className="w-8 h-8 text-success-500" />
            <div>
              <p className="text-sm text-gray-500">Recibidas</p>
              <p className="text-2xl font-bold">{orders.filter(o => o.status === 'RECEIVED').length}</p>
            </div>
          </div>
        </div>
        <div className="card">
          <div className="card-body">
            <p className="text-sm text-gray-500">Total Compras</p>
            <p className="text-2xl font-bold">{formatCurrency(orders.reduce((s, o) => s + Number(o.total), 0))}</p>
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
                placeholder="Buscar ordenes..."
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
              <option value="">Todos</option>
              <option value="PENDING">Pendiente</option>
              <option value="ORDERED">Aprobada</option>
              <option value="RECEIVED">Recibida</option>
              <option value="CANCELLED">Cancelada</option>
            </select>
          </div>
        </div>
      </div>

      {/* Orders Table */}
      <div className="card">
        <div className="table-container">
          <table className="table">
            <thead>
              <tr>
                <th>Orden</th>
                <th>Proveedor</th>
                <th>Fecha</th>
                <th className="text-right">Total</th>
                <th className="text-center">Estado</th>
                <th className="text-right">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-200">
              {filteredOrders.map((order) => (
                <tr key={order.id}>
                  <td className="font-mono">{order.purchaseNo}</td>
                  <td>{order.supplier.name}</td>
                  <td>{formatDate(order.createdAt)}</td>
                  <td className="text-right font-medium">{formatCurrency(Number(order.total))}</td>
                  <td className="text-center">
                    <span className={cn(
                      'badge',
                      order.status === 'PENDING' ? 'badge-warning' :
                      order.status === 'ORDERED' ? 'badge-primary' :
                      order.status === 'RECEIVED' ? 'badge-success' : 'badge-danger'
                    )}>
                      {statusLabels[order.status] || order.status}
                    </span>
                  </td>
                  <td className="text-right">
                    <div className="flex items-center justify-end space-x-2">
                      <button onClick={() => setSelectedOrder(order)} className="p-1 text-gray-400 hover:text-primary-600">
                        <Eye className="w-4 h-4" />
                      </button>
                      {order.status === 'PENDING' && (
                        <button
                          onClick={() => handleStatusChange(order.id, 'ORDERED')}
                          className="p-1 text-gray-400 hover:text-success-600"
                          title="Aprobar"
                        >
                          <CheckCircle className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Detail Modal */}
      {selectedOrder && (
        <div className="fixed inset-0 z-50 flex items-center justify-center">
          <div className="absolute inset-0 bg-gray-900/50" onClick={() => setSelectedOrder(null)} />
          <div className="relative bg-white rounded-xl shadow-xl w-full max-w-2xl mx-4">
            <div className="p-6 border-b border-gray-200 flex justify-between">
              <div>
                <h2 className="text-xl font-semibold">{selectedOrder.purchaseNo}</h2>
                <p className="text-sm text-gray-500">{selectedOrder.supplier.name}</p>
              </div>
              <button onClick={() => setSelectedOrder(null)} className="text-2xl">&times;</button>
            </div>
            <div className="p-6 space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <p className="text-sm text-gray-500">Fecha</p>
                  <p className="font-medium">{formatDate(selectedOrder.createdAt)}</p>
                </div>
                <div>
                  <p className="text-sm text-gray-500">Estado</p>
                  <span className={cn('badge', selectedOrder.status === 'RECEIVED' ? 'badge-success' : 'badge-warning')}>
                    {statusLabels[selectedOrder.status] || selectedOrder.status}
                  </span>
                </div>
              </div>
              <div>
                <h3 className="font-semibold mb-2">Items</h3>
                <div className="border rounded-lg overflow-hidden">
                  <table className="w-full">
                    <thead className="bg-gray-50">
                      <tr>
                        <th className="px-4 py-2 text-left text-xs">Producto</th>
                        <th className="px-4 py-2 text-right text-xs">Cantidad</th>
                        <th className="px-4 py-2 text-right text-xs">Precio</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y">
                      {selectedOrder.items.map((item) => (
                        <tr key={item.id}>
                          <td className="px-4 py-2 text-sm">{item.product.name}</td>
                          <td className="px-4 py-2 text-sm text-right">{item.quantity}</td>
                          <td className="px-4 py-2 text-sm text-right">{formatCurrency(Number(item.unitPrice))}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
              <div className="text-right">
                <p className="text-sm text-gray-500">Total</p>
                <p className="text-2xl font-bold">{formatCurrency(Number(selectedOrder.total))}</p>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
