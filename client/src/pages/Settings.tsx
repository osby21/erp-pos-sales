import { useEffect, useState } from 'react';
import { Save, Building2, Tag, CreditCard, FileText } from 'lucide-react';
import { apiGet, apiPut } from '../utils/api';
import toast from 'react-hot-toast';

interface Settings {
  companyName: string;
  taxId: string;
  address: string;
  phone: string;
  email: string;
  website: string;
  invoiceSeries: string;
  currency: string;
  taxRate: number;
}

export default function Settings() {
  const [settings, setSettings] = useState<Settings>({
    companyName: '',
    taxId: '',
    address: '',
    phone: '',
    email: '',
    website: '',
    invoiceSeries: '001',
    currency: 'USD',
    taxRate: 0,
  });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => { fetchSettings(); }, []);

  const fetchSettings = async () => {
    try {
      const data = await apiGet<Settings>('/config/company');
      setSettings(prev => ({ ...prev, ...data }));
    } catch (error) {
      console.error('Error loading settings:', error);
      toast.error('Error al cargar configuración');
    }
    finally { setLoading(false); }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await apiPut('/config/company', settings);
      toast.success('Configuración guardada correctamente');
    } catch (error) {
      console.error('Error saving settings:', error);
      toast.error('Error al guardar configuración');
    }
    finally { setSaving(false); }
  };

  const handleChange = (key: keyof Settings, value: string | number) => {
    setSettings(prev => ({ ...prev, [key]: value }));
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary-600"></div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-gray-900">Configuración</h1>
        <p className="text-gray-500">Ajustes del sistema</p>
      </div>

      <form onSubmit={handleSubmit} className="space-y-6">
        {/* Company Settings */}
        <div className="card">
          <div className="card-header">
            <div className="flex items-center space-x-2">
              <Building2 className="w-5 h-5 text-gray-400" />
              <h3 className="text-lg font-semibold">Datos de la Empresa</h3>
            </div>
          </div>
          <div className="card-body">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="label">Nombre de la Empresa</label>
                <input 
                  type="text" 
                  value={settings.companyName} 
                  onChange={(e) => handleChange('companyName', e.target.value)} 
                  className="input" 
                />
              </div>
              <div>
                <label className="label">CUIT / Documento</label>
                <input 
                  type="text" 
                  value={settings.taxId} 
                  onChange={(e) => handleChange('taxId', e.target.value)} 
                  className="input" 
                />
              </div>
              <div>
                <label className="label">Dirección</label>
                <input 
                  type="text" 
                  value={settings.address} 
                  onChange={(e) => handleChange('address', e.target.value)} 
                  className="input" 
                />
              </div>
              <div>
                <label className="label">Teléfono</label>
                <input 
                  type="text" 
                  value={settings.phone} 
                  onChange={(e) => handleChange('phone', e.target.value)} 
                  className="input" 
                />
              </div>
              <div>
                <label className="label">Email</label>
                <input 
                  type="email" 
                  value={settings.email} 
                  onChange={(e) => handleChange('email', e.target.value)} 
                  className="input" 
                />
              </div>
              <div>
                <label className="label">Sitio Web</label>
                <input 
                  type="text" 
                  value={settings.website} 
                  onChange={(e) => handleChange('website', e.target.value)} 
                  className="input" 
                />
              </div>
            </div>
          </div>
        </div>

        {/* Invoice Settings */}
        <div className="card">
          <div className="card-header">
            <div className="flex items-center space-x-2">
              <FileText className="w-5 h-5 text-gray-400" />
              <h3 className="text-lg font-semibold">Facturación</h3>
            </div>
          </div>
          <div className="card-body">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label className="label">Serie de Factura</label>
                <input 
                  type="text" 
                  value={settings.invoiceSeries} 
                  onChange={(e) => handleChange('invoiceSeries', e.target.value)} 
                  className="input" 
                />
              </div>
              <div>
                <label className="label">Moneda</label>
                <select 
                  value={settings.currency} 
                  onChange={(e) => handleChange('currency', e.target.value)} 
                  className="input"
                >
                  <option value="USD">Dólar (USD)</option>
                  <option value="ARS">Peso Argentino (ARS)</option>
                  <option value="EUR">Euro (EUR)</option>
                </select>
              </div>
              <div>
                <label className="label">Tasa de IVA (%)</label>
                <input 
                  type="number" 
                  step="0.01"
                  value={settings.taxRate} 
                  onChange={(e) => handleChange('taxRate', parseFloat(e.target.value))} 
                  className="input" 
                />
              </div>
            </div>
          </div>
        </div>

        {/* Save Button */}
        <div className="flex justify-end">
          <button type="submit" disabled={saving} className="btn-primary">
            <Save className="w-4 h-4 mr-2" />
            {saving ? 'Guardando...' : 'Guardar Configuración'}
          </button>
        </div>
      </form>
    </div>
  );
}
