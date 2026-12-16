import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  CalendarClock,
  CheckCircle2,
  Edit3,
  MessageCircle,
  Plus,
  Search,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { Customer, Fiado, StoreConfig } from '../types/butcher';
import {
  buildWhatsAppFiadoReminderUrl,
  formatBRL,
  formatDateBR,
  formatPhoneDisplay,
  getFiadoDueState,
  getTodayDateKey,
  normalizePhoneDigits,
} from '../lib/format';
import {
  createManualFiado,
  markFiadoReminderSent,
  registerFiadoPayment,
  saveCustomer,
} from '../lib/butcherService';

interface FiadosCustomersViewProps {
  customers: Customer[];
  fiados: Fiado[];
  config: StoreConfig;
  operatorUid: string;
}

export const FiadosCustomersView: React.FC<FiadosCustomersViewProps> = ({
  customers,
  fiados,
  config,
  operatorUid,
}) => {
  const [subTab, setSubTab] = useState<'fiados' | 'clientes'>('fiados');
  const [fiadoFilter, setFiadoFilter] = useState<'open' | 'overdue' | 'due_today' | 'paid'>('open');
  const [search, setSearch] = useState('');

  // New Fiado Modal
  const [fiadoModalOpen, setFiadoModalOpen] = useState(false);
  const [fCustomerId, setFCustomerId] = useState('');
  const [fCustomerName, setFCustomerName] = useState('');
  const [fCustomerPhone, setFCustomerPhone] = useState('');
  const [fDescription, setFDescription] = useState('');
  const [fAmount, setFAmount] = useState('');
  const [fDueDate, setFDueDate] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 15);
    return d.toISOString().slice(0, 10);
  });

  // Payment Modal
  const [payTarget, setPayTarget] = useState<Fiado | null>(null);
  const [payAmount, setPayAmount] = useState('');

  // Customer Modal
  const [customerModalOpen, setCustomerModalOpen] = useState(false);
  const [editingCustomer, setEditingCustomer] = useState<Customer | null>(null);
  const [cName, setCName] = useState('');
  const [cPhone, setCPhone] = useState('');
  const [cAddress, setCAddress] = useState('');
  const [cNotes, setCNotes] = useState('');

  const todayKey = getTodayDateKey();

  const fiadoMetrics = useMemo(() => {
    let totalOpen = 0;
    let overdueCount = 0;
    let overdueTotal = 0;
    let dueTodayCount = 0;
    for (const f of fiados) {
      const state = getFiadoDueState(f, todayKey);
      if (state !== 'paid') totalOpen += f.remainingAmount;
      if (state === 'overdue') {
        overdueCount += 1;
        overdueTotal += f.remainingAmount;
      }
      if (state === 'due_today') dueTodayCount += 1;
    }
    return { totalOpen, overdueCount, overdueTotal, dueTodayCount };
  }, [fiados, todayKey]);

  const filteredFiados = useMemo(() => {
    return fiados.filter((f) => {
      const state = getFiadoDueState(f, todayKey);
      if (fiadoFilter === 'open' && state === 'paid') return false;
      if (fiadoFilter === 'overdue' && state !== 'overdue') return false;
      if (fiadoFilter === 'due_today' && state !== 'due_today') return false;
      if (fiadoFilter === 'paid' && state !== 'paid') return false;

      if (search.trim()) {
        const q = search.trim().toLowerCase();
        return (
          f.customerName.toLowerCase().includes(q) ||
          f.description.toLowerCase().includes(q) ||
          f.customerPhone.includes(q)
        );
      }
      return true;
    });
  }, [fiados, fiadoFilter, search, todayKey]);

  const filteredCustomers = useMemo(() => {
    return customers.filter((c) => {
      if (!search.trim()) return true;
      const q = search.trim().toLowerCase();
      return (
        c.name.toLowerCase().includes(q) ||
        c.phone.includes(q) ||
        c.address.toLowerCase().includes(q)
      );
    });
  }, [customers, search]);

  const handleSelectCustomerForFiado = (id: string) => {
    setFCustomerId(id);
    const found = customers.find((c) => c.id === id);
    if (found) {
      setFCustomerName(found.name);
      setFCustomerPhone(found.phone);
    }
  };

  const [formError, setFormError] = useState('');

  const handleCreateFiado = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    const cleanDigits = fCustomerPhone.replace(/\D/g, '');
    if (fCustomerName.trim().length < 2) {
      setFormError('Informe o nome do cliente.');
      return;
    }
    if (cleanDigits.length < 8) {
      setFormError('Informe um WhatsApp válido com DDD (mínimo 8 dígitos).');
      return;
    }
    const amountVal = parseFloat(fAmount.replace(',', '.')) || 0;
    if (amountVal <= 0) {
      setFormError('Informe um valor válido maior que zero.');
      return;
    }
    try {
      const cust = customers.find((c) => c.id === fCustomerId) || null;
      await createManualFiado({
        customerId: fCustomerId,
        customerName: fCustomerName,
        customerPhone: fCustomerPhone,
        description: fDescription || 'Compra fiado no balcão',
        amount: amountVal,
        dueDate: fDueDate,
        operatorUid,
        customerRecord: cust,
      });
      setFiadoModalOpen(false);
      setFCustomerId('');
      setFCustomerName('');
      setFCustomerPhone('');
      setFDescription('');
      setFAmount('');
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Erro ao registrar fiado.');
    }
  };

  const handlePaySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payTarget) return;
    setFormError('');
    const val = parseFloat(payAmount.replace(',', '.')) || 0;
    if (val <= 0) return;
    try {
      const cust = customers.find((c) => c.id === payTarget.customerId) || null;
      await registerFiadoPayment({
        fiado: payTarget,
        paymentAmount: val,
        customerRecord: cust,
      });
      setPayTarget(null);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Erro ao registrar pagamento.');
    }
  };

  const openCustomerModal = (c?: Customer) => {
    setFormError('');
    if (c) {
      setEditingCustomer(c);
      setCName(c.name);
      setCPhone(c.phone);
      setCAddress(c.address);
      setCNotes(c.notes);
    } else {
      setEditingCustomer(null);
      setCName('');
      setCPhone('');
      setCAddress('');
      setCNotes('');
    }
    setCustomerModalOpen(true);
  };

  const handleSaveCustomer = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    const cleanDigits = cPhone.replace(/\D/g, '');
    if (cName.trim().length < 2) {
      setFormError('Informe o nome do cliente (mínimo 2 letras).');
      return;
    }
    if (cleanDigits.length < 8) {
      setFormError('Informe um WhatsApp válido com DDD (mínimo 8 dígitos).');
      return;
    }
    try {
      await saveCustomer({
        id: editingCustomer?.id,
        name: cName,
        phone: cPhone,
        address: cAddress,
        notes: cNotes,
        existing: editingCustomer || undefined,
      });
      setCustomerModalOpen(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Erro ao salvar cliente.');
    }
  };

  return (
    <div className="mx-auto max-w-[1440px] px-4 sm:px-6 py-6 space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-neutral-900">
            Clientes &amp; Controle de Fiados
          </h1>
          <p className="text-sm text-neutral-500">
            Histórico de compras, vencimentos e cobrança rápida via WhatsApp.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => openCustomerModal()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-300 bg-white px-3.5 py-2 text-xs font-bold text-neutral-800 hover:bg-neutral-50 whitespace-nowrap"
          >
            <UserPlus className="h-4 w-4 text-red-700" />
            Novo Cliente
          </button>
          <button
            type="button"
            onClick={() => setFiadoModalOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-red-700 px-4 py-2 text-xs font-bold text-white hover:bg-red-800 whitespace-nowrap"
          >
            <Plus className="h-4 w-4" />
            Registrar Fiado
          </button>
        </div>
      </div>

      {/* KPI Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-xl border border-neutral-200 bg-white p-4">
          <p className="text-xs font-medium text-neutral-500">Total a Receber</p>
          <p className="mt-1 font-mono-num text-xl font-extrabold text-neutral-900">
            {formatBRL(fiadoMetrics.totalOpen)}
          </p>
        </div>
        <div className="rounded-xl border border-red-200 bg-red-50/50 p-4">
          <p className="text-xs font-medium text-red-800">Fiados Vencidos</p>
          <p className="mt-1 font-mono-num text-xl font-extrabold text-red-700">
            {formatBRL(fiadoMetrics.overdueTotal)}
            <span className="ml-2 text-xs font-sans font-semibold">
              ({fiadoMetrics.overdueCount})
            </span>
          </p>
        </div>
        <div className="rounded-xl border border-neutral-200 bg-white p-4">
          <p className="text-xs font-medium text-neutral-500">Vencem Hoje</p>
          <p className="mt-1 font-mono-num text-xl font-extrabold text-amber-700">
            {fiadoMetrics.dueTodayCount}
          </p>
        </div>
        <div className="rounded-xl border border-neutral-200 bg-white p-4">
          <p className="text-xs font-medium text-neutral-500">Clientes Cadastrados</p>
          <p className="mt-1 font-mono-num text-xl font-extrabold text-neutral-900">
            {customers.length}
          </p>
        </div>
      </div>

      {/* Tabs & Search */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 rounded-lg bg-neutral-200/70 p-1">
            <button
              type="button"
              onClick={() => setSubTab('fiados')}
              className={`inline-flex items-center gap-1.5 rounded-md px-3.5 py-1.5 text-xs font-bold transition-colors ${
                subTab === 'fiados' ? 'bg-white text-neutral-900 shadow-sm' : 'text-neutral-600'
              }`}
            >
              <BookOpen className="h-3.5 w-3.5" />
              Fiados
            </button>
            <button
              type="button"
              onClick={() => setSubTab('clientes')}
              className={`inline-flex items-center gap-1.5 rounded-md px-3.5 py-1.5 text-xs font-bold transition-colors ${
                subTab === 'clientes' ? 'bg-white text-neutral-900 shadow-sm' : 'text-neutral-600'
              }`}
            >
              <Users className="h-3.5 w-3.5" />
              Histórico de Clientes
            </button>
          </div>

          {subTab === 'fiados' && (
            <div className="flex items-center gap-1.5">
              {(
                [
                  { id: 'open', label: 'Em Aberto' },
                  { id: 'overdue', label: 'Vencidos' },
                  { id: 'due_today', label: 'Vence Hoje' },
                  { id: 'paid', label: 'Quitados' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFiadoFilter(tab.id)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                    fiadoFilter === tab.id
                      ? 'bg-red-700 text-white'
                      : 'bg-white border border-neutral-200 text-neutral-700 hover:bg-neutral-50'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="relative w-full md:w-72">
          <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-neutral-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar cliente ou telefone..."
            className="w-full rounded-lg border border-neutral-300 bg-white pl-9 pr-3 py-2 text-sm focus:border-red-700 focus:outline-none"
          />
        </div>
      </div>

      {/* Content */}
      {subTab === 'fiados' ? (
        <div className="overflow-hidden rounded-xl border border-neutral-200 bg-white">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-neutral-200 bg-neutral-50 text-xs font-semibold text-neutral-600">
                <tr>
                  <th className="px-4 py-3">Cliente</th>
                  <th className="px-4 py-3">Referência / Cortes</th>
                  <th className="px-4 py-3">Vencimento</th>
                  <th className="px-4 py-3">Situação</th>
                  <th className="px-4 py-3 text-right">Pendente</th>
                  <th className="px-4 py-3 text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100">
                {filteredFiados.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-10 text-center text-neutral-500">
                      Nenhum registro de fiado nesta visualização.
                    </td>
                  </tr>
                ) : (
                  filteredFiados.map((f) => {
                    const state = getFiadoDueState(f, todayKey);
                    return (
                      <tr key={f.id} className="hover:bg-neutral-50/70">
                        <td className="px-4 py-3">
                          <p className="font-bold text-neutral-900">{f.customerName}</p>
                          <p className="text-xs text-neutral-500 font-mono-num">
                            {formatPhoneDisplay(f.customerPhone)}
                          </p>
                        </td>
                        <td className="px-4 py-3 text-neutral-600 max-w-xs truncate">
                          {f.description}
                        </td>
                        <td className="px-4 py-3 font-mono-num text-neutral-800">
                          {formatDateBR(f.dueDate)}
                        </td>
                        <td className="px-4 py-3">
                          {state === 'overdue' && (
                            <span className="inline-flex items-center gap-1 text-xs font-bold text-red-700">
                              <AlertCircle className="h-3.5 w-3.5" />
                              Vencido
                            </span>
                          )}
                          {state === 'due_today' && (
                            <span className="inline-flex items-center gap-1 text-xs font-bold text-amber-700">
                              <CalendarClock className="h-3.5 w-3.5" />
                              Vence Hoje
                            </span>
                          )}
                          {state === 'upcoming' && (
                            <span className="inline-flex items-center gap-1 text-xs font-semibold text-neutral-600">
                              <CalendarClock className="h-3.5 w-3.5" />
                              Em Dia
                            </span>
                          )}
                          {state === 'paid' && (
                            <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700">
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              Quitado
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right font-mono-num">
                          <span className="font-extrabold text-neutral-900">
                            {formatBRL(f.remainingAmount)}
                          </span>
                          {f.paidAmount > 0 && state !== 'paid' && (
                            <span className="block text-[11px] text-neutral-400">
                              Pago: {formatBRL(f.paidAmount)}
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right">
                          {state !== 'paid' && (
                            <div className="inline-flex items-center gap-1.5">
                              <a
                                href={buildWhatsAppFiadoReminderUrl(f, config)}
                                target="_blank"
                                rel="noopener noreferrer"
                                onClick={() => markFiadoReminderSent(f.id).catch(() => {})}
                                className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1.5 text-xs font-bold text-white transition-colors ${
                                  state === 'overdue' || state === 'due_today'
                                    ? 'bg-emerald-700 hover:bg-emerald-800'
                                    : 'bg-neutral-800 hover:bg-neutral-900'
                                }`}
                              >
                                <MessageCircle className="h-3.5 w-3.5" />
                                Cobrar WhatsApp
                              </a>
                              <button
                                type="button"
                                onClick={() => {
                                  setPayTarget(f);
                                  setPayAmount(f.remainingAmount.toFixed(2));
                                }}
                                className="rounded-md border border-neutral-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-neutral-800 hover:bg-neutral-50"
                              >
                                Receber
                              </button>
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="overflow-hidden rounded-xl border border-neutral-200 bg-white">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-neutral-200 bg-neutral-50 text-xs font-semibold text-neutral-600">
                <tr>
                  <th className="px-4 py-3">Cliente</th>
                  <th className="px-4 py-3">Endereço / Notas</th>
                  <th className="px-4 py-3 text-right">Compras</th>
                  <th className="px-4 py-3 text-right">Total Gasto</th>
                  <th className="px-4 py-3 text-right">Fiado Aberto</th>
                  <th className="px-4 py-3 text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100">
                {filteredCustomers.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-10 text-center text-neutral-500">
                      Nenhum cliente encontrado.
                    </td>
                  </tr>
                ) : (
                  filteredCustomers.map((c) => (
                    <tr key={c.id} className="hover:bg-neutral-50/70">
                      <td className="px-4 py-3">
                        <p className="font-bold text-neutral-900">{c.name}</p>
                        <p className="text-xs text-neutral-500 font-mono-num">
                          {formatPhoneDisplay(c.phone)}
                        </p>
                      </td>
                      <td className="px-4 py-3 text-neutral-600">
                        <p className="truncate max-w-xs">{c.address || '-'}</p>
                        {c.notes && <p className="text-xs text-neutral-400 truncate max-w-xs">{c.notes}</p>}
                      </td>
                      <td className="px-4 py-3 text-right font-mono-num text-neutral-800">
                        {c.totalPurchases}
                        {c.lastPurchaseDate && (
                          <span className="block text-[11px] text-neutral-400">
                            Última: {formatDateBR(c.lastPurchaseDate)}
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right font-mono-num font-bold text-neutral-900">
                        {formatBRL(c.totalSpent)}
                      </td>
                      <td
                        className={`px-4 py-3 text-right font-mono-num font-bold ${
                          c.openFiadoTotal > 0 ? 'text-red-700' : 'text-neutral-500'
                        }`}
                      >
                        {formatBRL(c.openFiadoTotal)}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <a
                            href={`https://wa.me/${normalizePhoneDigits(c.phone)}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="rounded-md border border-emerald-200 bg-emerald-50 p-1.5 text-emerald-700 hover:bg-emerald-100"
                            title="Abrir WhatsApp"
                          >
                            <MessageCircle className="h-3.5 w-3.5" />
                          </a>
                          <button
                            type="button"
                            onClick={() => openCustomerModal(c)}
                            className="rounded-md border border-neutral-200 p-1.5 text-neutral-600 hover:bg-neutral-100"
                            title="Editar cliente"
                          >
                            <Edit3 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Register Fiado Modal */}
      {fiadoModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form
            onSubmit={handleCreateFiado}
            className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl space-y-4"
          >
            <div className="flex items-center justify-between border-b border-neutral-200 pb-3">
              <h3 className="text-base font-bold text-neutral-900">Registrar Novo Fiado</h3>
              <button
                type="button"
                onClick={() => setFiadoModalOpen(false)}
                className="p-1 text-neutral-400 hover:text-neutral-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {customers.length > 0 && (
              <div>
                <label className="block text-xs font-semibold text-neutral-700 mb-1">
                  Selecionar Cliente Cadastrado (Opcional)
                </label>
                <select
                  value={fCustomerId}
                  onChange={(e) => handleSelectCustomerForFiado(e.target.value)}
                  className="w-full rounded-lg border border-neutral-300 bg-white px-3 py-2 text-sm focus:border-red-700 focus:outline-none"
                >
                  <option value="">Digitar manualmente...</option>
                  {customers.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({formatPhoneDisplay(c.phone)})
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-neutral-700 mb-1">Nome do Cliente *</label>
                <input
                  type="text"
                  required
                  value={fCustomerName}
                  onChange={(e) => setFCustomerName(e.target.value)}
                  className="w-full rounded-lg border border-neutral-300 px-3 py-2 text-sm focus:border-red-700 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-neutral-700 mb-1">WhatsApp *</label>
                <input
                  type="tel"
                  required
                  value={fCustomerPhone}
                  onChange={(e) => setFCustomerPhone(e.target.value)}
                  placeholder="11999998888"
                  className="w-full rounded-lg border border-neutral-300 px-3 py-2 text-sm focus:border-red-700 focus:outline-none"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-neutral-700 mb-1">Valor Pendente (R$) *</label>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  required
                  value={fAmount}
                  onChange={(e) => setFAmount(e.target.value)}
                  className="w-full rounded-lg border border-neutral-300 px-3 py-2 text-sm font-mono-num focus:border-red-700 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-neutral-700 mb-1">Data Vencimento *</label>
                <input
                  type="date"
                  required
                  value={fDueDate}
                  onChange={(e) => setFDueDate(e.target.value)}
                  className="w-full rounded-lg border border-neutral-300 px-3 py-2 text-sm font-mono-num focus:border-red-700 focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-neutral-700 mb-1">Descrição da Compra *</label>
              <input
                type="text"
                required
                value={fDescription}
                onChange={(e) => setFDescription(e.target.value)}
                placeholder="Ex: 2kg Picanha + Linguiça"
                className="w-full rounded-lg border border-neutral-300 px-3 py-2 text-sm focus:border-red-700 focus:outline-none"
              />
            </div>

            {formError && <p className="text-xs font-semibold text-red-700">{formError}</p>}

            <button
              type="submit"
              className="w-full rounded-lg bg-red-700 py-2.5 text-sm font-bold text-white hover:bg-red-800"
            >
              Salvar Fiado
            </button>
          </form>
        </div>
      )}

      {/* Receive Payment Modal */}
      {payTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form
            onSubmit={handlePaySubmit}
            className="w-full max-w-sm rounded-2xl bg-white p-6 shadow-2xl space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-neutral-900">Receber Pagamento de Fiado</h3>
              <button
                type="button"
                onClick={() => setPayTarget(null)}
                className="p-1 text-neutral-400 hover:text-neutral-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <p className="text-xs text-neutral-600">
              Cliente: <strong>{payTarget.customerName}</strong> · Saldo pendente:{' '}
              <strong className="font-mono-num text-red-700">{formatBRL(payTarget.remainingAmount)}</strong>
            </p>
            <div>
              <label className="block text-xs font-semibold text-neutral-700 mb-1">
                Valor Recebido (R$)
              </label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                max={payTarget.remainingAmount}
                required
                value={payAmount}
                onChange={(e) => setPayAmount(e.target.value)}
                className="w-full rounded-lg border border-neutral-300 px-3 py-2 text-base font-bold font-mono-num focus:border-red-700 focus:outline-none"
              />
            </div>
            {formError && <p className="text-xs font-semibold text-red-700">{formError}</p>}
            <button
              type="submit"
              className="w-full rounded-lg bg-emerald-700 py-2.5 text-sm font-bold text-white hover:bg-emerald-800"
            >
              Confirmar Recebimento
            </button>
          </form>
        </div>
      )}

      {/* Customer Create / Edit Modal */}
      {customerModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form
            onSubmit={handleSaveCustomer}
            className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl space-y-4"
          >
            <div className="flex items-center justify-between border-b border-neutral-200 pb-3">
              <h3 className="text-base font-bold text-neutral-900">
                {editingCustomer ? 'Editar Cliente' : 'Cadastrar Cliente'}
              </h3>
              <button
                type="button"
                onClick={() => setCustomerModalOpen(false)}
                className="p-1 text-neutral-400 hover:text-neutral-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div>
              <label className="block text-xs font-semibold text-neutral-700 mb-1">Nome Completo *</label>
              <input
                type="text"
                required
                value={cName}
                onChange={(e) => setCName(e.target.value)}
                className="w-full rounded-lg border border-neutral-300 px-3 py-2 text-sm focus:border-red-700 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-neutral-700 mb-1">WhatsApp (com DDD) *</label>
              <input
                type="tel"
                required
                value={cPhone}
                onChange={(e) => setCPhone(e.target.value)}
                placeholder="11999998888"
                className="w-full rounded-lg border border-neutral-300 px-3 py-2 text-sm focus:border-red-700 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-neutral-700 mb-1">Endereço</label>
              <input
                type="text"
                value={cAddress}
                onChange={(e) => setCAddress(e.target.value)}
                className="w-full rounded-lg border border-neutral-300 px-3 py-2 text-sm focus:border-red-700 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-neutral-700 mb-1">Preferências de Corte / Notas</label>
              <input
                type="text"
                value={cNotes}
                onChange={(e) => setCNotes(e.target.value)}
                placeholder="Ex: Gosta de contrafilé em bifes grossos"
                className="w-full rounded-lg border border-neutral-300 px-3 py-2 text-sm focus:border-red-700 focus:outline-none"
              />
            </div>
            {formError && <p className="text-xs font-semibold text-red-700">{formError}</p>}
            <button
              type="submit"
              className="w-full rounded-lg bg-red-700 py-2.5 text-sm font-bold text-white hover:bg-red-800"
            >
              Salvar Cliente
            </button>
          </form>
        </div>
      )}
    </div>
  );
};
