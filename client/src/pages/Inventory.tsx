import { useEffect, useState } from 'react';
import { 
  Boxes, 
  ArrowRightLeft, 
  AlertTriangle, 
  History,
  Search,
  Plus,
  ArrowDown,
  ArrowUp
} from 'lucide-react';
import { apiGet, apiPost } from '../utils/api';
import { formatCurrency, formatNumber, cn } from '../utils/helpers';
import toast from 'react-hot-toast';

interface InventoryItem {
  id: number;
  quantity: number;
  product: {
    id: number;
    name: string;
    code: string;
    cost: number;
    price: number;
  };
  location: {
    id: number;
    name: string;
  };
}

interface Location {
  id: number;
  name: string;
}

interface Movement {
  id: number;
  type: 'ENTRADA' | 'SALIDA' | 'AJUSTE' | 'TRANSFERENCIA';
  quantity: number;
  reason: string | null;
  createdAt: string;
  product: { name: string };
  location: { name: string };
  user: { name: string };
}

export default function Inventory() {
  const [inventory, setInventory] = useState<InventoryItem[]>([]);
  const [locations, setLocations] = useState<Location[]>([]);
  const [movements, setMovements] = useState<Movement[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [selectedLocation, setSelectedLocation] = useState<number | null>(null);
  const [showMovementModal, setShowMovementModal] = useState(false);
  const [movementData, setMovementData] = useState({
    productId: 0,
    locationId: 0,
    quantity: 0,
    type: 'ENTRADA' as 'ENTRADA' | 'SALIDA' | 'AJUSTE',
    reason: '',
  });

  useEffect(() => {
    fetchData();
  }, []);

  const fetchData = async () => {
    try {
      const [inventoryData, locationsData, movementsData] = await Promise.all([
        apiGet<InventoryItem[]>('/inventory/inventory'),
        apiGet<Location[]>('/inventory/locations'),
        apiGet<Movement[]>('/inventory/movements'),
      ]);
      setInventory(inventoryData);
      setLocations(locationsData);
      setMovements(movementsData.slice(0, 20));
    } catch (error) {
      console.error('Error fetching data:', error);
      toast.error('Error al cargar datos');
    } finally {
      setLoading(false);
    }
  };

  const filteredInventory = inventory.filter(item =>
    item.product.name.toLowerCase().includes(search.toLowerCase()) ||
    item.product.code.toLowerCase().includes(search.toLowerCase())
  );

  const handleMovement = async (e: React.FormEvent) => {
    e.preventDefault();
    
    try {
      await apiPost('/inventory/movement', movementData);
      toast.success('Movimiento registrado');
      setShowMovementModal(false);
      setMovementData({
        productId: 0,
        locationId: 0,
        quantity: 0,
        type: 'ENTRADA',
        reason: '',
      });
      fetchData();
    } catch (error: any) {
      toast.error(error.response?.data?.message || 'Error al registrar movimiento');
    }
  };

  // Calcular valor total del inventario
  const totalValue = inventory.reduce((sum, item) => sum + (item.quantity * item.product.cost), 0);
  const lowStockItems = inventory.filter(item => item.quantity <= 10);
  const outOfStockItems = inventory.filter(item => item.quantity === 0);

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
          <h1 className="text-2xl font-bold text-gray-900">Inventario</h1>
          <p className="text-gray-500">Control de stock y movimientos</p>
        </div>
        <div className="flex items-center space-x-3">
          <button
            onClick={() => setShowMovementModal(true)}
            className="btn-primary"
          >
            <ArrowRightLeft className="w-4 h-4 mr-2" />
            Nuevo Movimiento
          </button>
        </div>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <div className="card">
          <div className="card-body">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-gray-500">Total Items</p>
                <p className="text-2xl font-bold">{inventory.length}</p>
              </div>
              <Boxes className="w-8 h-8 text-primary-500" />
            </div>
          </div>
        </div>
        <div className="card">
          <div className="card-body">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-gray-500">Valor Inventario</p>
                <p className="text-2xl font-bold">{formatCurrency(totalValue)}</p>
              </div>
              <ArrowUp className="w-8 h-8 text-success-500" />
            </div>
          </div>
        </div>
        <div className="card">
          <div className="card-body">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-gray-500">Stock Bajo</p>
                <p className="text-2xl font-bold text-warning-600">{lowStockItems.length}</p>
              </div>
              <AlertTriangle className="w-8 h-8 text-warning-500" />
            </div>
          </div>
        </div>
        <div className="card">
          <div className="card-body">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-gray-500">Sin Stock</p>
                <p className="text-2xl font-bold text-danger-600">{outOfStockItems.length}</p>
              </div>
              <ArrowDown className="w-8 h-8 text-danger-500" />
            </div>
          </div>
        </div>
      </div>

      {/* Inventory Table */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 card">
          <div className="card-header">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
              <h3 className="text-lg font-semibold">Existencias</h3>
              <div className="flex items-center space-x-3">
                <div className="relative">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                  <input
                    type="text"
                    placeholder="Buscar..."
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    className="input pl-9 w-64"
                  />
                </div>
                <select
                  value={selectedLocation || ''}
                  onChange={(e) => setSelectedLocation(e.target.value ? parseInt(e.target.value) : null)}
                  className="input w-40"
                >
                  <option value="">Todas las ubicaciones</option>
                  {locations.map(loc => (
                    <option key={loc.id} value={loc.id}>{loc.name}</option>
                  ))}
                </select>
              </div>
            </div>
          </div>
          <div className="table-container">
            <table className="table">
              <thead>
                <tr>
                  <th>Producto</th>
                  <th>Ubicación</th>
                  <th className="text-right">Stock</th>
                  <th className="text-right">Valor</th>
                  <th className="text-center">Estado</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-200">
                {filteredInventory.map((item) => (
                  <tr key={item.id}>
                    <td>
                      <div>
                        <p className="font-medium">{item.product.name}</p>
                        <p className="text-xs text-gray-500">{item.product.code}</p>
                      </div>
                    </td>
                    <td>{item.location.name}</td>
                    <td className="text-right font-medium">{item.quantity}</td>
                    <td className="text-right">{formatCurrency(item.quantity * item.product.cost)}</td>
                    <td className="text-center">
                      <span className={cn(
                        'badge',
                        item.quantity === 0 ? 'badge-danger' :
                        item.quantity <= 10 ? 'badge-warning' : 'badge-success'
                      )}>
                        {item.quantity === 0 ? 'Sin Stock' :
                         item.quantity <= 10 ? 'Stock Bajo' : 'Normal'}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Recent Movements */}
        <div className="card">
          <div className="card-header">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-semibold">Movimientos Recientes</h3>
              <History className="w-5 h-5 text-gray-400" />
            </div>
          </div>
          <div className="card-body max-h-[500px] overflow-y-auto scrollbar-thin">
            <div className="space-y-4">
              {movements.map((movement) => (
                <div key={movement.id} className="flex items-start space-x-3 p-3 bg-gray-50 rounded-lg">
                  <div className={cn(
                    'w-8 h-8 rounded-full flex items-center justify-center flex-shrink-0',
                    movement.type === 'ENTRADA' ? 'bg-success-100 text-success-600' :
                    movement.type === 'SALIDA' ? 'bg-danger-100 text-danger-600' :
                    'bg-primary-100 text-primary-600'
                  )}>
                    {movement.type === 'ENTRADA' ? <ArrowDown className="w-4 h-4" /> :
                     movement.type === 'SALIDA' ? <ArrowUp className="w-4 h-4" /> :
                     <ArrowRightLeft className="w-4 h-4" />}
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium">{movement.product.name}</p>
                    <p className="text-xs text-gray-500">
                      {movement.type} - {movement.quantity} units
                    </p>
                    <p className="text-xs text-gray-400 mt-1">
                      {new Date(movement.createdAt).toLocaleString()}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Movement Modal */}
      {showMovementModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center">
          <div className="absolute inset-0 bg-gray-900/50" onClick={() => setShowMovementModal(false)} />
          <div className="relative bg-white rounded-xl shadow-xl w-full max-w-md mx-4">
            <div className="p-6 border-b border-gray-200">
              <h2 className="text-xl font-semibold">Nuevo Movimiento</h2>
            </div>
            <form onSubmit={handleMovement} className="p-6 space-y-4">
              <div>
                <label className="label">Tipo de Movimiento</label>
                <select
                  value={movementData.type}
                  onChange={(e) => setMovementData({ ...movementData, type: e.target.value as any })}
                  className="input"
                >
                  <option value="ENTRADA">Entrada</option>
                  <option value="SALIDA">Salida</option>
                  <option value="AJUSTE">Ajuste</option>
                </select>
              </div>

              <div>
                <label className="label">Ubicación</label>
                <select
                  value={movementData.locationId}
                  onChange={(e) => setMovementData({ ...movementData, locationId: parseInt(e.target.value) })}
                  className="input"
                  required
                >
                  <option value={0}>Seleccionar</option>
                  {locations.map(loc => (
                    <option key={loc.id} value={loc.id}>{loc.name}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="label">Cantidad</label>
                <input
                  type="number"
                  min="1"
                  value={movementData.quantity}
                  onChange={(e) => setMovementData({ ...movementData, quantity: parseInt(e.target.value) })}
                  className="input"
                  required
                />
              </div>

              <div>
                <label className="label">Motivo</label>
                <input
                  type="text"
                  value={movementData.reason}
                  onChange={(e) => setMovementData({ ...movementData, reason: e.target.value })}
                  className="input"
                  placeholder="Ej: Compra, Venta, Ajuste..."
                />
              </div>

              <div className="flex justify-end space-x-3 pt-4">
                <button
                  type="button"
                  onClick={() => setShowMovementModal(false)}
                  className="btn-secondary"
                >
                  Cancelar
                </button>
                <button type="submit" className="btn-primary">
                  Registrar
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
