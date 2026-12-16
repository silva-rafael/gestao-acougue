import React, { useMemo, useState } from 'react';
import {
  Check,
  Copy,
  MapPin,
  MessageCircle,
  Minus,
  Plus,
  Search,
  ShoppingBag,
  Trash2,
  X,
  Clock,
  ShieldCheck,
} from 'lucide-react';
import { User } from 'firebase/auth';
import {
  CartItem,
  CATEGORY_LABELS,
  DeliveryType,
  OnlineOrder,
  ORDER_STATUS_LABELS,
  Product,
  ProductCategory,
  StoreConfig,
  StorePaymentMethod,
} from '../types/butcher';
import { HERO_BUTCHER_IMAGE } from '../lib/catalogSeed';
import {
  buildWhatsAppOrderUrl,
  buildWhatsAppReceiptUrl,
  formatBRL,
  formatQuantity,
} from '../lib/format';
import { markOrderReceiptSent, submitOnlineOrder } from '../lib/butcherService';
import { ProductImage } from './ProductImage';

interface VitrineViewProps {
  products: Product[];
  config: StoreConfig;
  user: User | null;
  myOrders: OnlineOrder[];
  onSignIn: () => void;
  onJumpToCatalog?: () => void;
}

export const VitrineView: React.FC<VitrineViewProps> = ({
  products,
  config,
  user,
  myOrders,
  onSignIn,
}) => {
  const [selectedCategory, setSelectedCategory] = useState<'all' | ProductCategory>('all');
  const [search, setSearch] = useState('');
  const [cart, setCart] = useState<CartItem[]>([]);
  const [bagOpen, setBagOpen] = useState(false);
  const [ordersOpen, setOrdersOpen] = useState(false);
  const [qtyDrafts, setQtyDrafts] = useState<Record<string, number>>({});

  // Checkout form state
  const [customerName, setCustomerName] = useState(user?.displayName || '');
  const [customerPhone, setCustomerPhone] = useState('');
  const [deliveryType, setDeliveryType] = useState<DeliveryType>('entrega');
  const [address, setAddress] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<StorePaymentMethod>('pix');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [copiedPix, setCopiedPix] = useState(false);
  const [completedOrder, setCompletedOrder] = useState<{
    orderId: string | null;
    orderNumber: string;
    total: number;
    whatsappUrl: string;
    receiptUrl: string;
    paymentMethod: StorePaymentMethod;
  } | null>(null);
  const [formError, setFormError] = useState('');

  const visibleProducts = useMemo(() => {
    return products.filter((p) => {
      if (!p.active) return false;
      if (selectedCategory !== 'all' && p.category !== selectedCategory) return false;
      if (search.trim()) {
        const q = search.trim().toLowerCase();
        return (
          p.name.toLowerCase().includes(q) ||
          p.description.toLowerCase().includes(q) ||
          CATEGORY_LABELS[p.category].toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [products, selectedCategory, search]);

  const getDraftQty = (p: Product) => {
    if (qtyDrafts[p.id] !== undefined) return qtyDrafts[p.id];
    return p.unit === 'kg' ? 0.5 : 1;
  };

  const setDraftQty = (p: Product, next: number) => {
    const stepMin = p.unit === 'kg' ? 0.25 : 1;
    const clamped = Math.max(stepMin, Math.min(Math.max(stepMin, p.stock), Number(next.toFixed(2))));
    setQtyDrafts((prev) => ({ ...prev, [p.id]: clamped }));
  };

  const addToCart = (product: Product) => {
    if (product.stock <= 0) return;
    const qty = getDraftQty(product);
    setCart((prev) => {
      const idx = prev.findIndex((i) => i.product.id === product.id);
      if (idx >= 0) {
        const updated = [...prev];
        const nextQty = Math.min(product.stock, Number((updated[idx].quantity + qty).toFixed(3)));
        updated[idx] = { ...updated[idx], quantity: nextQty };
        return updated;
      }
      return [...prev, { product, quantity: Math.min(product.stock, qty) }];
    });
    setBagOpen(true);
  };

  const updateCartItemQty = (productId: string, delta: number) => {
    setCart((prev) =>
      prev
        .map((item) => {
          if (item.product.id !== productId) return item;
          const next = Number((item.quantity + delta).toFixed(3));
          if (next <= 0) return null;
          return { ...item, quantity: Math.min(item.product.stock, next) };
        })
        .filter((x): x is CartItem => x !== null)
    );
  };

  const removeCartItem = (productId: string) => {
    setCart((prev) => prev.filter((i) => i.product.id !== productId));
  };

  const subtotal = useMemo(
    () => cart.reduce((sum, item) => sum + item.quantity * item.product.price, 0),
    [cart]
  );

  const deliveryFee =
    deliveryType === 'retirada'
      ? 0
      : subtotal >= config.freeDeliveryMin && config.freeDeliveryMin > 0
      ? 0
      : config.deliveryFee;

  const total = subtotal + deliveryFee;
  const totalItems = cart.length;

  const handleCopyPix = async () => {
    if (!config.pixKey) return;
    try {
      await navigator.clipboard.writeText(config.pixKey);
      setCopiedPix(true);
      setTimeout(() => setCopiedPix(false), 2000);
    } catch {
      setCopiedPix(false);
    }
  };

  const handleCheckout = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    if (cart.length === 0) return;

    const cleanName = (customerName || user?.displayName || '').trim();
    const digits = customerPhone.replace(/\D/g, '');
    if (cleanName.length < 2) {
      setFormError('Informe seu nome para o pedido.');
      return;
    }
    if (digits.length < 10) {
      setFormError('Informe um WhatsApp válido com DDD.');
      return;
    }
    if (deliveryType === 'entrega' && address.trim().length < 5) {
      setFormError('Informe o endereço completo para entrega.');
      return;
    }

    setSubmitting(true);
    try {
      let orderId: string | null = null;
      let orderNumber = `W${Date.now().toString().slice(-6)}`;

      if (user && user.emailVerified) {
        const res = await submitOnlineOrder({
          customerUid: user.uid,
          customerName: cleanName,
          customerPhone: digits,
          deliveryType,
          address: deliveryType === 'entrega' ? address : 'Retirada no balcão',
          paymentMethod,
          notes,
          items: cart,
          deliveryFee,
        });
        orderId = res.orderId;
        orderNumber = res.orderNumber;
      }

      const whatsappUrl = buildWhatsAppOrderUrl({
        orderNumber,
        customerName: cleanName,
        customerPhone: digits,
        deliveryType,
        address,
        paymentMethod,
        notes,
        items: cart,
        subtotal,
        deliveryFee,
        total,
        config,
      });

      const receiptUrl = buildWhatsAppReceiptUrl({
        orderNumber,
        total,
        config,
      });

      setCompletedOrder({
        orderId,
        orderNumber,
        total,
        whatsappUrl,
        receiptUrl,
        paymentMethod,
      });
      setCart([]);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Erro ao finalizar pedido.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto max-w-[1280px] px-4 sm:px-6 pb-16">
      {/* Hero Split Banner */}
      <section className="mt-6 grid grid-cols-1 lg:grid-cols-12 overflow-hidden rounded-2xl border border-neutral-200 bg-white">
        <div className="lg:col-span-6 flex flex-col justify-between p-6 sm:p-10">
          <div>
            <p className="text-xs font-semibold tracking-wider uppercase text-red-700">
              {config.shopName} · Cortes frescos todos os dias
            </p>
            <h1 className="mt-3 text-3xl sm:text-4xl lg:text-[42px] font-extrabold leading-[1.12] tracking-tight text-neutral-900 [text-wrap:balance]">
              Cortes selecionados direto do nosso balcão para a sua grelha.
            </h1>
            <p className="mt-4 max-w-xl text-base text-neutral-600 leading-relaxed">
              Escolha o peso ideal de cada corte, acompanhe o estoque em tempo real e envie seu pedido e comprovante Pix diretamente pelo WhatsApp.
            </p>
          </div>

          <div className="mt-8 flex flex-wrap items-center gap-3">
            <a
              href="#catalogo"
              className="inline-flex items-center justify-center gap-2 rounded-lg bg-red-700 px-5 py-3 text-sm font-semibold text-white hover:bg-red-800 transition-colors whitespace-nowrap"
            >
              Ver Cortes Disponíveis
            </a>
            <button
              type="button"
              onClick={() => setBagOpen(true)}
              className="inline-flex items-center justify-center gap-2 rounded-lg border border-neutral-300 bg-white px-5 py-3 text-sm font-semibold text-neutral-800 hover:bg-neutral-50 transition-colors whitespace-nowrap"
            >
              <ShoppingBag className="h-4 w-4 text-red-700" />
              Minha Sacola ({totalItems})
            </button>
            {user && myOrders.length > 0 && (
              <button
                type="button"
                onClick={() => setOrdersOpen(true)}
                className="inline-flex items-center justify-center gap-2 rounded-lg border border-neutral-200 bg-neutral-50 px-4 py-3 text-sm font-medium text-neutral-700 hover:bg-neutral-100 transition-colors whitespace-nowrap"
              >
                Meus Pedidos ({myOrders.length})
              </button>
            )}
          </div>
        </div>

        <div className="lg:col-span-6 relative min-h-[260px] lg:min-h-[420px]">
          <img
            src={HERO_BUTCHER_IMAGE}
            alt="Balcão de carnes nobres do açougue"
            referrerPolicy="no-referrer"
            className="h-full w-full object-cover"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/15 to-transparent" />
          <div className="absolute bottom-5 left-5 right-5 flex flex-wrap items-center justify-between gap-2 text-xs font-medium text-white/95">
            <span className="inline-flex items-center gap-1.5">
              <MapPin className="h-3.5 w-3.5 text-red-300" />
              {config.address}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Clock className="h-3.5 w-3.5 text-red-300" />
              {config.openingHours}
            </span>
          </div>
        </div>
      </section>

      {/* Info Strip */}
      <section className="mt-4 grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="rounded-xl border border-neutral-200 bg-white px-5 py-4 flex items-center justify-between">
          <div>
            <p className="text-xs font-medium text-neutral-500">Entrega Rápida</p>
            <p className="mt-0.5 text-sm font-bold text-neutral-900 tabular-nums">
              {config.freeDeliveryMin > 0
                ? `Grátis acima de ${formatBRL(config.freeDeliveryMin)}`
                : `Taxa fixa ${formatBRL(config.deliveryFee)}`}
            </p>
          </div>
          <MapPin className="h-5 w-5 text-red-700 shrink-0" />
        </div>
        <div className="rounded-xl border border-neutral-200 bg-white px-5 py-4 flex items-center justify-between">
          <div>
            <p className="text-xs font-medium text-neutral-500">Pagamento Direto</p>
            <p className="mt-0.5 text-sm font-bold text-neutral-900">
              Pix, Cartão ou Dinheiro
            </p>
          </div>
          <ShieldCheck className="h-5 w-5 text-red-700 shrink-0" />
        </div>
        <div className="rounded-xl border border-neutral-200 bg-white px-5 py-4 flex items-center justify-between">
          <div>
            <p className="text-xs font-medium text-neutral-500">Atendimento Balcão</p>
            <p className="mt-0.5 text-sm font-bold text-neutral-900">
              Pedido &amp; Comprovante WhatsApp
            </p>
          </div>
          <MessageCircle className="h-5 w-5 text-emerald-700 shrink-0" />
        </div>
      </section>

      {/* Catalog Controls */}
      <section id="catalogo" className="mt-10">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <h2 className="text-2xl font-bold text-neutral-900">Vitrine de Cortes</h2>
            <p className="text-sm text-neutral-500">
              Estoque atualizado em tempo real conforme o corte no balcão.
            </p>
          </div>

          <div className="relative w-full md:w-72">
            <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-neutral-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar picanha, costela, linguiça..."
              className="w-full rounded-lg border border-neutral-300 bg-white pl-9 pr-3 py-2 text-sm text-neutral-900 placeholder:text-neutral-400 focus:border-red-700 focus:outline-none"
            />
          </div>
        </div>

        {/* Category Segmented Controls */}
        <div className="mt-5 flex items-center gap-1.5 overflow-x-auto pb-1">
          <button
            type="button"
            onClick={() => setSelectedCategory('all')}
            className={`rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
              selectedCategory === 'all'
                ? 'bg-red-700 text-white'
                : 'bg-white border border-neutral-200 text-neutral-700 hover:bg-neutral-50'
            }`}
          >
            Todos os Cortes
          </button>
          {(Object.keys(CATEGORY_LABELS) as ProductCategory[]).map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setSelectedCategory(cat)}
              className={`rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                selectedCategory === cat
                  ? 'bg-red-700 text-white'
                  : 'bg-white border border-neutral-200 text-neutral-700 hover:bg-neutral-50'
              }`}
            >
              {CATEGORY_LABELS[cat]}
            </button>
          ))}
        </div>

        {/* Product Grid */}
        {visibleProducts.length === 0 ? (
          <div className="mt-8 rounded-2xl border border-neutral-200 bg-white p-12 text-center">
            <p className="text-base font-semibold text-neutral-800">
              Nenhum corte disponível neste filtro.
            </p>
            <p className="mt-1 text-sm text-neutral-500">
              Tente limpar a busca ou selecione outra categoria.
            </p>
          </div>
        ) : (
          <div className="mt-6 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {visibleProducts.map((product) => {
              const draftQty = getDraftQty(product);
              const step = product.unit === 'kg' ? 0.25 : 1;
              const outOfStock = product.stock <= 0;
              const isLow = product.stock > 0 && product.stock <= product.minStock;

              return (
                <article
                  key={product.id}
                  className="flex flex-col overflow-hidden rounded-xl border border-neutral-200 bg-white transition-transform duration-150 hover:-translate-y-0.5 hover:shadow-md"
                >
                  <div className="aspect-[4/3] w-full overflow-hidden bg-neutral-100">
                    <ProductImage
                      src={product.imageUrl}
                      alt={product.name}
                      category={product.category}
                    />
                  </div>

                  <div className="flex flex-1 flex-col justify-between p-5">
                    <div>
                      <div className="flex items-center gap-2 text-xs text-neutral-500">
                        <span className="font-medium text-red-800">
                          {CATEGORY_LABELS[product.category]}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="tabular-nums">
                          {outOfStock
                            ? 'Esgotado'
                            : isLow
                            ? `Últimos ${formatQuantity(product.stock, product.unit)}`
                            : `Disponível: ${formatQuantity(product.stock, product.unit)}`}
                        </span>
                      </div>

                      <h3 className="mt-1.5 text-lg font-bold text-neutral-900">
                        {product.name}
                      </h3>
                      <p className="mt-1 text-sm text-neutral-600 line-clamp-2">
                        {product.description || 'Corte fresco selecionado no balcão.'}
                      </p>
                    </div>

                    <div className="mt-5 pt-4 border-t border-neutral-100">
                      <div className="flex items-baseline justify-between">
                        <div className="font-mono-num text-xl font-bold text-neutral-900">
                          {formatBRL(product.price)}
                          <span className="text-xs font-sans font-medium text-neutral-500">
                            {' '}
                            / {product.unit}
                          </span>
                        </div>
                        <span className="text-xs font-medium text-neutral-500 font-mono-num">
                          Sub: {formatBRL(draftQty * product.price)}
                        </span>
                      </div>

                      <div className="mt-3 flex items-center gap-2">
                        <div className="flex items-center rounded-lg border border-neutral-300 bg-neutral-50">
                          <button
                            type="button"
                            disabled={outOfStock}
                            onClick={() => setDraftQty(product, draftQty - step)}
                            className="p-2 text-neutral-700 hover:text-red-700 disabled:opacity-40"
                            aria-label="Diminuir quantidade"
                          >
                            <Minus className="h-3.5 w-3.5" />
                          </button>
                          <span className="w-16 text-center text-xs font-semibold text-neutral-900 font-mono-num">
                            {product.unit === 'kg' ? `${draftQty.toFixed(2)}kg` : `${draftQty}un`}
                          </span>
                          <button
                            type="button"
                            disabled={outOfStock}
                            onClick={() => setDraftQty(product, draftQty + step)}
                            className="p-2 text-neutral-700 hover:text-red-700 disabled:opacity-40"
                            aria-label="Aumentar quantidade"
                          >
                            <Plus className="h-3.5 w-3.5" />
                          </button>
                        </div>

                        <button
                          type="button"
                          disabled={outOfStock}
                          onClick={() => addToCart(product)}
                          className="flex-1 rounded-lg bg-red-700 px-3 py-2 text-xs font-semibold text-white hover:bg-red-800 disabled:bg-neutral-300 disabled:text-neutral-500 transition-colors whitespace-nowrap"
                        >
                          {outOfStock ? 'Indisponível' : 'Adicionar'}
                        </button>
                      </div>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* Shopping Bag Floating Action on Mobile */}
      {totalItems > 0 && !bagOpen && (
        <div className="fixed bottom-4 right-4 z-40 sm:hidden">
          <button
            type="button"
            onClick={() => setBagOpen(true)}
            className="flex items-center gap-2 rounded-xl bg-red-700 px-4 py-3 text-sm font-bold text-white shadow-xl"
          >
            <ShoppingBag className="h-4 w-4" />
            <span>Sacola ({totalItems})</span>
            <span className="font-mono-num">· {formatBRL(total)}</span>
          </button>
        </div>
      )}

      {/* Slide-over Sacola / Checkout Drawer */}
      {bagOpen && (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/50">
          <div className="flex h-full w-full max-w-lg flex-col bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-neutral-200 px-6 py-4">
              <div>
                <h2 className="text-lg font-bold text-neutral-900">
                  Sua Sacola de Cortes
                </h2>
                <p className="text-xs text-neutral-500">
                  {totalItems} {totalItems === 1 ? 'corte selecionado' : 'cortes selecionados'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setBagOpen(false);
                  setCompletedOrder(null);
                }}
                className="rounded-lg p-2 text-neutral-500 hover:bg-neutral-100"
                aria-label="Fechar sacola"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto px-6 py-5 space-y-5">
              {completedOrder ? (
                <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-6">
                  <div className="flex items-center gap-2 text-emerald-800">
                    <Check className="h-5 w-5" />
                    <h3 className="text-base font-bold">
                      Pedido #{completedOrder.orderNumber} pronto para envio!
                    </h3>
                  </div>
                  <p className="mt-2 text-sm text-neutral-700">
                    Valor total: <strong className="font-mono-num">{formatBRL(completedOrder.total)}</strong>
                  </p>

                  {completedOrder.paymentMethod === 'pix' && config.pixKey && (
                    <div className="mt-4 rounded-lg border border-neutral-200 bg-white p-4">
                      <p className="text-xs font-semibold text-neutral-500">
                        Chave Pix ({config.pixKeyType.toUpperCase()}) — {config.pixReceiverName}
                      </p>
                      <div className="mt-1.5 flex items-center justify-between gap-2">
                        <code className="text-xs font-mono-num font-bold text-neutral-900 break-all">
                          {config.pixKey}
                        </code>
                        <button
                          type="button"
                          onClick={handleCopyPix}
                          className="inline-flex items-center gap-1 rounded-md border border-neutral-300 px-2.5 py-1 text-xs font-semibold text-neutral-700 hover:bg-neutral-50 shrink-0"
                        >
                          {copiedPix ? <Check className="h-3.5 w-3.5 text-emerald-700" /> : <Copy className="h-3.5 w-3.5" />}
                          {copiedPix ? 'Copiado' : 'Copiar'}
                        </button>
                      </div>
                    </div>
                  )}

                  <div className="mt-5 flex flex-col gap-2.5">
                    <a
                      href={completedOrder.whatsappUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-emerald-700 px-4 py-3 text-sm font-bold text-white hover:bg-emerald-800 transition-colors"
                    >
                      <MessageCircle className="h-4 w-4" />
                      1. Enviar Pedido no WhatsApp
                    </a>
                    {completedOrder.paymentMethod === 'pix' && (
                      <a
                        href={completedOrder.receiptUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={() => {
                          if (completedOrder.orderId) {
                            markOrderReceiptSent(completedOrder.orderId).catch(() => {});
                          }
                        }}
                        className="inline-flex w-full items-center justify-center gap-2 rounded-lg border border-emerald-700 bg-white px-4 py-2.5 text-sm font-semibold text-emerald-800 hover:bg-emerald-50 transition-colors"
                      >
                        <MessageCircle className="h-4 w-4" />
                        2. Enviar Comprovante Pix via WhatsApp
                      </a>
                    )}
                  </div>
                </div>
              ) : cart.length === 0 ? (
                <div className="py-16 text-center">
                  <ShoppingBag className="mx-auto h-10 w-10 text-neutral-300" />
                  <p className="mt-3 text-sm font-semibold text-neutral-700">
                    Sua sacola está vazia.
                  </p>
                  <p className="mt-1 text-xs text-neutral-500">
                    Adicione os cortes desejados na vitrine para fechar seu pedido.
                  </p>
                </div>
              ) : (
                <>
                  {/* Items */}
                  <div className="divide-y divide-neutral-100 rounded-xl border border-neutral-200 bg-neutral-50/40 px-4">
                    {cart.map((item) => {
                      const step = item.product.unit === 'kg' ? 0.25 : 1;
                      return (
                        <div key={item.product.id} className="flex items-center justify-between gap-3 py-3.5">
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-sm font-bold text-neutral-900">
                              {item.product.name}
                            </p>
                            <p className="text-xs text-neutral-500 font-mono-num">
                              {formatBRL(item.product.price)}/{item.product.unit} ·{' '}
                              <strong className="text-neutral-800">
                                {formatBRL(item.quantity * item.product.price)}
                              </strong>
                            </p>
                          </div>

                          <div className="flex items-center gap-2">
                            <div className="flex items-center rounded-lg border border-neutral-300 bg-white">
                              <button
                                type="button"
                                onClick={() => updateCartItemQty(item.product.id, -step)}
                                className="p-1.5 text-neutral-600 hover:text-red-700"
                              >
                                <Minus className="h-3.5 w-3.5" />
                              </button>
                              <span className="w-14 text-center text-xs font-semibold font-mono-num">
                                {item.product.unit === 'kg'
                                  ? `${item.quantity.toFixed(2)}kg`
                                  : `${item.quantity}un`}
                              </span>
                              <button
                                type="button"
                                onClick={() => updateCartItemQty(item.product.id, step)}
                                className="p-1.5 text-neutral-600 hover:text-red-700"
                              >
                                <Plus className="h-3.5 w-3.5" />
                              </button>
                            </div>
                            <button
                              type="button"
                              onClick={() => removeCartItem(item.product.id)}
                              className="p-1.5 text-neutral-400 hover:text-red-700"
                              aria-label="Remover item"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* Checkout Form */}
                  <form id="checkout-form" onSubmit={handleCheckout} className="space-y-4">
                    {!user && (
                      <div className="rounded-lg border border-neutral-200 bg-neutral-50 p-3 flex items-center justify-between gap-3">
                        <p className="text-xs text-neutral-600">
                          Entre com Google para salvar seu histórico e acompanhar o preparo em tempo real.
                        </p>
                        <button
                          type="button"
                          onClick={onSignIn}
                          className="rounded-md bg-neutral-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-neutral-800 whitespace-nowrap shrink-0"
                        >
                          Entrar Google
                        </button>
                      </div>
                    )}

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-semibold text-neutral-700 mb-1">
                          Seu Nome *
                        </label>
                        <input
                          type="text"
                          required
                          value={customerName}
                          onChange={(e) => setCustomerName(e.target.value)}
                          placeholder="Ex: João Silva"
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
                          value={customerPhone}
                          onChange={(e) => setCustomerPhone(e.target.value)}
                          placeholder="11999998888"
                          className="w-full rounded-lg border border-neutral-300 px-3 py-2 text-sm focus:border-red-700 focus:outline-none"
                        />
                      </div>
                    </div>

                    <div>
                      <span className="block text-xs font-semibold text-neutral-700 mb-1.5">
                        Recebimento
                      </span>
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() => setDeliveryType('entrega')}
                          className={`rounded-lg border px-3 py-2 text-xs font-semibold transition-colors ${
                            deliveryType === 'entrega'
                              ? 'border-red-700 bg-red-50 text-red-900'
                              : 'border-neutral-200 text-neutral-700'
                          }`}
                        >
                          Entrega ({deliveryFee === 0 ? 'Grátis' : formatBRL(deliveryFee)})
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeliveryType('retirada')}
                          className={`rounded-lg border px-3 py-2 text-xs font-semibold transition-colors ${
                            deliveryType === 'retirada'
                              ? 'border-red-700 bg-red-50 text-red-900'
                              : 'border-neutral-200 text-neutral-700'
                          }`}
                        >
                          Retirar no Balcão (Grátis)
                        </button>
                      </div>
                    </div>

                    {deliveryType === 'entrega' && (
                      <div>
                        <label className="block text-xs font-semibold text-neutral-700 mb-1">
                          Endereço de Entrega *
                        </label>
                        <input
                          type="text"
                          required
                          value={address}
                          onChange={(e) => setAddress(e.target.value)}
                          placeholder="Rua, número, bairro e ponto de referência"
                          className="w-full rounded-lg border border-neutral-300 px-3 py-2 text-sm focus:border-red-700 focus:outline-none"
                        />
                      </div>
                    )}

                    <div>
                      <span className="block text-xs font-semibold text-neutral-700 mb-1.5">
                        Forma de Pagamento (sem taxa online)
                      </span>
                      <div className="grid grid-cols-3 gap-2">
                        {(['pix', 'dinheiro', 'cartao'] as StorePaymentMethod[]).map((method) => (
                          <button
                            key={method}
                            type="button"
                            onClick={() => setPaymentMethod(method)}
                            className={`rounded-lg border px-3 py-2 text-xs font-semibold transition-colors ${
                              paymentMethod === method
                                ? 'border-red-700 bg-red-50 text-red-900'
                                : 'border-neutral-200 text-neutral-700'
                            }`}
                          >
                            {method === 'pix' ? 'Pix' : method === 'dinheiro' ? 'Dinheiro' : 'Cartão'}
                          </button>
                        ))}
                      </div>
                    </div>

                    {paymentMethod === 'pix' && config.pixKey && (
                      <div className="rounded-lg border border-red-200 bg-red-50/60 p-3.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-red-900">
                            Chave Pix ({config.pixKeyType.toUpperCase()})
                          </span>
                          <button
                            type="button"
                            onClick={handleCopyPix}
                            className="inline-flex items-center gap-1 text-xs font-semibold text-red-800 hover:underline"
                          >
                            {copiedPix ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                            {copiedPix ? 'Copiada!' : 'Copiar chave'}
                          </button>
                        </div>
                        <p className="mt-1 text-xs font-mono-num font-bold text-neutral-900 break-all">
                          {config.pixKey}
                        </p>
                        <p className="mt-1 text-[11px] text-neutral-600">
                          Ao finalizar, envie o comprovante diretamente pelo WhatsApp.
                        </p>
                      </div>
                    )}

                    <div>
                      <label className="block text-xs font-semibold text-neutral-700 mb-1">
                        Observações de corte / troco
                      </label>
                      <input
                        type="text"
                        value={notes}
                        onChange={(e) => setNotes(e.target.value)}
                        placeholder="Ex: Bife cortado fino, troco para R$ 100"
                        className="w-full rounded-lg border border-neutral-300 px-3 py-2 text-sm focus:border-red-700 focus:outline-none"
                      />
                    </div>

                    {formError && (
                      <p className="text-xs font-semibold text-red-700">{formError}</p>
                    )}
                  </form>
                </>
              )}
            </div>

            {!completedOrder && cart.length > 0 && (
              <div className="border-t border-neutral-200 bg-neutral-50 px-6 py-4">
                <div className="space-y-1 text-sm">
                  <div className="flex justify-between text-neutral-600">
                    <span>Subtotal</span>
                    <span className="font-mono-num">{formatBRL(subtotal)}</span>
                  </div>
                  <div className="flex justify-between text-neutral-600">
                    <span>Entrega</span>
                    <span className="font-mono-num">
                      {deliveryFee === 0 ? 'Grátis' : formatBRL(deliveryFee)}
                    </span>
                  </div>
                  <div className="flex justify-between pt-1.5 text-base font-bold text-neutral-900">
                    <span>Total</span>
                    <span className="font-mono-num text-red-800">{formatBRL(total)}</span>
                  </div>
                </div>
                <button
                  type="submit"
                  form="checkout-form"
                  disabled={submitting}
                  className="mt-4 flex w-full items-center justify-center gap-2 rounded-lg bg-red-700 px-4 py-3 text-sm font-bold text-white hover:bg-red-800 disabled:opacity-60 transition-colors"
                >
                  <MessageCircle className="h-4 w-4" />
                  {submitting ? 'Registrando pedido...' : 'Finalizar e Enviar no WhatsApp'}
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Customer My Orders Modal */}
      {ordersOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-2xl max-h-[85vh] flex flex-col">
            <div className="flex items-center justify-between border-b border-neutral-200 pb-3">
              <h3 className="text-lg font-bold text-neutral-900">Meus Pedidos Online</h3>
              <button
                type="button"
                onClick={() => setOrdersOpen(false)}
                className="rounded-lg p-1.5 text-neutral-500 hover:bg-neutral-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="mt-4 flex-1 overflow-y-auto space-y-3">
              {myOrders.map((o) => (
                <div key={o.id} className="rounded-xl border border-neutral-200 p-4">
                  <div className="flex items-center justify-between">
                    <span className="font-mono-num text-sm font-bold text-neutral-900">
                      Pedido #{o.orderNumber}
                    </span>
                    <span className="text-xs font-semibold text-red-800">
                      {ORDER_STATUS_LABELS[o.status]}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-neutral-600">{o.itemsSummary}</p>
                  <div className="mt-2 flex items-center justify-between text-xs text-neutral-500">
                    <span>Pagamento: {o.paymentMethod.toUpperCase()}</span>
                    <span className="font-mono-num font-bold text-neutral-900">
                      {formatBRL(o.total)}
                    </span>
                  </div>
                  {o.paymentMethod === 'pix' && !o.receiptSentViaWhatsApp && o.status === 'pending' && (
                    <a
                      href={buildWhatsAppReceiptUrl({
                        orderNumber: o.orderNumber,
                        total: o.total,
                        config,
                      })}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={() => markOrderReceiptSent(o.id).catch(() => {})}
                      className="mt-3 inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 hover:underline"
                    >
                      <MessageCircle className="h-3.5 w-3.5" />
                      Enviar Comprovante Pix no WhatsApp
                    </a>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
