import React, { useEffect, useState } from 'react';
import {
  collection,
  doc,
  getDoc,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  where,
} from 'firebase/firestore';
import { onAuthStateChanged, User } from 'firebase/auth';
import {
  AlertTriangle,
  LogIn,
  LogOut,
  Menu,
  PackagePlus,
  ShoppingBag,
  Sparkles,
  X,
} from 'lucide-react';
import {
  auth,
  db,
  handleFirestoreError,
  OperationType,
  signInWithGoogle,
  signOutUser,
} from './lib/firebase';
import { DEFAULT_STORE_CONFIG } from './lib/catalogSeed';
import { seedInitialCatalog } from './lib/butcherService';
import { useOnlineStatus } from './hooks/useOnlineStatus';
import {
  Customer,
  Fiado,
  OnlineOrder,
  Product,
  ProductCost,
  Sale,
  StaffMember,
  StockMovement,
  StoreConfig,
} from './types/butcher';
import { VitrineView } from './components/VitrineView';
import { PosView } from './components/PosView';
import { InventoryView } from './components/InventoryView';
import { FiadosCustomersView } from './components/FiadosCustomersView';
import { OrdersManagerView } from './components/OrdersManagerView';
import { DashboardReportsView } from './components/DashboardReportsView';
import { PWAInstallButton } from './components/PWAInstallButton';
import { OfflineIndicator } from './components/OfflineIndicator';

type ActiveView = 'vitrine' | 'pos' | 'estoque' | 'fiados' | 'gerente';
type ManagerSubView = 'relatorios' | 'pedidos';

const BOOTSTRAPPED_ADMIN_EMAIL = 'rafaelribeirodasilva7@gmail.com';

