export type ProductCategory = 'bovinos' | 'suinos' | 'aves' | 'linguicas' | 'kits';
export type ProductUnit = 'kg' | 'un';
export type PaymentMethod = 'pix' | 'dinheiro' | 'cartao' | 'fiado';
export type StorePaymentMethod = 'pix' | 'dinheiro' | 'cartao';
export type DeliveryType = 'entrega' | 'retirada';
export type FiadoStatus = 'pending' | 'partial' | 'paid';
export type OrderStatus = 'pending' | 'confirmed' | 'preparing' | 'ready' | 'completed' | 'cancelled';
export type StaffRole = 'admin' | 'manager' | 'cashier' | 'customer' | 'guest';

export const VALIDATION_LIMITS = {
  idPattern: /^[a-zA-Z0-9_\-]+$/,
  skuPattern: /^[a-zA-Z0-9_\-]+$/,
  phonePattern: /^[0-9]{8,20}$/,
  datePattern: /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/,
  nameMin: 2,
  nameMax: 80,
  skuMax: 24,
  descriptionMax: 300,
  imageUrlMax: 500,
  addressMax: 200,
  notesMax: 300,
  summaryMax: 500,
  pixKeyMax: 120,
} as const;

export const CATEGORY_LABELS: Record<ProductCategory, string> = {
  bovinos: 'Bovinos',
  suinos: 'Suínos',
  aves: 'Aves',
  linguicas: 'Linguiças & Artesanais',
  kits: 'Kits Churrasco',
};

export const PAYMENT_LABELS: Record<PaymentMethod, string> = {
  pix: 'Pix',
  dinheiro: 'Dinheiro',
  cartao: 'Cartão',
  fiado: 'Fiado',
};

export const ORDER_STATUS_LABELS: Record<OrderStatus, string> = {
  pending: 'Pendente',
  confirmed: 'Confirmado',
  preparing: 'Em Preparo',
  ready: 'Pronto / Entrega',
  completed: 'Concluído',
  cancelled: 'Cancelado',
};

export interface Product {
  id: string;
  name: string;
  sku: string;
  category: ProductCategory;
  unit: ProductUnit;
  price: number;
  stock: number;
  minStock: number;
  description: string;
  imageUrl: string;
  active: boolean;
  featured: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ProductCost {
  productId: string;
  costPrice: number;
  supplier: string;
  updatedAt?: unknown;
}

export interface StoreConfig {
  shopName: string;
  whatsappNumber: string;
  pixKey: string;
  pixKeyType: 'cpf' | 'cnpj' | 'email' | 'phone' | 'random';
  pixReceiverName: string;
  address: string;
  openingHours: string;
  deliveryFee: number;
  freeDeliveryMin: number;
  updatedAt?: unknown;
}

export interface Customer {
  id: string;
  name: string;
  phone: string;
  address: string;
  notes: string;
  totalSpent: number;
  totalPurchases: number;
  openFiadoTotal: number;
  lastPurchaseDate: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface CartItem {
  product: Product;
  quantity: number; // kg or units
}

export interface Sale {
  id: string;
  saleNumber: string;
  dateKey: string;
  channel: 'balcao' | 'online';
  paymentMethod: PaymentMethod;
  cashReceived: number;
  changeGiven: number;
  subtotal: number;
  discount: number;
  total: number;
  customerId: string;
  customerName: string;
  operatorUid: string;
  operatorName: string;
  itemCount: number;
  itemsSummary: string;
  createdAt?: unknown;
}

export interface SaleItem {
  id: string;
  saleId: string;
  productId: string;
  productName: string;
  unit: ProductUnit;
  quantity: number;
  unitPrice: number;
  lineTotal: number;
}

export interface Fiado {
  id: string;
  customerId: string;
  customerName: string;
  customerPhone: string;
  saleId: string;
  description: string;
  originalAmount: number;
  paidAmount: number;
  remainingAmount: number;
  dueDate: string; // YYYY-MM-DD
  status: FiadoStatus;
  lastReminderAt: string;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface OnlineOrder {
  id: string;
  orderNumber: string;
  customerUid: string;
  customerName: string;
  customerPhone: string;
  deliveryType: DeliveryType;
  address: string;
  paymentMethod: StorePaymentMethod;
  notes: string;
  itemCount: number;
  itemsSummary: string;
  subtotal: number;
  deliveryFee: number;
  total: number;
  status: OrderStatus;
  stockDeducted: boolean;
  receiptSentViaWhatsApp: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface OnlineOrderItem {
  id: string;
  orderId: string;
  productId: string;
  productName: string;
  unit: ProductUnit;
  quantity: number;
  unitPrice: number;
  lineTotal: number;
}

export interface StockMovement {
  id: string;
  productId: string;
  productName: string;
  type: 'entrada' | 'venda' | 'ajuste' | 'perda';
  quantityDelta: number;
  note: string;
  operatorUid: string;
  operatorName: string;
  createdAt?: unknown;
}

export interface StaffMember {
  uid: string;
  name: string;
  email: string;
  role: 'manager' | 'cashier';
  active: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}
