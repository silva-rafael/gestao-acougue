import { CartItem, DeliveryType, Fiado, StoreConfig, StorePaymentMethod } from '../types/butcher';

export function formatBRL(value: number): string {
  const safe = Number.isFinite(value) ? value : 0;
  return safe.toLocaleString('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  });
}

export function formatQuantity(qty: number, unit: 'kg' | 'un'): string {
  if (unit === 'kg') {
    return `${qty.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 3 })} kg`;
  }
  return `${Math.round(qty)} un`;
}

export function normalizePhoneDigits(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('55') && digits.length >= 12) return digits;
  if (digits.length === 10 || digits.length === 11) return `55${digits}`;
  return digits;
}

export function formatPhoneDisplay(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  const local = digits.startsWith('55') && digits.length > 11 ? digits.slice(2) : digits;
  if (local.length === 11) {
    return `(${local.slice(0, 2)}) ${local.slice(2, 7)}-${local.slice(7)}`;
  }
  if (local.length === 10) {
    return `(${local.slice(0, 2)}) ${local.slice(2, 6)}-${local.slice(6)}`;
  }
  return phone;
}

export function getTodayDateKey(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function formatDateBR(dateKey: string): string {
  if (!dateKey || !/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) return dateKey || '-';
  const [y, m, d] = dateKey.split('-');
  return `${d}/${m}/${y}`;
}

export function getFiadoDueState(fiado: Fiado, todayKey = getTodayDateKey()): 'paid' | 'overdue' | 'due_today' | 'upcoming' {
  if (fiado.status === 'paid' || fiado.remainingAmount <= 0.009) return 'paid';
  if (fiado.dueDate < todayKey) return 'overdue';
  if (fiado.dueDate === todayKey) return 'due_today';
  return 'upcoming';
}

export function sanitizeId(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9_\-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
}

export function buildWhatsAppFiadoReminderUrl(
  fiado: Fiado,
  config: StoreConfig
): string {
  const phone = normalizePhoneDigits(fiado.customerPhone);
  const dueState = getFiadoDueState(fiado);
  const statusLine =
    dueState === 'overdue'
      ? `consta em aberto com vencimento em *${formatDateBR(fiado.dueDate)}* (em atraso).`
      : dueState === 'due_today'
      ? `vence *hoje (${formatDateBR(fiado.dueDate)})*.`
      : `tem vencimento previsto para *${formatDateBR(fiado.dueDate)}*.`;

  const pixInfo = config.pixKey
    ? `\n\nSe preferir pagar via *Pix*:\nChave (${config.pixKeyType.toUpperCase()}): ${config.pixKey}\nFavorecido: ${config.pixReceiverName || config.shopName}\nPor favor, envie o comprovante por aqui após o pagamento.`
    : '';

  const message =
    `Olá, ${fiado.customerName}! Tudo bem?\n` +
    `Aqui é do *${config.shopName}*.\n\n` +
    `Estamos entrando em contato para lembrar do seu fiado (${fiado.description}) no valor pendente de *${formatBRL(fiado.remainingAmount)}*, que ${statusLine}` +
    pixInfo +
    `\n\nQualquer dúvida, estamos à disposição!`;

  return `https://wa.me/${phone}?text=${encodeURIComponent(message)}`;
}

export function buildWhatsAppOrderUrl(params: {
  orderNumber: string;
  customerName: string;
  customerPhone: string;
  deliveryType: DeliveryType;
  address: string;
  paymentMethod: StorePaymentMethod;
  notes: string;
  items: CartItem[];
  subtotal: number;
  deliveryFee: number;
  total: number;
  config: StoreConfig;
}): string {
  const shopPhone = normalizePhoneDigits(params.config.whatsappNumber);
  const lines = params.items
    .map(
      (item) =>
        `• ${item.product.name} (${formatQuantity(item.quantity, item.product.unit)}) — ${formatBRL(
          item.quantity * item.product.price
        )}`
    )
    .join('\n');

  const paymentLabel =
    params.paymentMethod === 'pix'
      ? 'Pix (vou enviar o comprovante)'
      : params.paymentMethod === 'dinheiro'
      ? 'Dinheiro'
      : 'Cartão na entrega/retirada';

  const deliveryLine =
    params.deliveryType === 'entrega'
      ? `Entrega no endereço: ${params.address}`
      : 'Retirada no balcão';

  const pixSection =
    params.paymentMethod === 'pix' && params.config.pixKey
      ? `\n\n*Dados Pix:*\nChave: ${params.config.pixKey}\nFavorecido: ${params.config.pixReceiverName || params.config.shopName}\n_(Anexando o comprovante abaixo)_`
      : '';

  const message =
    `*Novo Pedido — ${params.config.shopName}*\n` +
    `Pedido: *#${params.orderNumber}*\n` +
    `Cliente: ${params.customerName}\n` +
    `WhatsApp: ${formatPhoneDisplay(params.customerPhone)}\n` +
    `${deliveryLine}\n` +
    `Pagamento: *${paymentLabel}*\n\n` +
    `*Itens do Pedido:*\n${lines}\n\n` +
    `Subtotal: ${formatBRL(params.subtotal)}\n` +
    (params.deliveryFee > 0 ? `Taxa de entrega: ${formatBRL(params.deliveryFee)}\n` : '') +
    `*Total: ${formatBRL(params.total)}*` +
    (params.notes ? `\nObs: ${params.notes}` : '') +
    pixSection;

  return `https://wa.me/${shopPhone}?text=${encodeURIComponent(message)}`;
}

export function buildWhatsAppReceiptUrl(params: {
  orderNumber: string;
  total: number;
  config: StoreConfig;
}): string {
  const shopPhone = normalizePhoneDigits(params.config.whatsappNumber);
  const message =
    `Olá, ${params.config.shopName}! Segue o comprovante de pagamento Pix do pedido *#${params.orderNumber}* no valor de *${formatBRL(
      params.total
    )}*.`;
  return `https://wa.me/${shopPhone}?text=${encodeURIComponent(message)}`;
}

export function buildWhatsAppOrderStatusUrl(
  customerPhone: string,
  customerName: string,
  orderNumber: string,
  statusText: string,
  shopName: string
): string {
  const phone = normalizePhoneDigits(customerPhone);
  const message = `Olá, ${customerName}! Aqui é do *${shopName}*. Seu pedido *#${orderNumber}* está com status: *${statusText}*.`;
  return `https://wa.me/${phone}?text=${encodeURIComponent(message)}`;
}
