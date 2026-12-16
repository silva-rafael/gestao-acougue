import React, { useMemo, useState } from 'react';
import {
  Banknote,
  BookOpen,
  CreditCard,
  Download,
  Printer,
  QrCode,
  Settings,
  Shield,
  Trash2,
  TrendingUp,
  UserPlus,
} from 'lucide-react';
import {
  Fiado,
  PAYMENT_LABELS,
  PaymentMethod,
  Product,
  Sale,
  StaffMember,
  StoreConfig,
} from '../types/butcher';
import {
  formatBRL,
  formatDateBR,
  getFiadoDueState,
  getTodayDateKey,
} from '../lib/format';
import {
  removeStaffMember,
  saveStaffMember,
  saveStoreConfig,
} from '../lib/butcherService';

interface DashboardReportsViewProps {
  sales: Sale[];
  products: Product[];
  fiados: Fiado[];
  config: StoreConfig;
  staffList: StaffMember[];
  isAdmin: boolean;
  currentUid: string;
}

export const DashboardReportsView: React.FC<DashboardReportsViewProps> = ({
  sales,
  products,
  fiados,
  config,
  staffList,
  isAdmin,
  currentUid,
}) => {
  const [selectedDate, setSelectedDate] = useState(getTodayDateKey());
  const [panelTab, setPanelTab] = useState<'overview' | 'settings'>('overview');

  // Settings form state
  const [shopName, setShopName] = useState(config.shopName);
  const [whatsappNumber, setWhatsappNumber] = useState(config.whatsappNumber);
  const [pixKey, setPixKey] = useState(config.pixKey);
  const [pixKeyType, setPixKeyType] = useState(config.pixKeyType);
  const [pixReceiverName, setPixReceiverName] = useState(config.pixReceiverName);
  const [address, setAddress] = useState(config.address);
  const [openingHours, setOpeningHours] = useState(config.openingHours);
  const [deliveryFee, setDeliveryFee] = useState(String(config.deliveryFee));
  const [freeDeliveryMin, setFreeDeliveryMin] = useState(String(config.freeDeliveryMin));
  const [savedNotice, setSavedNotice] = useState(false);

  // Add staff form
  const [newStaffUid, setNewStaffUid] = useState('');
  const [newStaffName, setNewStaffName] = useState('');
  const [newStaffEmail, setNewStaffEmail] = useState('');
  const [newStaffRole, setNewStaffRole] = useState<'cashier' | 'manager'>('cashier');

  const daySales = useMemo(
    () => sales.filter((s) => s.dateKey === selectedDate),
    [sales, selectedDate]
  );

  const report = useMemo(() => {
    let totalRevenue = 0;
    const byMethod: Record<PaymentMethod, number> = {
      pix: 0,
      dinheiro: 0,
      cartao: 0,
      fiado: 0,
    };
    let balcaoCount = 0;
    let onlineCount = 0;

    for (const s of daySales) {
      totalRevenue += s.total;
      byMethod[s.paymentMethod] += s.total;
      if (s.channel === 'online') onlineCount += 1;
      else balcaoCount += 1;
    }

    const avgTicket = daySales.length > 0 ? totalRevenue / daySales.length : 0;
    return {
      totalRevenue,
      count: daySales.length,
      avgTicket,
      byMethod,
      balcaoCount,
      onlineCount,
    };
  }, [daySales]);

  const lowStockCount = useMemo(
    () => products.filter((p) => p.stock <= p.minStock).length,
    [products]
  );

  const overdueFiadoTotal = useMemo(
    () =>
      fiados
        .filter((f) => getFiadoDueState(f) === 'overdue')
        .reduce((sum, f) => sum + f.remainingAmount, 0),
    [fiados]
  );

  const handleExportCsv = () => {
    const header = 'Numero;Data;Canal;Cliente;Pagamento;Subtotal;Desconto;Total;Itens\n';
    const rows = daySales
      .map((s) =>
        [
          s.saleNumber,
          s.dateKey,
          s.channel,
          `"${s.customerName.replace(/"/g, '""')}"`,
          PAYMENT_LABELS[s.paymentMethod],
          s.subtotal.toFixed(2),
          s.discount.toFixed(2),
          s.total.toFixed(2),
          `"${s.itemsSummary.replace(/"/g, '""')}"`,
        ].join(';')
      )
      .join('\n');
    const blob = new Blob(['\uFEFF' + header + rows], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `relatorio-vendas-${selectedDate}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    await saveStoreConfig({
      shopName,
      whatsappNumber,
      pixKey,
      pixKeyType,
      pixReceiverName,
      address,
      openingHours,
      deliveryFee: parseFloat(deliveryFee.replace(',', '.')) || 0,
      freeDeliveryMin: parseFloat(freeDeliveryMin.replace(',', '.')) || 0,
    });
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 2500);
  };

  const handleAddStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newStaffUid.trim() || !newStaffName.trim() || !newStaffEmail.trim()) return;
    await saveStaffMember({
      uid: newStaffUid.trim(),
      name: newStaffName,
      email: newStaffEmail,
      role: newStaffRole,
      active: true,
      isNew: true,
    });
    setNewStaffUid('');
    setNewStaffName('');
    setNewStaffEmail('');
  };

  return (
    <div className="mx-auto max-w-[1440px] px-4 sm:px-6 py-6 space-y-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 no-print">
        <div>
          <h1 className="text-2xl font-bold text-neutral-900">
            Dashboard Gerencial &amp; Relatórios
          </h1>
          <p className="text-sm text-neutral-500">
            Faturamento diário por forma de pagamento, fechamento de caixa e configurações do açougue.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 rounded-lg bg-neutral-200/70 p-1">
            <button
              type="button"
              onClick={() => setPanelTab('overview')}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-bold ${
                panelTab === 'overview' ? 'bg-white text-neutral-900 shadow-sm' : 'text-neutral-600'
              }`}
            >
              <TrendingUp className="h-3.5 w-3.5" />
              Relatório Diário
            </button>
            {isAdmin && (
              <button
                type="button"
                onClick={() => setPanelTab('settings')}
                className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-bold ${
                  panelTab === 'settings' ? 'bg-white text-neutral-900 shadow-sm' : 'text-neutral-600'
                }`}
              >
                <Settings className="h-3.5 w-3.5" />
                Loja &amp; Equipe
              </button>
            )}
          </div>
        </div>
      </div>

      {panelTab === 'overview' ? (
        <>
          {/* Date Filter & Export */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-neutral-200 bg-white p-4">
            <div className="flex items-center gap-3">
              <label className="text-xs font-bold text-neutral-700">
                Data do Fechamento:
              </label>
              <input
                type="date"
                value={selectedDate}
                onChange={(e) => setSelectedDate(e.target.value)}
                className="rounded-lg border border-neutral-300 px-3 py-1.5 text-sm font-mono-num focus:border-red-700 focus:outline-none"
              />
              <span className="hidden sm:inline text-xs text-neutral-500">
                {formatDateBR(selectedDate)}
              </span>
            </div>

            <div className="flex items-center gap-2 no-print">
              <button
                type="button"
                onClick={handleExportCsv}
                disabled={daySales.length === 0}
                className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-300 bg-white px-3.5 py-2 text-xs font-bold text-neutral-800 hover:bg-neutral-50 disabled:opacity-50"
              >
                <Download className="h-3.5 w-3.5" />
                Exportar CSV
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-red-700 px-3.5 py-2 text-xs font-bold text-white hover:bg-red-800"
              >
                <Printer className="h-3.5 w-3.5" />
                Imprimir Fechamento
              </button>
            </div>
          </div>

          {/* 4-Column KPI Row */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="rounded-xl border border-neutral-200 bg-white p-5">
              <p className="text-xs font-medium text-neutral-500">Faturamento do Dia</p>
              <p className="mt-1.5 font-mono-num text-2xl font-extrabold text-red-800">
                {formatBRL(report.totalRevenue)}
              </p>
              <p className="mt-1 text-xs text-neutral-500">
                Balcão: {report.balcaoCount} · Online: {report.onlineCount}
              </p>
            </div>

            <div className="rounded-xl border border-neutral-200 bg-white p-5">
              <p className="text-xs font-medium text-neutral-500">Vendas Concluídas</p>
              <p className="mt-1.5 font-mono-num text-2xl font-extrabold text-neutral-900">
                {report.count}
              </p>
              <p className="mt-1 text-xs text-neutral-500">
                Ticket médio: <span className="font-mono-num">{formatBRL(report.avgTicket)}</span>
              </p>
            </div>

            <div className="rounded-xl border border-neutral-200 bg-white p-5">
              <p className="text-xs font-medium text-neutral-500">Fiados Vencidos</p>
              <p className="mt-1.5 font-mono-num text-2xl font-extrabold text-amber-700">
                {formatBRL(overdueFiadoTotal)}
              </p>
              <p className="mt-1 text-xs text-neutral-500">
                Total em atraso para cobrança
              </p>
            </div>

            <div className="rounded-xl border border-neutral-200 bg-white p-5">
              <p className="text-xs font-medium text-neutral-500">Alertas de Estoque</p>
              <p className="mt-1.5 font-mono-num text-2xl font-extrabold text-neutral-900">
                {lowStockCount}
              </p>
              <p className="mt-1 text-xs text-neutral-500">
                Cortes no mínimo ou esgotados
              </p>
            </div>
          </div>

          {/* Payment Breakdown */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-5 rounded-xl border border-neutral-200 bg-white p-5 space-y-4">
              <h2 className="text-base font-bold text-neutral-900">
                Recebimentos por Forma de Pagamento
              </h2>
              <div className="space-y-3.5">
                {(
                  [
                    { id: 'pix', label: 'Pix', icon: QrCode, bar: 'bg-red-700' },
                    { id: 'dinheiro', label: 'Dinheiro', icon: Banknote, bar: 'bg-emerald-700' },
                    { id: 'cartao', label: 'Cartão', icon: CreditCard, bar: 'bg-neutral-800' },
                    { id: 'fiado', label: 'Fiado (A Prazo)', icon: BookOpen, bar: 'bg-amber-600' },
                  ] as const
                ).map(({ id, label, icon: Icon, bar }) => {
                  const amount = report.byMethod[id];
                  const pct =
                    report.totalRevenue > 0
                      ? Math.round((amount / report.totalRevenue) * 100)
                      : 0;
                  return (
                    <div key={id} className="space-y-1.5">
                      <div className="flex items-center justify-between text-xs">
                        <span className="inline-flex items-center gap-1.5 font-semibold text-neutral-800">
                          <Icon className="h-3.5 w-3.5 text-neutral-500" />
                          {label}
                        </span>
                        <span className="font-mono-num font-bold text-neutral-900">
                          {formatBRL(amount)}{' '}
                          <span className="text-neutral-400 font-normal">({pct}%)</span>
                        </span>
                      </div>
                      <div className="h-2 w-full overflow-hidden rounded-full bg-neutral-100">
                        <div className={`h-full ${bar}`} style={{ width: `${pct}%` }} />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Daily Sales Table */}
            <div className="lg:col-span-7 overflow-hidden rounded-xl border border-neutral-200 bg-white">
              <div className="border-b border-neutral-200 px-5 py-4 flex items-center justify-between">
                <h2 className="text-base font-bold text-neutral-900">
                  Vendas de {formatDateBR(selectedDate)}
                </h2>
                <span className="text-xs text-neutral-500 font-mono-num">
                  {daySales.length} registros
                </span>
              </div>
              <div className="overflow-x-auto max-h-96">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-neutral-200 bg-neutral-50 font-semibold text-neutral-600">
                    <tr>
                      <th className="px-4 py-2.5">Venda</th>
                      <th className="px-4 py-2.5">Cliente</th>
                      <th className="px-4 py-2.5">Canal</th>
                      <th className="px-4 py-2.5">Pagamento</th>
                      <th className="px-4 py-2.5 text-right">Total</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-100">
                    {daySales.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="px-4 py-10 text-center text-neutral-500">
                          Nenhuma venda registrada nesta data.
                        </td>
                      </tr>
                    ) : (
                      daySales.map((s) => (
                        <tr key={s.id} className="hover:bg-neutral-50">
                          <td className="px-4 py-2.5">
                            <span className="font-mono-num font-bold text-neutral-900">
                              {s.saleNumber}
                            </span>
                            <p className="text-[11px] text-neutral-500 truncate max-w-[200px]">
                              {s.itemsSummary}
                            </p>
                          </td>
                          <td className="px-4 py-2.5 font-medium text-neutral-800">
                            {s.customerName}
                          </td>
                          <td className="px-4 py-2.5 capitalize text-neutral-600">
                            {s.channel === 'online' ? 'Vitrine Online' : 'Balcão'}
                          </td>
                          <td className="px-4 py-2.5 font-semibold text-neutral-700">
                            {PAYMENT_LABELS[s.paymentMethod]}
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono-num font-bold text-neutral-900">
                            {formatBRL(s.total)}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </>
      ) : (
        /* Admin Store & Team Settings */
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form
            onSubmit={handleSaveConfig}
            className="lg:col-span-7 rounded-xl border border-neutral-200 bg-white p-6 space-y-4"
          >
            <h2 className="text-base font-bold text-neutral-900">
              Configurações do Açougue, Pix &amp; WhatsApp
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-neutral-700 mb-1">Nome do Açougue</label>
                <input
                  type="text"
                  required
                  value={shopName}
                  onChange={(e) => setShopName(e.target.value)}
                  className="w-full rounded-lg border border-neutral-300 px-3 py-2 text-sm focus:border-red-700 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-neutral-700 mb-1">
                  WhatsApp de Pedidos (com DDI/DDD)
                </label>
                <input
                  type="text"
                  required
                  value={whatsappNumber}
                  onChange={(e) => setWhatsappNumber(e.target.value)}
                  placeholder="5511999998888"
                  className="w-full rounded-lg border border-neutral-300 px-3 py-2 text-sm font-mono-num focus:border-red-700 focus:outline-none"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-semibold text-neutral-700 mb-1">Tipo Chave Pix</label>
                <select
                  value={pixKeyType}
                  onChange={(e) => setPixKeyType(e.target.value as StoreConfig['pixKeyType'])}
                  className="w-full rounded-lg border border-neutral-300 bg-white px-3 py-2 text-sm focus:border-red-700 focus:outline-none"
                >
                  <option value="cnpj">CNPJ</option>
                  <option value="cpf">CPF</option>
                  <option value="email">E-mail</option>
                  <option value="phone">Telefone</option>
                  <option value="random">Chave Aleatória</option>
                </select>
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-neutral-700 mb-1">Chave Pix</label>
                <input
                  type="text"
                  value={pixKey}
                  onChange={(e) => setPixKey(e.target.value)}
                  className="w-full rounded-lg border border-neutral-300 px-3 py-2 text-sm font-mono-num focus:border-red-700 focus:outline-none"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-semibold text-neutral-700 mb-1">Favorecido Pix</label>
                <input
                  type="text"
                  value={pixReceiverName}
                  onChange={(e) => setPixReceiverName(e.target.value)}
                  className="w-full rounded-lg border border-neutral-300 px-3 py-2 text-sm focus:border-red-700 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-neutral-700 mb-1">Taxa Entrega (R$)</label>
                <input
                  type="number"
                  step="0.50"
                  min="0"
                  value={deliveryFee}
                  onChange={(e) => setDeliveryFee(e.target.value)}
                  className="w-full rounded-lg border border-neutral-300 px-3 py-2 text-sm font-mono-num focus:border-red-700 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-neutral-700 mb-1">Frete Grátis Acima (R$)</label>
                <input
                  type="number"
                  step="1"
                  min="0"
                  value={freeDeliveryMin}
                  onChange={(e) => setFreeDeliveryMin(e.target.value)}
                  className="w-full rounded-lg border border-neutral-300 px-3 py-2 text-sm font-mono-num focus:border-red-700 focus:outline-none"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-neutral-700 mb-1">Endereço da Loja</label>
                <input
                  type="text"
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  className="w-full rounded-lg border border-neutral-300 px-3 py-2 text-sm focus:border-red-700 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-neutral-700 mb-1">Horário de Funcionamento</label>
                <input
                  type="text"
                  value={openingHours}
                  onChange={(e) => setOpeningHours(e.target.value)}
                  className="w-full rounded-lg border border-neutral-300 px-3 py-2 text-sm focus:border-red-700 focus:outline-none"
                />
              </div>
            </div>

            <div className="flex items-center justify-between pt-2">
              <span className="text-xs font-semibold text-emerald-700">
                {savedNotice ? 'Configurações salvas no Firestore!' : ''}
              </span>
              <button
                type="submit"
                className="rounded-lg bg-red-700 px-5 py-2.5 text-sm font-bold text-white hover:bg-red-800"
              >
                Salvar Configurações
              </button>
            </div>
          </form>

          {/* Staff Access Control */}
          <div className="lg:col-span-5 rounded-xl border border-neutral-200 bg-white p-6 space-y-4">
            <div className="flex items-center gap-2">
              <Shield className="h-5 w-5 text-red-700" />
              <h2 className="text-base font-bold text-neutral-900">
                Operadores de Caixa &amp; Gerentes
              </h2>
            </div>
            <p className="text-xs text-neutral-500">
              Seu UID atual: <code className="font-mono-num text-neutral-800">{currentUid}</code>.
              Adicione o UID Firebase de operadores para liberar acesso ao PDV e Estoque.
            </p>

            <form onSubmit={handleAddStaff} className="space-y-2.5 border-t border-neutral-100 pt-3">
              <input
                type="text"
                required
                value={newStaffUid}
                onChange={(e) => setNewStaffUid(e.target.value)}
                placeholder="UID do usuário Firebase"
                className="w-full rounded-lg border border-neutral-300 px-3 py-2 text-xs font-mono-num focus:border-red-700 focus:outline-none"
              />
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  required
                  value={newStaffName}
                  onChange={(e) => setNewStaffName(e.target.value)}
                  placeholder="Nome do operador"
                  className="w-full rounded-lg border border-neutral-300 px-3 py-2 text-xs focus:border-red-700 focus:outline-none"
                />
                <input
                  type="email"
                  required
                  value={newStaffEmail}
                  onChange={(e) => setNewStaffEmail(e.target.value)}
                  placeholder="E-mail Google"
                  className="w-full rounded-lg border border-neutral-300 px-3 py-2 text-xs focus:border-red-700 focus:outline-none"
                />
              </div>
              <div className="flex gap-2">
                <select
                  value={newStaffRole}
                  onChange={(e) => setNewStaffRole(e.target.value as 'cashier' | 'manager')}
                  className="rounded-lg border border-neutral-300 bg-white px-3 py-2 text-xs focus:border-red-700 focus:outline-none"
                >
                  <option value="cashier">Operador de Caixa</option>
                  <option value="manager">Gerente</option>
                </select>
                <button
                  type="submit"
                  className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg bg-neutral-900 px-3 py-2 text-xs font-bold text-white hover:bg-neutral-800"
                >
                  <UserPlus className="h-3.5 w-3.5" />
                  Autorizar Operador
                </button>
              </div>
            </form>

            <div className="divide-y divide-neutral-100 pt-2">
              {staffList.length === 0 ? (
                <p className="text-xs text-neutral-400 py-2">
                  Apenas o administrador principal está ativo.
                </p>
              ) : (
                staffList.map((st) => (
                  <div key={st.uid} className="flex items-center justify-between py-2.5 text-xs">
                    <div>
                      <p className="font-bold text-neutral-900">{st.name}</p>
                      <p className="text-neutral-500">
                        {st.email} · {st.role === 'manager' ? 'Gerente' : 'Caixa'}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => removeStaffMember(st.uid)}
                      className="p-1.5 text-neutral-400 hover:text-red-700"
                      title="Remover operador"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