export default function App() {
  const isOnline = useOnlineStatus();
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [isStaff, setIsStaff] = useState(false);
  const [roleChecked, setRoleChecked] = useState(false);

  const [activeView, setActiveView] = useState<ActiveView>('vitrine');
  const [managerSubView, setManagerSubView] = useState<ManagerSubView>('relatorios');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Storefront & Public Data
  const [products, setProducts] = useState<Product[]>([]);
  const [productsLoaded, setProductsLoaded] = useState(false);
  const [storeConfig, setStoreConfig] = useState<StoreConfig>(DEFAULT_STORE_CONFIG);
  const [myOrders, setMyOrders] = useState<OnlineOrder[]>([]);

  // Staff / Manager Data
  const [productCosts, setProductCosts] = useState<Record<string, ProductCost>>({});
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [sales, setSales] = useState<Sale[]>([]);
  const [fiados, setFiados] = useState<Fiado[]>([]);
  const [allOrders, setAllOrders] = useState<OnlineOrder[]>([]);
  const [movements, setMovements] = useState<StockMovement[]>([]);
  const [staffList, setStaffList] = useState<StaffMember[]>([]);
  const [seeding, setSeeding] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  // 1. Auth Listener & Role Resolution
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);

      if (!nextUser || !nextUser.emailVerified) {
        setIsAdmin(false);
        setIsStaff(false);
        setRoleChecked(true);
        return;
      }

      try {
        // Ensure private user profile exists without redundant writes
        const userRef = doc(db, 'users', nextUser.uid);
        const userSnap = await getDoc(userRef);
        if (!userSnap.exists()) {
          await setDoc(userRef, {
            uid: nextUser.uid,
            displayName: (nextUser.displayName || 'Usuário').slice(0, 80),
            email: (nextUser.email || '').slice(0, 120),
            photoURL: (nextUser.photoURL || '').slice(0, 500),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }

        const isBootstrappedAdmin = nextUser.email === BOOTSTRAPPED_ADMIN_EMAIL;
        const adminSnap = await getDoc(doc(db, 'admins', nextUser.uid));
        const adminStatus = isBootstrappedAdmin || adminSnap.exists();

        let staffStatus = adminStatus;
        if (!staffStatus) {
          const staffSnap = await getDoc(doc(db, 'staff', nextUser.uid));
          staffStatus = staffSnap.exists() && staffSnap.data()?.active === true;
        }

        setIsAdmin(adminStatus);
        setIsStaff(staffStatus);
        setRoleChecked(true);
      } catch {
        setIsAdmin(nextUser.email === BOOTSTRAPPED_ADMIN_EMAIL);
        setIsStaff(nextUser.email === BOOTSTRAPPED_ADMIN_EMAIL);
        setRoleChecked(true);
      }
    });
    return unsub;
  }, []);

  // 2. Public Catalog & Store Config Listeners
  useEffect(() => {
    const unsubProducts = onSnapshot(
      query(collection(db, 'products'), orderBy('name'), limit(100)),
      (snap) => {
        const list: Product[] = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<Product, 'id'>),
        }));
        setProducts(list);
        setProductsLoaded(true);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'products')
    );

    const unsubConfig = onSnapshot(
      doc(db, 'storeConfig', 'main'),
      (snap) => {
        if (snap.exists()) {
          setStoreConfig(snap.data() as StoreConfig);
        }
      },
      (err) => handleFirestoreError(err, OperationType.GET, 'storeConfig/main')
    );

    return () => {
      unsubProducts();
      unsubConfig();
    };
  }, []);

  // 3. Authenticated Customer Orders Listener
  const userUid = user?.uid || '';
  const userVerified = Boolean(user?.emailVerified);

  useEffect(() => {
    if (!authReady || !userUid || !userVerified) {
      setMyOrders([]);
      return;
    }
    const q = query(
      collection(db, 'onlineOrders'),
      where('customerUid', '==', userUid),
      limit(25)
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list: OnlineOrder[] = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<OnlineOrder, 'id'>),
        }));
        setMyOrders(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'onlineOrders')
    );
    return unsub;
  }, [authReady, userUid, userVerified]);

  // 4. Staff / Manager Real-Time Listeners
  useEffect(() => {
    if (!authReady || !roleChecked || !userUid || !userVerified || !isStaff) {
      setProductCosts({});
      setCustomers([]);
      setSales([]);
      setFiados([]);
      setAllOrders([]);
      setMovements([]);
      setStaffList([]);
      return;
    }

    const unsubCosts = onSnapshot(
      query(collection(db, 'productCosts'), limit(100)),
      (snap) => {
        const map: Record<string, ProductCost> = {};
        snap.docs.forEach((d) => {
          map[d.id] = d.data() as ProductCost;
        });
        setProductCosts(map);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'productCosts')
    );

    const unsubCustomers = onSnapshot(
      query(collection(db, 'customers'), orderBy('name'), limit(150)),
      (snap) => {
        setCustomers(
          snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<Customer, 'id'>),
          }))
        );
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'customers')
    );

    const unsubSales = onSnapshot(
      query(collection(db, 'sales'), orderBy('createdAt', 'desc'), limit(200)),
      (snap) => {
        setSales(
          snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<Sale, 'id'>),
          }))
        );
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'sales')
    );

    const unsubFiados = onSnapshot(
      query(collection(db, 'fiados'), orderBy('dueDate', 'asc'), limit(200)),
      (snap) => {
        setFiados(
          snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<Fiado, 'id'>),
          }))
        );
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'fiados')
    );

    const unsubOrders = onSnapshot(
      query(collection(db, 'onlineOrders'), orderBy('createdAt', 'desc'), limit(100)),
      (snap) => {
        setAllOrders(
          snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<OnlineOrder, 'id'>),
          }))
        );
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'onlineOrders')
    );

    const unsubMovements = onSnapshot(
      query(collection(db, 'stockMovements'), orderBy('createdAt', 'desc'), limit(60)),
      (snap) => {
        setMovements(
          snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<StockMovement, 'id'>),
          }))
        );
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'stockMovements')
    );

    let unsubStaff = () => {};
    if (isAdmin) {
      unsubStaff = onSnapshot(
        query(collection(db, 'staff'), limit(50)),
        (snap) => {
          setStaffList(
            snap.docs.map((d) => ({
              ...(d.data() as StaffMember),
              uid: d.id,
            }))
          );
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'staff')
      );
    }

    return () => {
      unsubCosts();
      unsubCustomers();
      unsubSales();
      unsubFiados();
      unsubOrders();
      unsubMovements();
      unsubStaff();
    };
  }, [authReady, roleChecked, userUid, userVerified, isStaff, isAdmin]);

  const handleSeedCatalog = async () => {
    setSeeding(true);
    try {
      await seedInitialCatalog();
    } finally {
      setSeeding(false);
    }
  };

  const pendingOnlineCount = allOrders.filter((o) => o.status === 'pending').length;

  const staffNavItems: { id: ActiveView; label: string }[] = [
    { id: 'vitrine', label: 'Vitrine' },
    { id: 'pos', label: 'Caixa' },
    { id: 'estoque', label: 'Estoque' },
    { id: 'fiados', label: 'Fiados' },
    { id: 'gerente', label: 'Gerente' },
  ];

  const handleSelectNav = (id: ActiveView) => {
    setActiveView(id);
    setMobileMenuOpen(false);
  };

  const handleSignIn = async () => {
    setAuthError(null);
    try {
      await signInWithGoogle();
    } catch (err: unknown) {
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as { code: unknown }).code)
          : '';
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        return;
      }
      if (code === 'auth/unauthorized-domain') {
        const host = typeof window !== 'undefined' ? window.location.hostname : '';
        setAuthError(
          `Domínio "${host}" ainda não autorizado no Firebase Auth. Adicione este domínio em Firebase Console > Authentication > Settings > Authorized domains.`
        );
        return;
      }
      if (code === 'auth/popup-blocked') {
        setAuthError('O navegador bloqueou a janela de login do Google. Permita pop-ups para este site e tente novamente.');
        return;
      }
      setAuthError('Não foi possível concluir o login com Google. Tente novamente.');
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#FAF8F8] text-[#1C1414]">
      {/* Top Bar — Strict 3-Zone Contract */}
      <header className="sticky top-0 z-40 border-b border-neutral-200 bg-white/95 backdrop-blur no-print">
        <div className="mx-auto flex max-w-[1440px] items-center justify-between gap-8 px-4 sm:px-6 h-16">
          {/* Zone 1: Single-line Brand Wordmark */}
          <button
            type="button"
            onClick={() => handleSelectNav('vitrine')}
            className="text-xl font-extrabold tracking-tight text-red-800 whitespace-nowrap shrink-0"
          >
            Corte Nobre
          </button>

          {/* Zone 2: Clean Single-Line Nav Links */}
          {isStaff ? (
            <nav className="hidden md:flex items-center gap-7 text-sm font-semibold">
              {staffNavItems.map((item) => {
                const active = activeView === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleSelectNav(item.id)}
                    className={`relative py-5 transition-colors whitespace-nowrap shrink-0 ${
                      active ? 'text-red-800' : 'text-neutral-600 hover:text-neutral-900'
                    }`}
                  >
                    {item.label}
                    {item.id === 'gerente' && pendingOnlineCount > 0 ? ` (${pendingOnlineCount})` : ''}
                    {active && (
                      <span className="absolute bottom-0 left-0 right-0 h-0.5 bg-red-700" />
                    )}
                  </button>
                );
              })}
            </nav>
          ) : (
            <nav className="hidden md:flex items-center gap-7 text-sm font-semibold text-neutral-600">
              <a href="#catalogo" className="hover:text-neutral-900 transition-colors whitespace-nowrap shrink-0">
                Catálogo
              </a>
              <a href="#catalogo" className="hover:text-neutral-900 transition-colors whitespace-nowrap shrink-0">
                Cortes Nobres
              </a>
              <a href="#rodape" className="hover:text-neutral-900 transition-colors whitespace-nowrap shrink-0">
                Horário &amp; Local
              </a>
            </nav>
          )}

          {/* Zone 3: 1 Primary Action + Mobile Menu Trigger */}
          <div className="flex items-center gap-2 shrink-0">
            {user ? (
              <button
                type="button"
                onClick={() => signOutUser()}
                className="inline-flex items-center gap-2 rounded-lg border border-neutral-300 bg-white px-3.5 py-2 text-xs font-bold text-neutral-800 hover:bg-neutral-50 transition-colors whitespace-nowrap shrink-0"
              >
                <LogOut className="h-3.5 w-3.5 text-red-700" />
                <span className="hidden sm:inline max-w-[130px] truncate">
                  {user.displayName?.split(' ')[0] || 'Conta'}
                </span>
                <span>· Sair</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={handleSignIn}
                className="inline-flex items-center gap-2 rounded-lg bg-red-700 px-4 py-2 text-xs font-bold text-white hover:bg-red-800 transition-colors whitespace-nowrap shrink-0"
              >
                <LogIn className="h-3.5 w-3.5" />
                Entrar
              </button>
            )}

            {isStaff && (
              <button
                type="button"
                onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
                className="md:hidden rounded-lg border border-neutral-200 p-2 text-neutral-700"
                aria-label="Abrir navegação"
              >
                {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
              </button>
            )}
          </div>
        </div>

        {/* Mobile Nav Drawer for Staff */}
        {isStaff && mobileMenuOpen && (
          <div className="md:hidden border-t border-neutral-200 bg-white px-4 py-3 flex flex-wrap gap-2">
            {staffNavItems.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSelectNav(item.id)}
                className={`rounded-lg px-3.5 py-2 text-xs font-bold ${
                  activeView === item.id
                    ? 'bg-red-700 text-white'
                    : 'bg-neutral-100 text-neutral-800'
                }`}
              >
                {item.label}
                {item.id === 'gerente' && pendingOnlineCount > 0 ? ` (${pendingOnlineCount})` : ''}
              </button>
            ))}
          </div>
        )}
      </header>

      {authError && (
        <div className="mx-auto mt-4 max-w-[1280px] px-4 sm:px-6 w-full no-print">
          <div className="flex items-start justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-900">
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="h-5 w-5 text-red-700 shrink-0 mt-0.5" />
              <p className="font-medium">{authError}</p>
            </div>
            <button
              type="button"
              onClick={() => setAuthError(null)}
              className="rounded p-1 text-red-700 hover:bg-red-100 shrink-0"
              aria-label="Fechar aviso"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

      {/* Initial Empty Catalog Prompt for Admin */}
      {isAdmin && productsLoaded && products.length === 0 && (
        <div className="mx-auto mt-6 max-w-[1280px] px-4 sm:px-6 w-full no-print">
          <div className="rounded-xl border border-red-200 bg-white p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <Sparkles className="h-5 w-5 text-red-700 shrink-0 mt-0.5" />
              <div>
                <h2 className="text-base font-bold text-neutral-900">
                  Catálogo inicial pronto para ser carregado
                </h2>
                <p className="text-sm text-neutral-600">
                  Seu banco Firestore está conectado e vazio. Carregue 8 cortes brasileiros iniciais (Picanha, Costela, Contrafilé, Linguiça e Kits) ou cadastre manualmente.
                </p>
              </div>
            </div>
            <button
              type="button"
              disabled={seeding}
              onClick={handleSeedCatalog}
              className="inline-flex items-center justify-center gap-2 rounded-lg bg-red-700 px-5 py-2.5 text-sm font-bold text-white hover:bg-red-800 disabled:opacity-60 whitespace-nowrap shrink-0"
            >
              <PackagePlus className="h-4 w-4" />
              {seeding ? 'Carregando...' : 'Carregar Catálogo Inicial'}
            </button>
          </div>
        </div>
      )}

      {/* Main Viewport */}
      <main className="flex-1">
        {(!isStaff || activeView === 'vitrine') && (
          <VitrineView
            products={products}
            config={storeConfig}
            user={user}
            myOrders={myOrders}
            onSignIn={handleSignIn}
          />
        )}

        {isStaff && activeView === 'pos' && user && (
          <PosView
            products={products}
            customers={customers}
            config={storeConfig}
            operatorUid={user.uid}
            operatorName={user.displayName || user.email || 'Operador'}
            isOnline={isOnline}
          />
        )}

        {isStaff && activeView === 'estoque' && user && (
          <InventoryView
            products={products}
            productCosts={productCosts}
            movements={movements}
            operatorUid={user.uid}
            operatorName={user.displayName || user.email || 'Operador'}
            isAdmin={isAdmin}
          />
        )}

        {isStaff && activeView === 'fiados' && user && (
          <FiadosCustomersView
            customers={customers}
            fiados={fiados}
            config={storeConfig}
            operatorUid={user.uid}
          />
        )}

        {isStaff && activeView === 'gerente' && user && (
          <div>
            {/* Manager Sub-Navigation Bar */}
            <div className="border-b border-neutral-200 bg-white no-print">
              <div className="mx-auto flex max-w-[1440px] items-center gap-2 px-4 sm:px-6 py-2.5">
                <button
                  type="button"
                  onClick={() => setManagerSubView('relatorios')}
                  className={`rounded-lg px-3.5 py-1.5 text-xs font-bold transition-colors ${
                    managerSubView === 'relatorios'
                      ? 'bg-red-700 text-white'
                      : 'text-neutral-700 hover:bg-neutral-100'
                  }`}
                >
                  Relatórios &amp; Configurações
                </button>
                <button
                  type="button"
                  onClick={() => setManagerSubView('pedidos')}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-bold transition-colors ${
                    managerSubView === 'pedidos'
                      ? 'bg-red-700 text-white'
                      : 'text-neutral-700 hover:bg-neutral-100'
                  }`}
                >
                  <ShoppingBag className="h-3.5 w-3.5" />
                  Pedidos Online ({pendingOnlineCount} pendentes)
                </button>
              </div>
            </div>

            {managerSubView === 'relatorios' ? (
              <DashboardReportsView
                sales={sales}
                products={products}
                fiados={fiados}
                config={storeConfig}
                staffList={staffList}
                isAdmin={isAdmin}
                currentUid={user.uid}
              />
            ) : (
              <OrdersManagerView
                orders={allOrders}
                products={products}
                config={storeConfig}
                operatorUid={user.uid}
                operatorName={user.displayName || user.email || 'Operador'}
              />
            )}
          </div>
        )}
      </main>

      {/* Clean Footer with PWA Install Trigger */}
      <footer id="rodape" className="border-t border-neutral-200 bg-white py-6 px-4 sm:px-6 no-print">
        <div className="mx-auto flex max-w-[1440px] flex-col sm:flex-row items-center justify-between gap-4 text-xs text-neutral-500">
          <div>
            <span className="font-bold text-neutral-800">{storeConfig.shopName}</span>
            <span className="mx-2" aria-hidden="true">·</span>
            <span>{storeConfig.address}</span>
            <span className="mx-2" aria-hidden="true">·</span>
            <span>{storeConfig.openingHours}</span>
          </div>
          <div className="flex items-center gap-3">
            <PWAInstallButton />
          </div>
        </div>
      </footer>

      <OfflineIndicator />
    </div>
  );
}
