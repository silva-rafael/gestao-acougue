import React, { useMemo, useState } from 'react';
import {
  Banknote,
  BookOpen,
  CheckCircle2,
  Copy,
  CreditCard,
  Minus,
  Plus,
  Printer,
  QrCode,
  Search,
  ShoppingCart,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react';
import {
  CartItem,
  CATEGORY_LABELS,
  Customer,
  PAYMENT_LABELS,
  PaymentMethod,
  Product,
  ProductCategory,
  StoreConfig,
} from '../types/butcher';
import { formatBRL, formatQuantity, getTodayDateKey } from '../lib/format';
import { recordPosSale, saveCustomer } from '../lib/butcherService';

interface PosViewProps {
  products: Product[];
  customers: Customer[];
  config: StoreConfig;
  operatorUid: string;
  operatorName: string;
  isOnline: boolean;
}

export const PosView: React.FC<PosViewProps> = ({
  products,
  customers,
  config,
  operatorUid,
  operatorName,
  isOnline,
}) => {
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState<'all' | ProductCategory>('all');
  const [cart, setCart] = useState<CartItem[]>([]);
  const [weightModalProduct, setWeightModalProduct] = useState<Product | null>(null);
  const [weightInput, setWeightInput] = useState('1.000');

  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('pix');
  const [discountInput, setDiscountInput] = useState('0');
  const [cashInput, setCashInput] = useState('');
  const [selectedCustomerId, setSelectedCustomerId] = useState('');
  const [fiadoDueDate, setFiadoDueDate] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 15);
    return d.toISOString().slice(0, 10);
  });

  // Quick new customer modal inside POS
  const [quickCustomerOpen, setQuickCustomerOpen] = useState(false);
  const [newCustName, setNewCustName] = useState('');
  const [newCustPhone, setNewCustPhone] = useState('');

  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [copiedPix, setCopiedPix] = useState(false);
  const [lastReceipt, setLastReceipt] = useState<{
    saleNumber: string;
    total: number;
    paymentMethod: PaymentMethod;
    changeGiven: number;
    customerName: string;
    items: CartItem[];
  } | null>(null);

  const filteredProducts = useMemo(() => {
    return products.filter((p) => {
      if (category !== 'all' && p.category !== category) return false;
      if (search.trim()) {
        const q = search.trim().toLowerCase();
        return p.name.toLowerCase().includes(q) || p.sku.toLowerCase().includes(q);
      }
      return true;
    });
  }, [products, category, search]);

  const selectedCustomer = useMemo(
    () => customers.find((c) => c.id === selectedCustomerId) || null,
    [customers, selectedCustomerId]
  );

  const subtotal = useMemo(
    () => cart.reduce((sum, item) => sum + item.quantity * item.product.price, 0),
    [cart]
  );
  const discount = Math.max(0, Math.min(subtotal, parseFloat(discountInput.replace(',', '.')) || 0));
  const total = Math.max(0, Number((subtotal - discount).toFixed(2)));
  const cashReceived = parseFloat(cashInput.replace(',', '.')) || 0;
  const changeGiven = paymentMethod === 'dinheiro' ? Math.max(0, cashReceived - total) : 0;

  const openCutPicker = (product: Product) => {
    if (product.unit === 'un') {
      addItemToCart(product, 1);
      return;
    }
    setWeightInput('1.000');
    setWeightModalProduct(product);
  };

  const addItemToCart = (product: Product, qty: number) => {
    if (qty <= 0) return;
    setCart((prev) => {
      const idx = prev.findIndex((i) => i.product.id === product.id);
      if (idx >= 0) {
        const updated = [...prev];
        updated[idx] = {
          ...updated[idx],
          quantity: Number((updated[idx].quantity + qty).toFixed(3)),
        };
        return updated;
      }
      return [...prev, { product, quantity: Number(qty.toFixed(3)) }];
    });
    setWeightModalProduct(null);
  };

  const handleConfirmWeight = (e: React.FormEvent) => {
    e.preventDefault();
    if (!weightModalProduct) return;
    const parsed = parseFloat(weightInput.replace(',', '.'));
    if (!Number.isFinite(parsed) || parsed <= 0) return;
    addItemToCart(weightModalProduct, parsed);
  };

  const updateQty = (productId: string, delta: number) => {
    setCart((prev) =>
      prev
        .map((item) => {
          if (item.product.id !== productId) return item;
          const next = Number((item.quantity + delta).toFixed(3));
          return next <= 0 ? null : { ...item, quantity: next };
        })
        .filter((x): x is CartItem => x !== null)
    );
  };

  const handleQuickCustomer = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    const cleanDigits = newCustPhone.replace(/\D/g, '');
    if (newCustName.trim().length < 2) {
      setErrorMsg('Informe o nome completo do cliente (mínimo 2 letras).');
      return;
    }
    if (cleanDigits.length < 8) {
      setErrorMsg('Informe um WhatsApp válido com DDD (mínimo 8 dígitos).');
      return;
    }
    try {
      const id = await saveCustomer({
        name: newCustName,
        phone: newCustPhone,
        address: '',
        notes: 'Cadastrado no PDV',
      });
      setSelectedCustomerId(id);
      setNewCustName('');
      setNewCustPhone('');
      setQuickCustomerOpen(false);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erro ao cadastrar cliente.');
    }
  };

  const handleFinalizeSale = async () => {
    setErrorMsg('');
    if (cart.length === 0) {
      setErrorMsg('Adicione pelo menos um corte ao caixa.');
      return;
    }
    if (paymentMethod === 'fiado' && !selectedCustomer) {
      setErrorMsg('Selecione ou cadastre um cliente para lançar no Fiado.');
      return;
    }
    if (paymentMethod === 'fiado' && !fiadoDueDate) {
      setErrorMsg('Informe a data de vencimento do Fiado.');
      return;
    }

    setSaving(true);
    try {
      const snapshotItems = [...cart];
      const res = await recordPosSale({
        items: snapshotItems,
        paymentMethod,
        discount,
        cashReceived: paymentMethod === 'dinheiro' ? cashReceived || total : total,
        customer: selectedCustomer,
        fiadoDueDate: fiadoDueDate || getTodayDateKey(),
        operatorUid,
        operatorName,
      });

      setLastReceipt({
        saleNumber: res.saleNumber,
        total: res.total,
        paymentMethod,
        changeGiven,
        customerName: selectedCustomer?.name || 'Cliente Balcão',
        items: snapshotItems,
      });

      setCart([]);
      setDiscountInput('0');
      setCashInput('');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erro ao registrar venda.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="mx-auto max-w-[1440px] px-4 sm:px-6 py-6">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Product Picker (7 cols) */}
        <div className="lg:col-span-7 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-neutral-200 bg-white p-4">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-neutral-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Buscar corte ou código SKU..."
                className="w-full rounded-lg border border-neutral-300 bg-neutral-50 pl-9 pr-3 py-2.5 text-sm focus:border-red-700 focus:bg-white focus:outline-none"
              />
            </div>
            <div className="text-xs font-semibold text-neutral-600 whitespace-nowrap">
              {isOnline ? 'Sincronizado em tempo real' : 'Modo Balcão Offline Ativo'}
            </div>
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
            <button
              type="button"
              onClick={() => setCategory('all')}
              className={`rounded-lg px-3.5 py-2 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                category === 'all'
                  ? 'bg-red-700 text-white'
                  : 'bg-white border border-neutral-200 text-neutral-700 hover:bg-neutral-50'
              }`}
            >
              Todos
            </button>
            {(Object.keys(CATEGORY_LABELS) as ProductCategory[]).map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategory(cat)}
                className={`rounded-lg px-3.5 py-2 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                  category === cat
                    ? 'bg-red-700 text-white'
                    : 'bg-white border border-neutral-200 text-neutral-700 hover:bg-neutral-50'
                }`}
              >
                {CATEGORY_LABELS[cat]}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            {filteredProducts.map((p) => {
              const isLow = p.stock <= p.minStock;
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => openCutPicker(p)}
                  className="group flex flex-col justify-between rounded-xl border border-neutral-200 bg-white p-4 text-left hover:border-red-700 hover:shadow-sm active:scale-[0.99] transition-all min-h-[124px]"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2 text-[11px] font-medium text-neutral-500">
                      <span className="font-mono-num">{p.sku}</span>
                      <span className={isLow ? 'text-red-700 font-bold' : 'text-neutral-500'}>
                        {formatQuantity(p.stock, p.unit)}
                      </span>
                    </div>
                    <h3 className="mt-1.5 text-sm font-bold text-neutral-900 group-hover:text-red-800 line-clamp-2">
                      {p.name}
                    </h3>
                  </div>

                  <div className="mt-3 flex items-baseline justify-between border-t border-neutral-100 pt-2">
                    <span className="font-mono-num text-base font-extrabold text-red-800">
                      {formatBRL(p.price)}
                    </span>
                    <span className="text-[11px] text-neutral-500">/{p.unit}</span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Right: Cash Register Ticket (5 cols) */}
        <div className="lg:col-span-5 rounded-xl border border-neutral-200 bg-white p-5 space-y-5 lg:sticky lg:top-20">
          <div className="flex items-center justify-between border-b border-neutral-200 pb-3">
            <div className="flex items-center gap-2">
              <ShoppingCart className="h-5 w-5 text-red-700" />
              <h2 className="text-base font-bold text-neutral-900">Caixa Balcão</h2>
            </div>
            {cart.length > 0 && (
              <button
                type="button"
                onClick={() => setCart([])}
                className="text-xs font-semibold text-neutral-500 hover:text-red-700"
              >
                Limpar Cupom
              </button>
            )}
          </div>

          {/* Cart items */}
          <div className="max-h-60 overflow-y-auto divide-y divide-neutral-100">
            {cart.length === 0 ? (
              <p className="py-8 text-center text-sm text-neutral-400">
                Toque em um corte ao lado para pesar e lançar no cupom.
              </p>
            ) : (
              cart.map((item) => {
                const step = item.product.unit === 'kg' ? 0.1 : 1;
                return (
                  <div key={item.product.id} className="flex items-center justify-between gap-2 py-2.5">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold text-neutral-900">
                        {item.product.name}
                      </p>
                      <p className="text-xs text-neutral-500 font-mono-num">
                        {formatQuantity(item.quantity, item.product.unit)} × {formatBRL(item.product.price)}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => updateQty(item.product.id, -step)}
                        className="rounded border border-neutral-200 p-1 text-neutral-600 hover:bg-neutral-100"
                      >
                        <Minus className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => updateQty(item.product.id, step)}
                        className="rounded border border-neutral-200 p-1 text-neutral-600 hover:bg-neutral-100"
                      >
                        <Plus className="h-3 w-3" />
                      </button>
                      <span className="w-20 text-right font-mono-num text-sm font-bold text-neutral-900">
                        {formatBRL(item.quantity * item.product.price)}
                      </span>
                      <button
                        type="button"
                        onClick={() => updateQty(item.product.id, -item.quantity)}
                        className="p-1 text-neutral-400 hover:text-red-700"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {/* Customer Selector */}
          <div className="space-y-2 border-t border-neutral-200 pt-4">
            <div className="flex items-center justify-between">
              <label className="text-xs font-semibold text-neutral-700">
                Cliente {paymentMethod === 'fiado' ? '(Obrigatório no Fiado)' : '(Opcional)'}
              </label>
              <button
                type="button"
                onClick={() => setQuickCustomerOpen(true)}
                className="inline-flex items-center gap-1 text-xs font-semibold text-red-700 hover:underline"
              >
                <UserPlus className="h-3.5 w-3.5" />
                Novo Cliente
              </button>
            </div>
            <select
              value={selectedCustomerId}
              onChange={(e) => setSelectedCustomerId(e.target.value)}
              className="w-full rounded-lg border border-neutral-300 bg-white px-3 py-2 text-sm focus:border-red-700 focus:outline-none"
            >
              <option value="">Cliente Balcão (Avulso)</option>
              {customers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} {c.openFiadoTotal > 0 ? `— Deve ${formatBRL(c.openFiadoTotal)}` : ''}
                </option>
              ))}
            </select>
          </div>

          {/* Payment Method */}
          <div className="space-y-2">
            <span className="block text-xs font-semibold text-neutral-700">
              Forma de Recebimento
            </span>
            <div className="grid grid-cols-4 gap-2">
              {(
                [
                  { id: 'pix', label: 'Pix', icon: QrCode },
                  { id: 'dinheiro', label: 'Dinheiro', icon: Banknote },
                  { id: 'cartao', label: 'Cartão', icon: CreditCard },
                  { id: 'fiado', label: 'Fiado', icon: BookOpen },
                ] as const
              ).map(({ id, label, icon: Icon }) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setPaymentMethod(id)}
                  className={`flex flex-col items-center justify-center gap-1 rounded-lg border py-2.5 text-xs font-bold transition-colors ${
                    paymentMethod === id
                      ? 'border-red-700 bg-red-700 text-white'
                      : 'border-neutral-200 bg-neutral-50 text-neutral-700 hover:bg-neutral-100'
                  }`}
                >
                  <Icon className="h-4 w-4" />
                  {label}
                </button>
              ))}
            </div>
          </div>

          {/* Contextual Payment Details */}
          {paymentMethod === 'pix' && config.pixKey && (
            <div className="rounded-lg border border-neutral-200 bg-neutral-50 p-3 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-[11px] font-semibold text-neutral-500">
                  Chave Pix do Açougue ({config.pixKeyType.toUpperCase()})
                </p>
                <p className="truncate font-mono-num text-xs font-bold text-neutral-900">
                  {config.pixKey}
                </p>
              </div>
              <button
                type="button"
                onClick={async () => {
                  await navigator.clipboard.writeText(config.pixKey);
                  setCopiedPix(true);
                  setTimeout(() => setCopiedPix(false), 1800);
                }}
                className="inline-flex items-center gap-1 rounded-md border border-neutral-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-neutral-700 shrink-0"
              >
                <Copy className="h-3.5 w-3.5" />
                {copiedPix ? 'Copiada' : 'Copiar'}
              </button>
            </div>
          )}

          {paymentMethod === 'dinheiro' && (
            <div className="grid grid-cols-2 gap-3 rounded-lg border border-neutral-200 bg-neutral-50 p-3">
              <div>
                <label className="block text-[11px] font-semibold text-neutral-600 mb-1">
                  Valor Recebido (R$)
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={cashInput}
                  onChange={(e) => setCashInput(e.target.value)}
                  placeholder={total.toFixed(2)}
                  className="w-full rounded-md border border-neutral-300 bg-white px-2.5 py-1.5 text-sm font-mono-num focus:border-red-700 focus:outline-none"
                />
              </div>
              <div className="flex flex-col justify-center items-end">
                <span className="text-[11px] font-semibold text-neutral-500">Troco</span>
                <span className="font-mono-num text-lg font-extrabold text-emerald-700">
                  {formatBRL(changeGiven)}
                </span>
              </div>
            </div>
          )}

          {paymentMethod === 'fiado' && (
            <div className="rounded-lg border border-amber-200 bg-amber-50 p-3">
              <label className="block text-xs font-semibold text-amber-900 mb-1">
                Data de Vencimento do Fiado
              </label>
              <input
                type="date"
                value={fiadoDueDate}
                onChange={(e) => setFiadoDueDate(e.target.value)}
                className="w-full rounded-md border border-amber-300 bg-white px-3 py-1.5 text-sm font-mono-num focus:border-red-700 focus:outline-none"
              />
            </div>
          )}

          {/* Totals & Discount */}
          <div className="space-y-2 border-t border-neutral-200 pt-3">
            <div className="flex items-center justify-between text-xs text-neutral-600">
              <span>Subtotal</span>
              <span className="font-mono-num font-semibold">{formatBRL(subtotal)}</span>
            </div>
            <div className="flex items-center justify-between text-xs text-neutral-600">
              <span>Desconto (R$)</span>
              <input
                type="number"
                step="0.50"
                min="0"
                value={discountInput}
                onChange={(e) => setDiscountInput(e.target.value)}
                className="w-24 rounded border border-neutral-300 px-2 py-1 text-right font-mono-num text-xs focus:border-red-700 focus:outline-none"
              />
            </div>
            <div className="flex items-baseline justify-between pt-1">
              <span className="text-sm font-bold text-neutral-900">Total a Receber</span>
              <span className="font-mono-num text-2xl font-extrabold text-red-800">
                {formatBRL(total)}
              </span>
            </div>
          </div>

          {errorMsg && (
            <p className="text-xs font-semibold text-red-700">{errorMsg}</p>
          )}

          <button
            type="button"
            disabled={saving || cart.length === 0}
            onClick={handleFinalizeSale}
            className="w-full rounded-xl bg-red-700 py-3.5 text-sm font-bold text-white hover:bg-red-800 disabled:bg-neutral-300 disabled:text-neutral-500 transition-colors"
          >
            {saving ? 'Registrando...' : `Finalizar Venda · ${PAYMENT_LABELS[paymentMethod]}`}
          </button>
        </div>
      </div>

      {/* Scale Weight Modal */}
      {weightModalProduct && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form
            onSubmit={handleConfirmWeight}
            className="w-full max-w-sm rounded-2xl bg-white p-6 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-neutral-900">
                {weightModalProduct.name}
              </h3>
              <button
                type="button"
                onClick={() => setWeightModalProduct(null)}
                className="p-1 text-neutral-400 hover:text-neutral-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <p className="mt-1 text-xs text-neutral-500 font-mono-num">
              {formatBRL(weightModalProduct.price)} / kg · Estoque: {formatQuantity(weightModalProduct.stock, 'kg')}
            </p>

            <div className="mt-4">
              <label className="block text-xs font-semibold text-neutral-700 mb-1">
                Peso da Balança (kg)
              </label>
              <input
                type="number"
                step="0.005"
                min="0.05"
                autoFocus
                value={weightInput}
                onChange={(e) => setWeightInput(e.target.value)}
                className="w-full rounded-xl border border-neutral-300 px-4 py-3 text-center text-2xl font-bold font-mono-num focus:border-red-700 focus:outline-none"
              />
            </div>

            <div className="mt-3 grid grid-cols-4 gap-2">
              {['0.250', '0.500', '1.000', '1.500', '2.000', '2.500', '3.000', '5.000'].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setWeightInput(preset)}
                  className="rounded-lg border border-neutral-200 bg-neutral-50 py-2 text-xs font-semibold font-mono-num text-neutral-800 hover:border-red-700 hover:bg-red-50"
                >
                  {preset}kg
                </button>
              ))}
            </div>

            <div className="mt-5 flex items-center justify-between border-t border-neutral-100 pt-4">
              <span className="font-mono-num text-base font-bold text-red-800">
                {formatBRL((parseFloat(weightInput.replace(',', '.')) || 0) * weightModalProduct.price)}
              </span>
              <button
                type="submit"
                className="rounded-lg bg-red-700 px-5 py-2.5 text-sm font-bold text-white hover:bg-red-800"
              >
                Lançar no Caixa
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Quick Customer Modal */}
      {quickCustomerOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form
            onSubmit={handleQuickCustomer}
            className="w-full max-w-sm rounded-2xl bg-white p-6 shadow-2xl space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-neutral-900">Cadastro Rápido de Cliente</h3>
              <button
                type="button"
                onClick={() => setQuickCustomerOpen(false)}
                className="p-1 text-neutral-400 hover:text-neutral-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div>
              <label className="block text-xs font-semibold text-neutral-700 mb-1">Nome *</label>
              <input
                type="text"
                required
                value={newCustName}
                onChange={(e) => setNewCustName(e.target.value)}
                className="w-full rounded-lg border border-neutral-300 px-3 py-2 text-sm focus:border-red-700 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-neutral-700 mb-1">
                WhatsApp (com DDD) *
              </label>
              <input
                type="tel"
                required
                value={newCustPhone}
                onChange={(e) => setNewCustPhone(e.target.value)}
                placeholder="11999998888"
                className="w-full rounded-lg border border-neutral-300 px-3 py-2 text-sm focus:border-red-700 focus:outline-none"
              />
            </div>
            {errorMsg && (
              <p className="text-xs font-semibold text-red-700">{errorMsg}</p>
            )}
            <button
              type="submit"
              className="w-full rounded-lg bg-red-700 py-2.5 text-sm font-bold text-white hover:bg-red-800"
            >
              Salvar e Selecionar
            </button>
          </form>
        </div>
      )}

      {/* Receipt Confirmation Modal */}
      {lastReceipt && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl">
            <div className="flex items-center gap-2 text-emerald-700">
              <CheckCircle2 className="h-6 w-6" />
              <h3 className="text-lg font-bold">
                Venda #{lastReceipt.saleNumber} Concluída
              </h3>
            </div>
            <p className="mt-1 text-xs text-neutral-500">
              Cliente: {lastReceipt.customerName} · Pagamento: {PAYMENT_LABELS[lastReceipt.paymentMethod]}
            </p>

            <div className="mt-4 divide-y divide-neutral-100 rounded-xl border border-neutral-200 bg-neutral-50 p-3 text-xs">
              {lastReceipt.items.map((i) => (
                <div key={i.product.id} className="flex justify-between py-1.5">
                  <span>
                    {i.product.name} ({formatQuantity(i.quantity, i.product.unit)})
                  </span>
                  <span className="font-mono-num font-semibold">
                    {formatBRL(i.quantity * i.product.price)}
                  </span>
                </div>
              ))}
              <div className="flex justify-between pt-2 text-sm font-bold text-neutral-900">
                <span>Total</span>
                <span className="font-mono-num">{formatBRL(lastReceipt.total)}</span>
              </div>
              {lastReceipt.changeGiven > 0 && (
                <div className="flex justify-between pt-1 text-xs font-bold text-emerald-700">
                  <span>Troco</span>
                  <span className="font-mono-num">{formatBRL(lastReceipt.changeGiven)}</span>
                </div>
              )}
            </div>

            <div className="mt-5 flex gap-2">
              <button
                type="button"
                onClick={() => window.print()}
                className="flex-1 inline-flex items-center justify-center gap-2 rounded-lg border border-neutral-300 py-2.5 text-sm font-semibold text-neutral-800 hover:bg-neutral-50"
              >
                <Printer className="h-4 w-4" />
                Imprimir
              </button>
              <button
                type="button"
                onClick={() => setLastReceipt(null)}
                className="flex-1 rounded-lg bg-red-700 py-2.5 text-sm font-bold text-white hover:bg-red-800"
              >
                Nova Venda
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
