import { useState, useEffect } from 'react';
import { 
  Search, 
  Plus, 
  Minus, 
  Trash2, 
  Receipt, 
  CreditCard, 
  DollarSign,
  User,
  X,
  Calculator
} from 'lucide-react';
import { apiGet, apiPost } from '../utils/api';
import { formatCurrency } from '../utils/helpers';
import toast from 'react-hot-toast';

interface Product {
  id: number;
  name: string;
  code: string;
  price: number;
  inventory: Array<{ quantity: number }>;
}

interface Client {
  id: number;
  name: string;
  documentNumber: string | null;
  creditLimit: number;
}

interface CartItem {
  product: Product;
  quantity: number;
  price: number;
}

export default function POS() {
  const [products, setProducts] = useState<Product[]>([]);
  const [clients, setClients] = useState<Client[]>([]);
  const [cart, setCart] = useState<CartItem[]>([]);
  const [search, setSearch] = useState('');
  const [showProducts, setShowProducts] = useState(true);
  const [selectedClient, setSelectedClient] = useState<Client | null>(null);
  const [paymentMethod, setPaymentMethod] = useState('EFECTIVO');
  const [processing, setProcessing] = useState(false);
  const [showPayment, setShowPayment] = useState(false);

  useEffect(() => {
    fetchProducts();
    fetchClients();
  }, []);

  const fetchProducts = async () => {
    try {
      const response = await apiGet<{ data: Product[] }>('/products');
      setProducts(response.data.filter(p => p.isActive !== false));
    } catch (error) {
      console.error('Error fetching products:', error);
    }
  };

  const fetchClients = async () => {
    try {
      const response = await apiGet<{ data: Client[] }>('/clients');
      setClients(response.data.filter(c => c.isActive !== false));
    } catch (error) {
      console.error('Error fetching clients:', error);
    }
  };

  const addToCart = (product: Product) => {
    const existingItem = cart.find(item => item.product.id === product.id);
    const currentQty = existingItem?.quantity || 0;
    const availableQty = product.inventory[0]?.quantity || 0;
    
    if (currentQty >= availableQty) {
      toast.error('Stock insuficiente');
      return;
    }

    if (existingItem) {
      setCart(cart.map(item =>
        item.product.id === product.id
          ? { ...item, quantity: item.quantity + 1 }
          : item
      ));
    } else {
      setCart([...cart, { product, quantity: 1, price: product.price }]);
    }
  };

  const updateQuantity = (productId: number, quantity: number) => {
    if (quantity <= 0) {
      setCart(cart.filter(item => item.product.id !== productId));
      return;
    }

    const item = cart.find(i => i.product.id === productId);
    if (item) {
      const availableQty = item.product.inventory[0]?.quantity || 0;
      if (quantity > availableQty) {
        toast.error('Stock insuficiente');
        return;
      }
    }

    setCart(cart.map(item =>
      item.product.id === productId
        ? { ...item, quantity }
        : item
    ));
  };

  const removeFromCart = (productId: number) => {
    setCart(cart.filter(item => item.product.id !== productId));
  };

  const clearCart = () => {
    setCart([]);
    setSelectedClient(null);
  };

  const subtotal = cart.reduce((sum, item) => sum + (item.price * item.quantity), 0);
  const tax = subtotal * 0.21; // 21% IVA
  const total = subtotal + tax;

  const handleCheckout = async () => {
    if (cart.length === 0) {
      toast.error('El carrito está vacío');
      return;
    }

    setProcessing(true);
    
    try {
      const saleData = {
        clientId: selectedClient?.id || null,
        paymentMethod,
        items: cart.map(item => ({
          productId: item.product.id,
          quantity: item.quantity,
          unitPrice: item.price,
        })),
        tax,
        total,
        status: 'COMPLETADA',
      };

      await apiPost('/sales', saleData);
      toast.success('Venta procesada correctamente');
      clearCart();
      setShowPayment(false);
    } catch (error: any) {
      toast.error(error.response?.data?.message || 'Error al procesar venta');
    } finally {
      setProcessing(false);
    }
  };

  const filteredProducts = products.filter(product =>
    product.name.toLowerCase().includes(search.toLowerCase()) ||
    product.code.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div className="h-[calc(100vh-8rem)] flex">
      {/* Products Panel */}
      <div className="flex-1 flex flex-col border-r border-gray-200">
        {/* Search */}
        <div className="p-4 border-b border-gray-200">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-400" />
            <input
              type="text"
              placeholder="Buscar productos..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="input pl-10"
              autoFocus
            />
          </div>
        </div>

        {/* Products Grid */}
        <div className="flex-1 overflow-y-auto p-4 scrollbar-thin">
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
            {filteredProducts.map((product) => {
              const stock = product.inventory[0]?.quantity || 0;
              return (
                <button
                  key={product.id}
                  onClick={() => addToCart(product)}
                  disabled={stock === 0}
                  className="p-4 bg-white border border-gray-200 rounded-xl hover:border-primary-300 hover:shadow-md transition-all disabled:opacity-50 disabled:cursor-not-allowed text-left"
                >
                  <div className="w-10 h-10 bg-primary-100 rounded-lg flex items-center justify-center mb-3">
                    <Receipt className="w-5 h-5 text-primary-600" />
                  </div>
                  <p className="font-medium text-gray-900 truncate">{product.name}</p>
                  <p className="text-xs text-gray-500 mb-2">{product.code}</p>
                  <div className="flex items-center justify-between">
                    <span className="text-lg font-bold text-primary-600">
                      {formatCurrency(product.price)}
                    </span>
                    <span className={`text-xs ${
                      stock === 0 ? 'text-danger-600' :
                      stock <= 5 ? 'text-warning-600' : 'text-success-600'
                    }`}>
                      {stock} uds
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Cart Panel */}
      <div className="w-96 flex flex-col bg-gray-50">
        {/* Client Selection */}
        <div className="p-4 border-b border-gray-200">
          <div className="flex items-center justify-between mb-3">
            <h3 className="font-semibold">Venta Actual</h3>
            <button onClick={clearCart} className="text-sm text-gray-500 hover:text-danger-600">
              Limpiar
            </button>
          </div>
          
          {selectedClient ? (
            <div className="flex items-center justify-between p-3 bg-white border border-gray-200 rounded-lg">
              <div className="flex items-center space-x-3">
                <div className="w-8 h-8 bg-primary-100 rounded-full flex items-center justify-center">
                  <User className="w-4 h-4 text-primary-600" />
                </div>
                <div>
                  <p className="font-medium">{selectedClient.name}</p>
                  <p className="text-xs text-gray-500">{selectedClient.documentNumber}</p>
                </div>
              </div>
              <button
                onClick={() => setSelectedClient(null)}
                className="p-1 text-gray-400 hover:text-danger-600"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          ) : (
            <button
              onClick={() => setShowProducts(!showProducts)}
              className="w-full p-3 bg-white border border-dashed border-gray-300 rounded-lg text-gray-500 hover:border-primary-300 hover:text-primary-600 transition-colors"
            >
              <User className="w-4 h-4 inline mr-2" />
              Agregar Cliente
            </button>
          )}
        </div>

        {/* Cart Items */}
        <div className="flex-1 overflow-y-auto p-4 scrollbar-thin">
          {cart.length === 0 ? (
            <div className="text-center py-12">
              <Calculator className="w-12 h-12 text-gray-300 mx-auto mb-4" />
              <p className="text-gray-500">Agrega productos al carrito</p>
            </div>
          ) : (
            <div className="space-y-3">
              {cart.map((item) => (
                <div key={item.product.id} className="flex items-center p-3 bg-white rounded-lg shadow-sm">
                  <div className="flex-1">
                    <p className="font-medium text-sm">{item.product.name}</p>
                    <p className="text-xs text-gray-500">{formatCurrency(item.price)} c/u</p>
                  </div>
                  <div className="flex items-center space-x-2">
                    <button
                      onClick={() => updateQuantity(item.product.id, item.quantity - 1)}
                      className="p-1 rounded bg-gray-100 hover:bg-gray-200"
                    >
                      <Minus className="w-4 h-4" />
                    </button>
                    <span className="w-8 text-center font-medium">{item.quantity}</span>
                    <button
                      onClick={() => updateQuantity(item.product.id, item.quantity + 1)}
                      className="p-1 rounded bg-gray-100 hover:bg-gray-200"
                    >
                      <Plus className="w-4 h-4" />
                    </button>
                    <button
                      onClick={() => removeFromCart(item.product.id)}
                      className="p-1 rounded text-danger-600 hover:bg-danger-50 ml-2"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Totals */}
        <div className="p-4 bg-white border-t border-gray-200">
          <div className="space-y-2 text-sm">
            <div className="flex justify-between">
              <span className="text-gray-500">Subtotal</span>
              <span>{formatCurrency(subtotal)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-gray-500">IVA (21%)</span>
              <span>{formatCurrency(tax)}</span>
            </div>
            <div className="flex justify-between text-lg font-bold pt-2 border-t">
              <span>Total</span>
              <span className="text-primary-600">{formatCurrency(total)}</span>
            </div>
          </div>

          <button
            onClick={() => setShowPayment(true)}
            disabled={cart.length === 0 || processing}
            className="btn-primary w-full mt-4 py-3"
          >
            {processing ? (
              <span className="flex items-center justify-center">
                <svg className="animate-spin -ml-1 mr-3 h-5 w-5" fill="none" viewBox="0 0 24 24">
                  <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                  <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
                </svg>
                Procesando...
              </span>
            ) : (
              <>
                <CreditCard className="w-5 h-5 mr-2" />
                Cobrar {formatCurrency(total)}
              </>
            )}
          </button>
        </div>
      </div>

      {/* Client Selection Modal */}
      {!showProducts && !showPayment && (
        <div className="fixed inset-0 z-50 flex items-center justify-center">
          <div className="absolute inset-0 bg-gray-900/50" onClick={() => setShowProducts(true)} />
          <div className="relative bg-white rounded-xl shadow-xl w-full max-w-md mx-4">
            <div className="p-4 border-b border-gray-200 flex justify-between items-center">
              <h2 className="font-semibold">Seleccionar Cliente</h2>
              <button onClick={() => setShowProducts(true)} className="p-1 hover:bg-gray-100 rounded">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-4">
              <input
                type="text"
                placeholder="Buscar clientes..."
                className="input mb-4"
              />
              <div className="space-y-2 max-h-64 overflow-y-auto scrollbar-thin">
                <button
                  onClick={() => { setSelectedClient(null); setShowProducts(true); }}
                  className="w-full p-3 text-left hover:bg-gray-50 rounded-lg"
                >
                  <p className="font-medium">Consumidor Final</p>
                </button>
                {clients.map((client) => (
                  <button
                    key={client.id}
                    onClick={() => { setSelectedClient(client); setShowProducts(true); }}
                    className="w-full p-3 text-left hover:bg-gray-50 rounded-lg"
                  >
                    <p className="font-medium">{client.name}</p>
                    <p className="text-xs text-gray-500">{client.documentNumber}</p>
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Payment Modal */}
      {showPayment && (
        <div className="fixed inset-0 z-50 flex items-center justify-center">
          <div className="absolute inset-0 bg-gray-900/50" onClick={() => setShowPayment(false)} />
          <div className="relative bg-white rounded-xl shadow-xl w-full max-w-md mx-4">
            <div className="p-4 border-b border-gray-200 flex justify-between items-center">
              <h2 className="font-semibold">Forma de Pago</h2>
              <button onClick={() => setShowPayment(false)} className="p-1 hover:bg-gray-100 rounded">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-4 space-y-3">
              {['EFECTIVO', 'TARJETA', 'TRANSFERENCIA', 'MIXTO'].map((method) => (
                <button
                  key={method}
                  onClick={() => { setPaymentMethod(method); handleCheckout(); }}
                  className={`w-full p-4 text-left rounded-lg border-2 transition-colors ${
                    paymentMethod === method
                      ? 'border-primary-500 bg-primary-50'
                      : 'border-gray-200 hover:border-gray-300'
                  }`}
                >
                  <div className="flex items-center space-x-3">
                    {method === 'EFECTIVO' ? (
                      <DollarSign className="w-6 h-6 text-success-600" />
                    ) : (
                      <CreditCard className="w-6 h-6 text-primary-600" />
                    )}
                    <span className="font-medium">{method}</span>
                  </div>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
