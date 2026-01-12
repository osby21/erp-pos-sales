import { useEffect, useState } from 'react';
import { Plus, Search, Eye, Play, ClipboardList, CheckCircle, XCircle } from 'lucide-react';
import { apiGet, apiPost } from '../utils/api';
import { formatDate, cn } from '../utils/helpers';
import toast from 'react-hot-toast';

interface Count {
  id: number;
  name: string;
  type: 'TOTAL' | 'PARCIAL' | 'CICLICO';
  status: 'EN_PROCESO' | 'CONTANDO' | 'COMPLETADO' | 'APLICADO' | 'CANCELADO';
  createdAt: string;
  location: { id: number; name: string };
  user: { name: string };
  _count: { items: number };
}

export default function Counts() {
  const [counts, setCounts] = useState<Count[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [selectedCount, setSelectedCount] = useState<Count | null>(null);

  useEffect(() => { fetchCounts(); }, []);

  const fetchCounts = async () => {
    try {
      const data = await apiGet<Count[]>('/counts');
      setCounts(data);
    } catch (error) { toast.error('Error al cargar conteos'); }
    finally { setLoading(false); }
  };

  const handleStartCount = async (id: number) => {
    try {
      await apiPost(`/counts/${id}/start`, { includeZeroStock: false });
      toast.success('Conteo iniciado');
      fetchCounts();
    } catch (error: any) {
      toast.error(error.response?.data?.message || 'Error al iniciar conteo');
    }
  };

  const handleApplyCount = async (id: number) => {
    if (!confirm('¿Aplicar ajustes al inventario?')) return;
    try {
      await apiPost(`/counts/${id}/apply`, {});
      toast.success('Ajustes aplicados');
      fetchCounts();
    } catch (error: any) {
      toast.error(error.response?.data?.message || 'Error al aplicar');
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary-600"></div>
      </div>
    );
  }

  const filteredCounts = counts.filter(c => c.name.toLowerCase().includes(search.toLowerCase()));

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Conteo de Inventario</h1>
          <p className="text-gray-500">Control de inventario 100%</p>
        </div>
        <button onClick={() => {}} className="btn-primary">
          <Plus className="w-4 h-4 mr-2" />Nuevo Conteo
        </button>
      </div>

      <div className="card">
        <div className="card-body">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-400" />
            <input type="text" placeholder="Buscar conteos..." value={search} onChange={(e) => setSearch(e.target.value)} className="input pl-10" />
          </div>
        </div>
      </div>

      <div className="card">
        <div className="table-container">
          <table className="table">
            <thead>
              <tr>
                <th>Conteo</th>
                <th>Tipo</th>
                <th>Ubicación</th>
                <th>Fecha</th>
                <th>Items</th>
                <th className="text-center">Estado</th>
                <th className="text-right">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-200">
              {filteredCounts.map((count) => (
                <tr key={count.id}>
                  <td>
                    <div className="flex items-center space-x-3">
                      <div className="w-10 h-10 bg-primary-100 rounded-lg flex items-center justify-center">
                        <ClipboardList className="w-5 h-5 text-primary-600" />
                      </div>
                      <div>
                        <p className="font-medium">{count.name}</p>
                        <p className="text-xs text-gray-500">Por: {count.user.name}</p>
                      </div>
                    </div>
                  </td>
                  <td><span className="badge-gray">{count.type}</span></td>
                  <td>{count.location.name}</td>
                  <td>{formatDate(count.createdAt)}</td>
                  <td>{count._count.items}</td>
                  <td className="text-center">
                    <span className={cn(
                      'badge',
                      count.status === 'COMPLETADO' || count.status === 'APLICADO' ? 'badge-success' :
                      count.status === 'CONTANDO' ? 'badge-primary' :
                      count.status === 'CANCELADO' ? 'badge-danger' : 'badge-warning'
                    )}>
                      {count.status}
                    </span>
                  </td>
                  <td className="text-right">
                    <div className="flex items-center justify-end space-x-2">
                      <button onClick={() => setSelectedCount(count)} className="p-1 text-gray-400 hover:text-primary-600">
                        <Eye className="w-4 h-4" />
                      </button>
                      {count.status === 'EN_PROCESO' && (
                        <button onClick={() => handleStartCount(count.id)} className="p-1 text-gray-400 hover:text-success-600" title="Iniciar">
                          <Play className="w-4 h-4" />
                        </button>
                      )}
                      {count.status === 'COMPLETADO' && (
                        <button onClick={() => handleApplyCount(count.id)} className="p-1 text-gray-400 hover:text-success-600" title="Aplicar">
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

      {selectedCount && (
        <div className="fixed inset-0 z-50 flex items-center justify-center">
          <div className="absolute inset-0 bg-gray-900/50" onClick={() => setSelectedCount(null)} />
          <div className="relative bg-white rounded-xl shadow-xl w-full max-w-lg mx-4">
            <div className="p-6 border-b border-gray-200 flex justify-between">
              <div>
                <h2 className="text-xl font-semibold">{selectedCount.name}</h2>
                <p className="text-sm text-gray-500">{selectedCount.type} - {selectedCount.location.name}</p>
              </div>
              <button onClick={() => setSelectedCount(null)} className="text-2xl">&times;</button>
            </div>
            <div className="p-6 space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div><p className="text-sm text-gray-500">Estado</p><p className="font-medium">{selectedCount.status}</p></div>
                <div><p className="text-sm text-gray-500">Fecha</p><p className="font-medium">{formatDate(selectedCount.createdAt)}</p></div>
                <div><p className="text-sm text-gray-500">Items</p><p className="font-medium">{selectedCount._count.items}</p></div>
                <div><p className="text-sm text-gray-500">Responsable</p><p className="font-medium">{selectedCount.user.name}</p></div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
