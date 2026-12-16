import {
  collection,
  doc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  writeBatch,
  updateDoc,
  deleteDoc,
} from 'firebase/firestore';
import {
  db,
  handleFirestoreError,
  OperationType,
} from './firebase';
import {
  DEFAULT_STORE_CONFIG,
  INITIAL_BUTCHER_PRODUCTS,
} from './catalogSeed';
import {
  getTodayDateKey,
  normalizePhoneDigits,
  sanitizeId,
} from './format';
import {
  CartItem,
  Customer,
  DeliveryType,
  Fiado,
  OnlineOrder,
  OnlineOrderItem,
  OrderStatus,
  PaymentMethod,
  Product,
  ProductCategory,
  ProductCost,
  ProductUnit,
  StaffMember,
  StoreConfig,
  StorePaymentMethod,
  VALIDATION_LIMITS,
} from '../types/butcher';

function makeDocId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}-${Date.now().toString(36)}-${rand}`;
}

export async function seedInitialCatalog(): Promise<void> {
  try {
    const batch = writeBatch(db);
    for (const item of INITIAL_BUTCHER_PRODUCTS) {
      const prodRef = doc(db, 'products', item.id);
      batch.set(prodRef, {
        name: item.name.slice(0, VALIDATION_LIMITS.nameMax),
        sku: item.sku.slice(0, VALIDATION_LIMITS.skuMax),
        category: item.category,
        unit: item.unit,
        price: item.price,
        stock: item.stock,
        minStock: item.minStock,
        description: item.description.slice(0, VALIDATION_LIMITS.descriptionMax),
        imageUrl: item.imageUrl.slice(0, VALIDATION_LIMITS.imageUrlMax),
        active: item.active,
        featured: item.featured,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      const costRef = doc(db, 'productCosts', item.id);
      batch.set(costRef, {
        productId: item.id,
        costPrice: item.costPrice,
        supplier: item.supplier.slice(0, 80),
        updatedAt: serverTimestamp(),
      });
    }

    const configRef = doc(db, 'storeConfig', 'main');
    batch.set(configRef, {
      ...DEFAULT_STORE_CONFIG,
      updatedAt: serverTimestamp(),
    });

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'products');
  }
}

export async function saveProduct(params: {
  id?: string;
  name: string;
  sku: string;
  category: ProductCategory;
  unit: ProductUnit;
  price: number;
  costPrice: number;
  supplier: string;
  stock: number;
  minStock: number;
  description: string;
  imageUrl: string;
  active: boolean;
  featured: boolean;
  isNew: boolean;
}): Promise<string> {
  const id = params.id || sanitizeId(params.sku || params.name) || makeDocId('prod');
  const cleanSku = (params.sku.trim().replace(/[^a-zA-Z0-9_\-]/g, '') || id).slice(0, 24);
  try {
    const batch = writeBatch(db);
    const prodRef = doc(db, 'products', id);
    if (params.isNew) {
      batch.set(prodRef, {
        name: params.name.trim().slice(0, VALIDATION_LIMITS.nameMax),
        sku: cleanSku,
        category: params.category,
        unit: params.unit,
        price: Math.max(0.01, Number(params.price.toFixed(2))),
        stock: Math.max(0, Number(params.stock.toFixed(3))),
        minStock: Math.max(0, Number(params.minStock.toFixed(3))),
        description: params.description.trim().slice(0, VALIDATION_LIMITS.descriptionMax),
        imageUrl: params.imageUrl.trim().slice(0, VALIDATION_LIMITS.imageUrlMax),
        active: params.active,
        featured: params.featured,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      batch.update(prodRef, {
        name: params.name.trim().slice(0, VALIDATION_LIMITS.nameMax),
        sku: cleanSku,
        category: params.category,
        unit: params.unit,
        price: Math.max(0.01, Number(params.price.toFixed(2))),
        stock: Math.max(0, Number(params.stock.toFixed(3))),
        minStock: Math.max(0, Number(params.minStock.toFixed(3))),
        description: params.description.trim().slice(0, VALIDATION_LIMITS.descriptionMax),
        imageUrl: params.imageUrl.trim().slice(0, VALIDATION_LIMITS.imageUrlMax),
        active: params.active,
        featured: params.featured,
        updatedAt: serverTimestamp(),
      });
    }

    const costRef = doc(db, 'productCosts', id);
    batch.set(costRef, {
      productId: id,
      costPrice: Math.max(0, Number(params.costPrice.toFixed(2))),
      supplier: params.supplier.trim().slice(0, 80),
      updatedAt: serverTimestamp(),
    });

    await batch.commit();
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `products/${id}`);
  }
}

export async function removeProduct(productId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'products', productId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `products/${productId}`);
  }
}

export async function adjustProductStock(params: {
  product: Product;
  delta: number;
  type: 'entrada' | 'ajuste' | 'perda';
  note: string;
  operatorUid: string;
  operatorName: string;
}): Promise<void> {
  const { product, delta, type, note, operatorUid, operatorName } = params;
  const nextStock = Math.max(0, Number((product.stock + delta).toFixed(3)));
  const movId = makeDocId('mov');
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'products', product.id), {
      stock: nextStock,
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'stockMovements', movId), {
      productId: product.id,
      productName: product.name.slice(0, 80),
      type,
      quantityDelta: Number(delta.toFixed(3)),
      note: (note || `${type.toUpperCase()} manual`).slice(0, 200),
      operatorUid,
      operatorName: (operatorName || 'Operador').slice(0, 80),
      createdAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `products/${product.id}`);
  }
}

export async function saveCustomer(params: {
  id?: string;
  name: string;
  phone: string;
  address: string;
  notes: string;
  existing?: Customer;
}): Promise<string> {
  const id = params.id || makeDocId('cli');
  const cleanPhone = normalizePhoneDigits(params.phone);
  try {
    const ref = doc(db, 'customers', id);
    if (!params.existing) {
      const batch = writeBatch(db);
      batch.set(ref, {
        name: params.name.trim().slice(0, 80),
        phone: cleanPhone.slice(0, 20),
        address: params.address.trim().slice(0, 200),
        notes: params.notes.trim().slice(0, 300),
        totalSpent: 0,
        totalPurchases: 0,
        openFiadoTotal: 0,
        lastPurchaseDate: '',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await batch.commit();
    } else {
      await updateDoc(ref, {
        name: params.name.trim().slice(0, 80),
        phone: cleanPhone.slice(0, 20),
        address: params.address.trim().slice(0, 200),
        notes: params.notes.trim().slice(0, 300),
        updatedAt: serverTimestamp(),
      });
    }
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `customers/${id}`);
  }
}

export async function recordPosSale(params: {
  items: CartItem[];
  paymentMethod: PaymentMethod;
  discount: number;
  cashReceived: number;
  customer: Customer | null;
  fiadoDueDate: string;
  operatorUid: string;
  operatorName: string;
}): Promise<{ saleId: string; saleNumber: string; total: number }> {
  const saleId = makeDocId('venda');
  const saleNumber = `V${Date.now().toString().slice(-6)}`;
  const dateKey = getTodayDateKey();
  const subtotal = Number(
    params.items.reduce((sum, i) => sum + i.quantity * i.product.price, 0).toFixed(2)
  );
  const discount = Math.max(0, Math.min(subtotal, Number(params.discount.toFixed(2))));
  const total = Math.max(0, Number((subtotal - discount).toFixed(2)));
  const cashReceived =
    params.paymentMethod === 'dinheiro'
      ? Math.max(total, Number(params.cashReceived.toFixed(2)))
      : total;
  const changeGiven =
    params.paymentMethod === 'dinheiro'
      ? Math.max(0, Number((cashReceived - total).toFixed(2)))
      : 0;

  const summary = params.items
    .map((i) => `${i.product.name} (${i.quantity}${i.product.unit})`)
    .join(', ')
    .slice(0, 500);

  try {
    const batch = writeBatch(db);

    batch.set(doc(db, 'sales', saleId), {
      saleNumber,
      dateKey,
      channel: 'balcao',
      paymentMethod: params.paymentMethod,
      cashReceived,
      changeGiven,
      subtotal,
      discount,
      total,
      customerId: params.customer?.id || '',
      customerName: (params.customer?.name || 'Cliente Balcão').slice(0, 80),
      operatorUid: params.operatorUid,
      operatorName: (params.operatorName || 'Operador').slice(0, 80),
      itemCount: params.items.length,
      itemsSummary: summary || 'Venda balcão',
      createdAt: serverTimestamp(),
    });

    for (let idx = 0; idx < params.items.length; idx++) {
      const item = params.items[idx];
      const itemId = `item-${idx + 1}-${sanitizeId(item.product.id).slice(0, 20)}`;
      batch.set(doc(db, 'sales', saleId, 'items', itemId), {
        saleId,
        productId: item.product.id,
        productName: item.product.name.slice(0, 80),
        unit: item.product.unit,
        quantity: Number(item.quantity.toFixed(3)),
        unitPrice: Number(item.product.price.toFixed(2)),
        lineTotal: Number((item.quantity * item.product.price).toFixed(2)),
        createdAt: serverTimestamp(),
      });

      const nextStock = Math.max(
        0,
        Number((item.product.stock - item.quantity).toFixed(3))
      );
      batch.update(doc(db, 'products', item.product.id), {
        stock: nextStock,
        updatedAt: serverTimestamp(),
      });

      const movId = makeDocId(`mov${idx}`);
      batch.set(doc(db, 'stockMovements', movId), {
        productId: item.product.id,
        productName: item.product.name.slice(0, 80),
        type: 'venda',
        quantityDelta: Number((-item.quantity).toFixed(3)),
        note: `Venda ${saleNumber}`.slice(0, 200),
        operatorUid: params.operatorUid,
        operatorName: (params.operatorName || 'Operador').slice(0, 80),
        createdAt: serverTimestamp(),
      });
    }

    if (params.customer) {
      const nextOpenFiado =
        params.paymentMethod === 'fiado'
          ? Number((params.customer.openFiadoTotal + total).toFixed(2))
          : params.customer.openFiadoTotal;

      batch.update(doc(db, 'customers', params.customer.id), {
        totalSpent: Number((params.customer.totalSpent + total).toFixed(2)),
        totalPurchases: params.customer.totalPurchases + 1,
        openFiadoTotal: nextOpenFiado,
        lastPurchaseDate: dateKey,
        updatedAt: serverTimestamp(),
      });
    }

    if (params.paymentMethod === 'fiado' && params.customer) {
      const fiadoId = makeDocId('fiado');
      batch.set(doc(db, 'fiados', fiadoId), {
        customerId: params.customer.id,
        customerName: params.customer.name.slice(0, 80),
        customerPhone: normalizePhoneDigits(params.customer.phone).slice(0, 20),
        saleId,
        description: `Venda ${saleNumber}: ${summary}`.slice(0, 250),
        originalAmount: total,
        paidAmount: 0,
        remainingAmount: total,
        dueDate: params.fiadoDueDate || dateKey,
        status: 'pending',
        lastReminderAt: '',
        createdBy: params.operatorUid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    await batch.commit();
    return { saleId, saleNumber, total };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `sales/${saleId}`);
  }
}

export async function createManualFiado(params: {
  customerId: string;
  customerName: string;
  customerPhone: string;
  description: string;
  amount: number;
  dueDate: string;
  operatorUid: string;
  customerRecord?: Customer | null;
}): Promise<string> {
  const fiadoId = makeDocId('fiado');
  const cleanPhone = normalizePhoneDigits(params.customerPhone);
  const amount = Math.max(0.01, Number(params.amount.toFixed(2)));
  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'fiados', fiadoId), {
      customerId: params.customerId,
      customerName: params.customerName.trim().slice(0, 80),
      customerPhone: cleanPhone.slice(0, 20),
      saleId: '',
      description: params.description.trim().slice(0, 250),
      originalAmount: amount,
      paidAmount: 0,
      remainingAmount: amount,
      dueDate: params.dueDate,
      status: 'pending',
      lastReminderAt: '',
      createdBy: params.operatorUid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    if (params.customerRecord) {
      batch.update(doc(db, 'customers', params.customerRecord.id), {
        openFiadoTotal: Number((params.customerRecord.openFiadoTotal + amount).toFixed(2)),
        updatedAt: serverTimestamp(),
      });
    }

    await batch.commit();
    return fiadoId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `fiados/${fiadoId}`);
  }
}

export async function registerFiadoPayment(params: {
  fiado: Fiado;
  paymentAmount: number;
  customerRecord?: Customer | null;
}): Promise<void> {
  const { fiado, paymentAmount, customerRecord } = params;
  const applied = Math.min(fiado.remainingAmount, Math.max(0.01, Number(paymentAmount.toFixed(2))));
  const nextPaid = Number((fiado.paidAmount + applied).toFixed(2));
  const nextRemaining = Math.max(0, Number((fiado.originalAmount - nextPaid).toFixed(2)));
  const nextStatus = nextRemaining <= 0.009 ? 'paid' : 'partial';

  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'fiados', fiado.id), {
      paidAmount: nextPaid,
      remainingAmount: nextRemaining,
      status: nextStatus,
      updatedAt: serverTimestamp(),
    });

    if (customerRecord) {
      batch.update(doc(db, 'customers', customerRecord.id), {
        openFiadoTotal: Math.max(0, Number((customerRecord.openFiadoTotal - applied).toFixed(2))),
        updatedAt: serverTimestamp(),
      });
    }

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `fiados/${fiado.id}`);
  }
}

export async function markFiadoReminderSent(fiadoId: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'fiados', fiadoId), {
      lastReminderAt: new Date().toISOString().slice(0, 19),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `fiados/${fiadoId}`);
  }
}

export async function submitOnlineOrder(params: {
  customerUid: string;
  customerName: string;
  customerPhone: string;
  deliveryType: DeliveryType;
  address: string;
  paymentMethod: StorePaymentMethod;
  notes: string;
  items: CartItem[];
  deliveryFee: number;
}): Promise<{ orderId: string; orderNumber: string; total: number }> {
  const orderId = makeDocId('ped');
  const orderNumber = `P${Date.now().toString().slice(-6)}`;
  const subtotal = Number(
    params.items.reduce((sum, i) => sum + i.quantity * i.product.price, 0).toFixed(2)
  );
  const fee = params.deliveryType === 'entrega' ? Number(params.deliveryFee.toFixed(2)) : 0;
  const total = Number((subtotal + fee).toFixed(2));
  const summary = params.items
    .map((i) => `${i.product.name} (${i.quantity}${i.product.unit})`)
    .join(', ')
    .slice(0, 500);

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'onlineOrders', orderId), {
      orderNumber,
      customerUid: params.customerUid,
      customerName: params.customerName.trim().slice(0, 80),
      customerPhone: normalizePhoneDigits(params.customerPhone).slice(0, 20),
      deliveryType: params.deliveryType,
      address: params.address.trim().slice(0, 200),
      paymentMethod: params.paymentMethod,
      notes: params.notes.trim().slice(0, 300),
      itemCount: params.items.length,
      itemsSummary: summary || 'Pedido online',
      subtotal,
      deliveryFee: fee,
      total,
      status: 'pending',
      stockDeducted: false,
      receiptSentViaWhatsApp: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    for (let idx = 0; idx < params.items.length; idx++) {
      const item = params.items[idx];
      const itemId = `item-${idx + 1}-${sanitizeId(item.product.id).slice(0, 20)}`;
      batch.set(doc(db, 'onlineOrders', orderId, 'items', itemId), {
        orderId,
        productId: item.product.id,
        productName: item.product.name.slice(0, 80),
        unit: item.product.unit,
        quantity: Number(item.quantity.toFixed(3)),
        unitPrice: Number(item.product.price.toFixed(2)),
        lineTotal: Number((item.quantity * item.product.price).toFixed(2)),
      });
    }

    await batch.commit();
    return { orderId, orderNumber, total };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `onlineOrders/${orderId}`);
  }
}

export async function markOrderReceiptSent(orderId: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'onlineOrders', orderId), {
      receiptSentViaWhatsApp: true,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `onlineOrders/${orderId}`);
  }
}

export async function updateOnlineOrderStatus(params: {
  order: OnlineOrder;
  nextStatus: OrderStatus;
  products: Product[];
  operatorUid: string;
  operatorName: string;
}): Promise<void> {
  const { order, nextStatus, products, operatorUid, operatorName } = params;
  const shouldDeduct =
    !order.stockDeducted &&
    (nextStatus === 'confirmed' || nextStatus === 'preparing' || nextStatus === 'ready' || nextStatus === 'completed');

  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'onlineOrders', order.id), {
      status: nextStatus,
      stockDeducted: order.stockDeducted || shouldDeduct,
      updatedAt: serverTimestamp(),
    });

    if (shouldDeduct) {
      const itemsSnap = await getDocs(
        query(collection(db, 'onlineOrders', order.id, 'items'), limit(50))
      );
      const orderItems: OnlineOrderItem[] = itemsSnap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<OnlineOrderItem, 'id'>),
      }));

      const saleId = makeDocId('venda-on');
      const dateKey = getTodayDateKey();
      batch.set(doc(db, 'sales', saleId), {
        saleNumber: order.orderNumber,
        dateKey,
        channel: 'online',
        paymentMethod: order.paymentMethod,
        cashReceived: order.total,
        changeGiven: 0,
        subtotal: order.subtotal,
        discount: 0,
        total: order.total,
        customerId: order.customerUid,
        customerName: order.customerName.slice(0, 80),
        operatorUid,
        operatorName: (operatorName || 'Operador').slice(0, 80),
        itemCount: Math.max(1, orderItems.length || order.itemCount),
        itemsSummary: order.itemsSummary.slice(0, 500),
        createdAt: serverTimestamp(),
      });

      orderItems.forEach((item, idx) => {
        const prod = products.find((p) => p.id === item.productId);
        if (prod) {
          const nextStock = Math.max(0, Number((prod.stock - item.quantity).toFixed(3)));
          batch.update(doc(db, 'products', prod.id), {
            stock: nextStock,
            updatedAt: serverTimestamp(),
          });
        }
        batch.set(doc(db, 'sales', saleId, 'items', `item-${idx + 1}`), {
          saleId,
          productId: item.productId,
          productName: item.productName.slice(0, 80),
          unit: item.unit,
          quantity: item.quantity,
          unitPrice: item.unitPrice,
          lineTotal: item.lineTotal,
          createdAt: serverTimestamp(),
        });
        batch.set(doc(db, 'stockMovements', makeDocId(`movon${idx}`)), {
          productId: item.productId,
          productName: item.productName.slice(0, 80),
          type: 'venda',
          quantityDelta: Number((-item.quantity).toFixed(3)),
          note: `Pedido Online #${order.orderNumber}`.slice(0, 200),
          operatorUid,
          operatorName: (operatorName || 'Operador').slice(0, 80),
          createdAt: serverTimestamp(),
        });
      });
    }

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `onlineOrders/${order.id}`);
  }
}

