import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  MessageCircle,
  PackageCheck,
  Truck,
  XCircle,
} from 'lucide-react';
import {
  OnlineOrder,
  ORDER_STATUS_LABELS,
  OrderStatus,
  Product,
  StoreConfig,
} from '../types/butcher';
import {
  buildWhatsAppOrderStatusUrl,
  formatBRL,
  formatPhoneDisplay,
} from '../lib/format';
import { updateOnlineOrderStatus } from '../lib/butcherService';

interface OrdersManagerViewProps {
  orders: OnlineOrder[];
  products: Product[];
  config: StoreConfig;
  operatorUid: string;
  operatorName: string;
}

export const OrdersManagerView: React.FC<OrdersManagerViewProps> = ({
  orders,
  products,
  config,
  operatorUid,
  operatorName,
}) => {
  const [statusFilter, setStatusFilter] = useState<'active' | 'completed' | 'all'>('active');
  const [busyId, setBusyId] = useState<string | null>(null);

  const filtered = useMemo(() => {
    return orders.filter((o) => {
      if (statusFilter === 'active') return o.status !== 'completed' && o.status !== 'cancelled';
      if (statusFilter === 'completed') return o.status === 'completed' || o.status === 'cancelled';
      return true;
    });
  }, [orders, statusFilter]);

  const handleStatus = async (order: OnlineOrder, nextStatus: OrderStatus) => {
    setBusyId(order.id);
    try {
      await updateOnlineOrderStatus({
        order,
        nextStatus,
        products,
        operatorUid,
        operatorName,
      });
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="mx-auto max-w-[1440px] px-4 sm:px-6 py-6 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-neutral-900">Pedidos da Vitrine Digital</h1>
          <p className="text-sm text-neutral-500">
            Confirme pedidos online para baixar o estoque automaticamente e atualizar o faturamento.
          </p>
        </div>

        <div className="flex items-center gap-1.5">
          {(
            [
              { id: 'active', label: 'Em Andamento' },
              { id: 'completed', label: 'Finalizados' },
              { id: 'all', label: 'Todos' },
            ] as const
          ).map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setStatusFilter(f.id)}
              className={`rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors ${
                statusFilter === f.id
                  ? 'bg-red-700 text-white'
                  : 'bg-white border border-neutral-200 text-neutral-700 hover:bg-neutral-50'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-xl border border-neutral-200 bg-white p-12 text-center">
          <PackageCheck className="mx-auto h-10 w-10 text-neutral-300" />
          <p className="mt-3 text-sm font-semibold text-neutral-700">
            Nenhum pedido online neste filtro.
          </p>
          <p className="mt-1 text-xs text-neutral-500">
            Pedidos enviados por clientes autenticados na Vitrine Digital aparecem aqui em tempo real.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {filtered.map((order) => {
            const isTerminal = order.status === 'completed' || order.status === 'cancelled';
            return (
              <div
                key={order.id}
                className="rounded-xl border border-neutral-200 bg-white p-5 flex flex-col justify-between gap-4"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="font-mono-num text-base font-extrabold text-neutral-900">
                        #{order.orderNumber}
                      </span>
                      <span className="text-xs text-neutral-500">·</span>
                      <span className="text-xs font-semibold text-red-800">
                        {ORDER_STATUS_LABELS[order.status]}
                      </span>
                    </div>
                    <span className="font-mono-num text-base font-extrabold text-neutral-900">
                      {formatBRL(order.total)}
                    </span>
                  </div>

                  <p className="mt-2 text-sm font-bold text-neutral-900">
                    {order.customerName} ·{' '}
                    <span className="font-mono-num font-normal text-neutral-600">
                      {formatPhoneDisplay(order.customerPhone)}
                    </span>
                  </p>
                  <p className="mt-1 text-xs text-neutral-600">
                    {order.deliveryType === 'entrega' ? `Entrega: ${order.address}` : 'Retirada no Balcão'} ·{' '}
                    Pagamento: <strong>{order.paymentMethod.toUpperCase()}</strong>
                    {order.stockDeducted ? ' · Estoque baixado' : ' · Aguardando baixa de estoque'}
                  </p>
                  <div className="mt-3 rounded-lg bg-neutral-50 border border-neutral-100 p-3 text-xs text-neutral-700">
                    {order.itemsSummary}
                    {order.notes && (
                      <p className="mt-1 text-neutral-500">Obs: {order.notes}</p>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-neutral-100 pt-3">
                  <a
                    href={buildWhatsAppOrderStatusUrl(
                      order.customerPhone,
                      order.customerName,
                      order.orderNumber,
                      ORDER_STATUS_LABELS[order.status],
                      config.shopName
                    )}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-bold text-emerald-800 hover:bg-emerald-100"
                  >
                    <MessageCircle className="h-3.5 w-3.5" />
                    Avisar WhatsApp
                  </a>

                  {!isTerminal && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      {order.status === 'pending' && (
                        <button
                          type="button"
                          disabled={busyId === order.id}
                          onClick={() => handleStatus(order, 'confirmed')}
                          className="inline-flex items-center gap-1 rounded-lg bg-red-700 px-3 py-1.5 text-xs font-bold text-white hover:bg-red-800 disabled:opacity-50"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          Confirmar &amp; Baixar Estoque
                        </button>
                      )}
                      {order.status === 'confirmed' && (
                        <button
                          type="button"
                          disabled={busyId === order.id}
                          onClick={() => handleStatus(order, 'preparing')}
                          className="inline-flex items-center gap-1 rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-amber-700"
                        >
                          <Clock className="h-3.5 w-3.5" />
                          Em Preparo
                        </button>
                      )}
                      {order.status === 'preparing' && (
                        <button
                          type="button"
                          disabled={busyId === order.id}
                          onClick={() => handleStatus(order, 'ready')}
                          className="inline-flex items-center gap-1 rounded-lg bg-neutral-900 px-3 py-1.5 text-xs font-bold text-white hover:bg-neutral-800"
                        >
                          <Truck className="h-3.5 w-3.5" />
                          Pronto / Entrega
                        </button>
                      )}
                      {order.status === 'ready' && (
                        <button
                          type="button"
                          disabled={busyId === order.id}
                          onClick={() => handleStatus(order, 'completed')}
                          className="inline-flex items-center gap-1 rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-800"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          Concluir Pedido
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={busyId === order.id}
                        onClick={() => handleStatus(order, 'cancelled')}
                        className="inline-flex items-center gap-1 rounded-lg border border-neutral-300 px-2.5 py-1.5 text-xs font-semibold text-neutral-600 hover:text-red-700"
                      >
                        <XCircle className="h-3.5 w-3.5" />
                        Cancelar
                      </button>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
