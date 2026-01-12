import { useEffect, useState } from 'react';
import { Plus, Search, Edit2, Trash2, Building2 } from 'lucide-react';
import { apiGet, apiPost, apiPut, apiDelete } from '../utils/api';
import toast from 'react-hot-toast';

interface Supplier {
  id: number;
  name: string;
  email: string | null;
  phone: string | null;
  documentNumber: string | null;
  paymentTerm: number;
  isActive: boolean;
}

export default function Suppliers() {
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [showModal, setShowModal] = useState(false);
  const [editingSupplier, setEditingSupplier] = useState<Supplier | null>(null);
  const [formData, setFormData] = useState({
    name: '',
    email: '',
    phone: '',
    documentNumber: '',
    paymentTerm: 30,
  });

  useEffect(() => { fetchSuppliers(); }, []);

  const fetchSuppliers = async () => {
    try {
      const data = await apiGet<Supplier[]>('/config/suppliers');
      setSuppliers(data);
    } catch (error) { toast.error('Error al cargar proveedores'); }
    finally { setLoading(false); }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      if (editingSupplier) {
        await apiPut(`/config/suppliers/${editingSupplier.id}`, formData);
        toast.success('Proveedor actualizado');
      } else {
        await apiPost('/config/suppliers', formData);
        toast.success('Proveedor creado');
      }
      setShowModal(false);
      fetchSuppliers();
    } catch (error: any) {
      toast.error(error.response?.data?.message || 'Error al guardar');
    }
  };

  const handleEdit = (supplier: Supplier) => {
    setEditingSupplier(supplier);
    setFormData({ name: supplier.name, email: supplier.email || '', phone: supplier.phone || '', documentNumber: supplier.documentNumber || '', paymentTerm: supplier.paymentTerm });
    setShowModal(true);
  };

  const handleDelete = async (id: number) => {
    if (!confirm('¿Eliminar proveedor?')) return;
    try {
      await apiDelete(`/config/suppliers/${id}`);
      toast.success('Proveedor eliminado');
      fetchSuppliers();
    } catch (error: any) {
      toast.error(error.response?.data?.message || 'Error al eliminar');
    }
  };

  const filteredSuppliers = suppliers.filter(s => s.name.toLowerCase().includes(search.toLowerCase()));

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
          <h1 className="text-2xl font-bold text-gray-900">Proveedores</h1>
          <p className="text-gray-500">Gestión de proveedores</p>
        </div>
        <button onClick={() => { setEditingSupplier(null); setFormData({ name: '', email: '', phone: '', documentNumber: '', paymentTerm: 30 }); setShowModal(true); }} className="btn-primary">
          <Plus className="w-4 h-4 mr-2" />Nuevo Proveedor
        </button>
      </div>

      <div className="card">
        <div className="card-body">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-400" />
            <input type="text" placeholder="Buscar proveedores..." value={search} onChange={(e) => setSearch(e.target.value)} className="input pl-10" />
          </div>
        </div>
      </div>

      <div className="card">
        <div className="table-container">
          <table className="table">
            <thead>
              <tr>
                <th>Proveedor</th>
                <th>Documento</th>
                <th>Contacto</th>
                <th className="text-right">Días Crédito</th>
                <th className="text-center">Estado</th>
                <th className="text-right">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-200">
              {filteredSuppliers.map((supplier) => (
                <tr key={supplier.id}>
                  <td>
                    <div className="flex items-center space-x-3">
                      <div className="w-10 h-10 bg-gray-100 rounded-full flex items-center justify-center">
                        <Building2 className="w-5 h-5 text-gray-600" />
                      </div>
                      <div>
                        <p className="font-medium">{supplier.name}</p>
                        {supplier.email && <p className="text-xs text-gray-500">{supplier.email}</p>}
                      </div>
                    </div>
                  </td>
                  <td>{supplier.documentNumber || '-'}</td>
                  <td>{supplier.phone || '-'}</td>
                  <td className="text-right">{supplier.paymentTerm} días</td>
                  <td className="text-center">
                    <span className={`badge ${supplier.isActive ? 'badge-success' : 'badge-gray'}`}>
                      {supplier.isActive ? 'Activo' : 'Inactivo'}
                    </span>
                  </td>
                  <td className="text-right">
                    <button onClick={() => handleEdit(supplier)} className="p-1 text-gray-400 hover:text-primary-600"><Edit2 className="w-4 h-4" /></button>
                    <button onClick={() => handleDelete(supplier.id)} className="p-1 text-gray-400 hover:text-danger-600"><Trash2 className="w-4 h-4" /></button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center">
          <div className="absolute inset-0 bg-gray-900/50" onClick={() => setShowModal(false)} />
          <div className="relative bg-white rounded-xl shadow-xl w-full max-w-md mx-4">
            <div className="p-6 border-b border-gray-200">
              <h2 className="text-xl font-semibold">{editingSupplier ? 'Editar Proveedor' : 'Nuevo Proveedor'}</h2>
            </div>
            <form onSubmit={handleSubmit} className="p-6 space-y-4">
              <div>
                <label className="label">Nombre</label>
                <input type="text" value={formData.name} onChange={(e) => setFormData({ ...formData, name: e.target.value })} className="input" required />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="label">Documento</label>
                  <input type="text" value={formData.documentNumber} onChange={(e) => setFormData({ ...formData, documentNumber: e.target.value })} className="input" />
                </div>
                <div>
                  <label className="label">Teléfono</label>
                  <input type="text" value={formData.phone} onChange={(e) => setFormData({ ...formData, phone: e.target.value })} className="input" />
                </div>
              </div>
              <div>
                <label className="label">Email</label>
                <input type="email" value={formData.email} onChange={(e) => setFormData({ ...formData, email: e.target.value })} className="input" />
              </div>
              <div>
                <label className="label">Días de Crédito</label>
                <input type="number" value={formData.paymentTerm} onChange={(e) => setFormData({ ...formData, paymentTerm: parseInt(e.target.value) })} className="input" />
              </div>
              <div className="flex justify-end space-x-3 pt-4">
                <button type="button" onClick={() => setShowModal(false)} className="btn-secondary">Cancelar</button>
                <button type="submit" className="btn-primary">{editingSupplier ? 'Guardar' : 'Crear'}</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