export async function saveStoreConfig(config: StoreConfig): Promise<void> {
  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'storeConfig', 'main'), {
      shopName: config.shopName.trim().slice(0, 80),
      whatsappNumber: normalizePhoneDigits(config.whatsappNumber).slice(0, 20),
      pixKey: config.pixKey.trim().slice(0, 120),
      pixKeyType: config.pixKeyType,
      pixReceiverName: config.pixReceiverName.trim().slice(0, 80),
      address: config.address.trim().slice(0, 200),
      openingHours: config.openingHours.trim().slice(0, 120),
      deliveryFee: Math.max(0, Number(config.deliveryFee.toFixed(2))),
      freeDeliveryMin: Math.max(0, Number(config.freeDeliveryMin.toFixed(2))),
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'storeConfig/main');
  }
}

export async function saveStaffMember(member: {
  uid: string;
  name: string;
  email: string;
  role: 'manager' | 'cashier';
  active: boolean;
  isNew: boolean;
}): Promise<void> {
  const uid = member.uid.trim();
  try {
    const ref = doc(db, 'staff', uid);
    if (member.isNew) {
      const batch = writeBatch(db);
      batch.set(ref, {
        uid,
        name: member.name.trim().slice(0, 80),
        email: member.email.trim().slice(0, 120),
        role: member.role,
        active: member.active,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await batch.commit();
    } else {
      await updateDoc(ref, {
        name: member.name.trim().slice(0, 80),
        email: member.email.trim().slice(0, 120),
        role: member.role,
        active: member.active,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `staff/${uid}`);
  }
}

export async function removeStaffMember(uid: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'staff', uid));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `staff/${uid}`);
  }
}

export type { ProductCost, StaffMember };
