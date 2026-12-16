import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownUp,
  CheckCircle2,
  Edit3,
  History,
  PackagePlus,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import {
  CATEGORY_LABELS,
  Product,
  ProductCategory,
  ProductCost,
  ProductUnit,
  StockMovement,
} from '../types/butcher';
import { CUT_IMAGES } from '../lib/catalogSeed';
import { formatBRL, formatQuantity } from '../lib/format';
import {
  adjustProductStock,
  removeProduct,
  saveProduct,
} from '../lib/butcherService';
import { ProductImage } from './ProductImage';

interface InventoryViewProps {
  products: Product[];
  productCosts: Record<string, ProductCost>;
  movements: StockMovement[];
  operatorUid: string;
  operatorName: string;
  isAdmin: boolean;
}

const IMAGE_PRESETS = [
  { label: 'Picanha / Corte Nobre', url: CUT_IMAGES.picanha },
  { label: 'Costela / Osso', url: CUT_IMAGES.costela },
  { label: 'Linguiça Artesanal', url: CUT_IMAGES.linguica },
  { label: 'Frango / Aves', url: CUT_IMAGES.frango },
  { label: 'Sem Foto (Ícone Corte)', url: '' },
];

export const InventoryView: React.FC<InventoryViewProps> = ({
  products,
  productCosts,
  movements,
  operatorUid,
  operatorName,
  isAdmin,
}) => {
  const [search, setSearch] = useState('');
  const [filterMode, setFilterMode] = useState<'all' | 'low' | 'movements'>('all');

  // Product Form Modal
  const [formOpen, setFormOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [name, setName] = useState('');
  const [sku, setSku] = useState('');
  const [category, setCategory] = useState<ProductCategory>('bovinos');
  const [unit, setUnit] = useState<ProductUnit>('kg');
  const [price, setPrice] = useState('');
  const [costPrice, setCostPrice] = useState('');
  const [supplier, setSupplier] = useState('');
  const [stock, setStock] = useState('');
  const [minStock, setMinStock] = useState('5');
  const [description, setDescription] = useState('');
  const [imageUrl, setImageUrl] = useState<string>(CUT_IMAGES.picanha);
  const [active, setActive] = useState(true);
  const [featured, setFeatured] = useState(false);
  const [saving, setSaving] = useState(false);

  // Stock Adjust Modal
  const [adjustTarget, setAdjustTarget] = useState<Product | null>(null);
  const [adjustType, setAdjustType] = useState<'entrada' | 'ajuste' | 'perda'>('entrada');
  const [adjustQty, setAdjustQty] = useState('10');
  const [adjustNote, setAdjustNote] = useState('');

  const lowStockProducts = useMemo(
    () => products.filter((p) => p.stock <= p.minStock),
    [products]
  );

  const filteredProducts = useMemo(() => {
    return products.filter((p) => {
      if (filterMode === 'low' && p.stock > p.minStock) return false;
      if (search.trim()) {
        const q = search.trim().toLowerCase();
        return (
          p.name.toLowerCase().includes(q) ||
          p.sku.toLowerCase().includes(q) ||
          CATEGORY_LABELS[p.category].toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [products, filterMode, search]);

  const openCreateModal = () => {
    setEditingProduct(null);
    setName('');
    setSku(`CUT-${String(products.length + 1).padStart(3, '0')}`);
    setCategory('bovinos');
    setUnit('kg');
    setPrice('');
    setCostPrice('');
    setSupplier('');
    setStock('15');
    setMinStock('5');
    setDescription('');
    setImageUrl(CUT_IMAGES.picanha);
    setActive(true);
    setFeatured(false);
    setFormOpen(true);
  };

  const openEditModal = (p: Product) => {
    const cost = productCosts[p.id];
    setEditingProduct(p);
    setName(p.name);
    setSku(p.sku);
    setCategory(p.category);
    setUnit(p.unit);
    setPrice(String(p.price));
    setCostPrice(cost ? String(cost.costPrice) : '0');
    setSupplier(cost ? cost.supplier : '');
    setStock(String(p.stock));
    setMinStock(String(p.minStock));
    setDescription(p.description);
    setImageUrl(p.imageUrl);
    setActive(p.active);
    setFeatured(p.featured);
    setFormOpen(true);
  };

  const handleSaveProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await saveProduct({
        id: editingProduct?.id,
        name,
        sku,
        category,
        unit,
        price: parseFloat(price.replace(',', '.')) || 1,
        costPrice: parseFloat(costPrice.replace(',', '.')) || 0,
        supplier,
        stock: parseFloat(stock.replace(',', '.')) || 0,
        minStock: parseFloat(minStock.replace(',', '.')) || 0,
        description,
        imageUrl,
        active,
        featured,
        isNew: !editingProduct,
      });
      setFormOpen(false);
    } finally {
      setSaving(false);
    }
  };

  const handleAdjustSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adjustTarget) return;
    const raw = parseFloat(adjustQty.replace(',', '.')) || 0;
    if (raw === 0) return;
    const delta = adjustType === 'perda' ? -Math.abs(raw) : raw;
    await adjustProductStock({
      product: adjustTarget,
      delta,
      type: adjustType,
      note: adjustNote,
      operatorUid,
      operatorName,
    });
    setAdjustTarget(null);
    setAdjustNote('');
  };

  return (
    <div className="mx-auto max-w-[1440px] px-4 sm:px-6 py-6 space-y-6">
      {/* Header & Primary Action */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-neutral-900">
            Estoque de Carnes &amp; Catálogo
          </h1>
          <p className="text-sm text-neutral-500">
            Controle em tempo real, alertas de reposição e cadastro de novos cortes.
          </p>
        </div>
        <button
          type="button"
          onClick={openCreateModal}
          className="inline-flex items-center justify-center gap-2 rounded-lg bg-red-700 px-4 py-2.5 text-sm font-bold text-white hover:bg-red-800 transition-colors whitespace-nowrap shrink-0"
        >
          <Plus className="h-4 w-4" />
          Cadastrar Produto
        </button>
      </div>

      {/* Low Stock Alert Strip */}
      {lowStockProducts.length > 0 && (
        <div className="rounded-xl border border-red-200 bg-red-50 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <AlertTriangle className="h-5 w-5 text-red-700 shrink-0 mt-0.5" />
            <div>
              <p className="text-sm font-bold text-red-900">
                Alerta de Estoque Baixo: {lowStockProducts.length}{' '}
                {lowStockProducts.length === 1 ? 'corte precisa' : 'cortes precisam'} de reposição
              </p>
              <p className="mt-0.5 text-xs text-red-800">
                {lowStockProducts.map((p) => `${p.name} (${formatQuantity(p.stock, p.unit)})`).join(' · ')}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setFilterMode(filterMode === 'low' ? 'all' : 'low')}
            className="rounded-lg border border-red-300 bg-white px-3 py-1.5 text-xs font-bold text-red-800 hover:bg-red-100 whitespace-nowrap shrink-0"
          >
            {filterMode === 'low' ? 'Ver Todos' : 'Filtrar Alertas'}
          </button>
        </div>
      )}

      {/* Filter Toolbar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setFilterMode('all')}
            className={`rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors ${
              filterMode === 'all'
                ? 'bg-red-700 text-white'
                : 'bg-white border border-neutral-200 text-neutral-700 hover:bg-neutral-50'
            }`}
          >
            Todos ({products.length})
          </button>
          <button
            type="button"
            onClick={() => setFilterMode('low')}
            className={`rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors ${
              filterMode === 'low'
                ? 'bg-red-700 text-white'
                : 'bg-white border border-neutral-200 text-neutral-700 hover:bg-neutral-50'
            }`}
          >
            Estoque Baixo ({lowStockProducts.length})
          </button>
          <button
            type="button"
            onClick={() => setFilterMode('movements')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors ${
              filterMode === 'movements'
                ? 'bg-red-700 text-white'
                : 'bg-white border border-neutral-200 text-neutral-700 hover:bg-neutral-50'
            }`}
          >
            <History className="h-3.5 w-3.5" />
            Movimentações
          </button>
        </div>

        {filterMode !== 'movements' && (
          <div className="relative w-full sm:w-72">
            <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-neutral-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar produto ou SKU..."
              className="w-full rounded-lg border border-neutral-300 bg-white pl-9 pr-3 py-2 text-sm focus:border-red-700 focus:outline-none"
            />
          </div>
        )}
      </div>

      {/* Main Content */}
      {filterMode === 'movements' ? (
        <div className="overflow-hidden rounded-xl border border-neutral-200 bg-white">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-neutral-200 bg-neutral-50 text-xs font-semibold text-neutral-600">
                <tr>
                  <th className="px-4 py-3">Produto</th>
                  <th className="px-4 py-3">Tipo</th>
                  <th className="px-4 py-3 text-right">Qtd.</th>
                  <th className="px-4 py-3">Observação</th>
                  <th className="px-4 py-3">Operador</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100">
                {movements.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-8 text-center text-neutral-500">
                      Nenhuma movimentação registrada ainda.
                    </td>
                  </tr>
                ) : (
                  movements.map((m) => (
                    <tr key={m.id} className="hover:bg-neutral-50">
                      <td className="px-4 py-3 font-semibold text-neutral-900">{m.productName}</td>
                      <td className="px-4 py-3 capitalize text-neutral-700">{m.type}</td>
                      <td
                        className={`px-4 py-3 text-right font-mono-num font-bold ${
                          m.quantityDelta >= 0 ? 'text-emerald-700' : 'text-red-700'
                        }`}
                      >
                        {m.quantityDelta >= 0 ? '+' : ''}
                        {m.quantityDelta}
                      </td>
                      <td className="px-4 py-3 text-neutral-600">{m.note}</td>
                      <td className="px-4 py-3 text-neutral-500">{m.operatorName}</td>
                    </tr>
                  ))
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
                  <th className="px-4 py-3">Corte / SKU</th>
                  <th className="px-4 py-3">Categoria</th>
                  <th className="px-4 py-3 text-right">Venda</th>
                  <th className="px-4 py-3 text-right">Custo</th>
                  <th className="px-4 py-3 text-right">Estoque</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100">
                {filteredProducts.map((p) => {
                  const cost = productCosts[p.id];
                  const isOut = p.stock <= 0;
                  const isLow = p.stock > 0 && p.stock <= p.minStock;
                  return (
                    <tr key={p.id} className="hover:bg-neutral-50/70">
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-3">
                          <div className="h-10 w-12 overflow-hidden rounded-lg border border-neutral-200 shrink-0">
                            <ProductImage src={p.imageUrl} alt={p.name} category={p.category} />
                          </div>
                          <div>
                            <p className="font-bold text-neutral-900">{p.name}</p>
                            <p className="text-xs text-neutral-500 font-mono-num">
                              {p.sku} · {p.active ? 'Na Vitrine' : 'Oculto na Vitrine'}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3 text-neutral-600">{CATEGORY_LABELS[p.category]}</td>
                      <td className="px-4 py-3 text-right font-mono-num font-bold text-neutral-900">
                        {formatBRL(p.price)}/{p.unit}
                      </td>
                      <td className="px-4 py-3 text-right font-mono-num text-neutral-500">
                        {cost ? formatBRL(cost.costPrice) : '-'}
                      </td>
                      <td className="px-4 py-3 text-right font-mono-num font-bold">
                        <span className={isOut || isLow ? 'text-red-700' : 'text-neutral-900'}>
                          {formatQuantity(p.stock, p.unit)}
                        </span>
                        <span className="block text-[11px] font-normal text-neutral-400">
                          Mín: {formatQuantity(p.minStock, p.unit)}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        {isOut ? (
                          <span className="inline-flex items-center gap-1 text-xs font-bold text-red-700">
                            <AlertTriangle className="h-3.5 w-3.5" />
                            Esgotado
                          </span>
                        ) : isLow ? (
                          <span className="inline-flex items-center gap-1 text-xs font-bold text-amber-700">
                            <AlertTriangle className="h-3.5 w-3.5" />
                            Estoque Baixo
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700">
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            Normal
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              setAdjustTarget(p);
                              setAdjustType('entrada');
                              setAdjustQty('10');
                            }}
                            className="inline-flex items-center gap-1 rounded-md border border-neutral-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-neutral-700 hover:bg-neutral-50"
                          >
                            <ArrowDownUp className="h-3.5 w-3.5 text-red-700" />
                            Repor
                          </button>
                          <button
                            type="button"
                            onClick={() => openEditModal(p)}
                            className="rounded-md border border-neutral-200 p-1.5 text-neutral-600 hover:bg-neutral-100"
                            aria-label="Editar produto"
                          >
                            <Edit3 className="h-3.5 w-3.5" />
                          </button>
                          {isAdmin && (
                            <button
                              type="button"
                              onClick={() => removeProduct(p.id)}
                              className="rounded-md border border-neutral-200 p-1.5 text-neutral-400 hover:text-red-700"
                              aria-label="Excluir produto"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Create / Edit Product Modal */}
      {formOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form
            onSubmit={handleSaveProduct}
            className="w-full max-w-xl rounded-2xl bg-white p-6 shadow-2xl max-h-[90vh] overflow-y-auto space-y-4"
          >
            <div className="flex items-center justify-between border-b border-neutral-200 pb-3">
              <div className="flex items-center gap-2">
                <PackagePlus className="h-5 w-5 text-red-700" />
                <h3 className="text-lg font-bold text-neutral-900">
                  {editingProduct ? 'Editar Corte / Produto' : 'Cadastrar Novo Produto'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setFormOpen(false)}
                className="p-1 text-neutral-400 hover:text-neutral-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-neutral-700 mb-1">Nome do Corte *</label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Ex: Fraldinha Red Angus"
                  className="w-full rounded-lg border border-neutral-300 px-3 py-2 text-sm focus:border-red-700 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-neutral-700 mb-1">SKU *</label>
                <input
                  type="text"
                  required
                  value={sku}
                  onChange={(e) => setSku(e.target.value)}
                  placeholder="BOV-009"
                  className="w-full rounded-lg border border-neutral-300 px-3 py-2 text-sm font-mono-num focus:border-red-700 focus:outline-none"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="col-span-2">
                <label className="block text-xs font-semibold text-neutral-700 mb-1">Categoria</label>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value as ProductCategory)}
                  className="w-full rounded-lg border border-neutral-300 bg-white px-3 py-2 text-sm focus:border-red-700 focus:outline-none"
                >
                  {(Object.keys(CATEGORY_LABELS) as ProductCategory[]).map((c) => (
                    <option key={c} value={c}>
                      {CATEGORY_LABELS[c]}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-neutral-700 mb-1">Unidade</label>
                <select
                  value={unit}
                  onChange={(e) => setUnit(e.target.value as ProductUnit)}
                  className="w-full rounded-lg border border-neutral-300 bg-white px-3 py-2 text-sm focus:border-red-700 focus:outline-none"
                >
                  <option value="kg">Por Quilo (kg)</option>
                  <option value="un">Unidade (un)</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-neutral-700 mb-1">Preço Venda (R$) *</label>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  required
                  value={price}
                  onChange={(e) => setPrice(e.target.value)}
                  className="w-full rounded-lg border border-neutral-300 px-3 py-2 text-sm font-mono-num focus:border-red-700 focus:outline-none"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div>
                <label className="block text-xs font-semibold text-neutral-700 mb-1">Custo (R$)</label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={costPrice}
                  onChange={(e) => setCostPrice(e.target.value)}
                  className="w-full rounded-lg border border-neutral-300 px-3 py-2 text-sm font-mono-num focus:border-red-700 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-neutral-700 mb-1">Estoque Atual *</label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  required
                  value={stock}
                  onChange={(e) => setStock(e.target.value)}
                  className="w-full rounded-lg border border-neutral-300 px-3 py-2 text-sm font-mono-num focus:border-red-700 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-neutral-700 mb-1">Alerta Mínimo *</label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  required
                  value={minStock}
                  onChange={(e) => setMinStock(e.target.value)}
                  className="w-full rounded-lg border border-neutral-300 px-3 py-2 text-sm font-mono-num focus:border-red-700 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-neutral-700 mb-1">Fornecedor</label>
                <input
                  type="text"
                  value={supplier}
                  onChange={(e) => setSupplier(e.target.value)}
                  placeholder="Frigorífico..."
                  className="w-full rounded-lg border border-neutral-300 px-3 py-2 text-sm focus:border-red-700 focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-neutral-700 mb-1">Descrição na Vitrine</label>
              <textarea
                rows={2}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Sugestão de preparo, marmoreio, corte na hora..."
                className="w-full rounded-lg border border-neutral-300 px-3 py-2 text-sm focus:border-red-700 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-neutral-700 mb-1">
                Foto do Corte (Preset do Estúdio)
              </label>
              <select
                value={imageUrl}
                onChange={(e) => setImageUrl(e.target.value)}
                className="w-full rounded-lg border border-neutral-300 bg-white px-3 py-2 text-sm focus:border-red-700 focus:outline-none"
              >
                {IMAGE_PRESETS.map((preset) => (
                  <option key={preset.label} value={preset.url}>
                    {preset.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-wrap items-center gap-6 pt-1">
              <label className="inline-flex items-center gap-2 text-xs font-semibold text-neutral-700">
                <input
                  type="checkbox"
                  checked={active}
                  onChange={(e) => setActive(e.target.checked)}
                  className="h-4 w-4 accent-red-700"
                />
                Visível na Vitrine Online
              </label>
              <label className="inline-flex items-center gap-2 text-xs font-semibold text-neutral-700">
                <input
                  type="checkbox"
                  checked={featured}
                  onChange={(e) => setFeatured(e.target.checked)}
                  className="h-4 w-4 accent-red-700"
                />
                Destaque no Catálogo
              </label>
            </div>

            <div className="flex justify-end gap-2 border-t border-neutral-200 pt-4">
              <button
                type="button"
                onClick={() => setFormOpen(false)}
                className="rounded-lg border border-neutral-300 px-4 py-2 text-sm font-semibold text-neutral-700 hover:bg-neutral-50"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={saving}
                className="rounded-lg bg-red-700 px-5 py-2 text-sm font-bold text-white hover:bg-red-800 disabled:opacity-60"
              >
                {saving ? 'Salvando...' : 'Salvar Produto'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Stock Adjustment Modal */}
      {adjustTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form
            onSubmit={handleAdjustSubmit}
            className="w-full max-w-sm rounded-2xl bg-white p-6 shadow-2xl space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-neutral-900">
                Movimentar Estoque
              </h3>
              <button
                type="button"
                onClick={() => setAdjustTarget(null)}
                className="p-1 text-neutral-400 hover:text-neutral-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <p className="text-xs text-neutral-600">
              {adjustTarget.name} · Atual:{' '}
              <strong className="font-mono-num">
                {formatQuantity(adjustTarget.stock, adjustTarget.unit)}
              </strong>
            </p>

            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  { id: 'entrada', label: 'Entrada (+)' },
                  { id: 'ajuste', label: 'Ajuste (+/-)' },
                  { id: 'perda', label: 'Quebra (-)' },
                ] as const
              ).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setAdjustType(t.id)}
                  className={`rounded-lg border py-2 text-xs font-semibold ${
                    adjustType === t.id
                      ? 'border-red-700 bg-red-50 text-red-900'
                      : 'border-neutral-200 text-neutral-700'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            <div>
              <label className="block text-xs font-semibold text-neutral-700 mb-1">
                Quantidade ({adjustTarget.unit})
              </label>
              <input
                type="number"
                step="0.01"
                required
                value={adjustQty}
                onChange={(e) => setAdjustQty(e.target.value)}
                className="w-full rounded-lg border border-neutral-300 px-3 py-2 text-sm font-mono-num focus:border-red-700 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-neutral-700 mb-1">
                Motivo / Nota Fiscal
              </label>
              <input
                type="text"
                value={adjustNote}
                onChange={(e) => setAdjustNote(e.target.value)}
                placeholder="Ex: Chegada frigorífico lote 42"
                className="w-full rounded-lg border border-neutral-300 px-3 py-2 text-sm focus:border-red-700 focus:outline-none"
              />
            </div>

            <button
              type="submit"
              className="w-full rounded-lg bg-red-700 py-2.5 text-sm font-bold text-white hover:bg-red-800"
            >
              Confirmar Movimentação
            </button>
          </form>
        </div>
      )}
    </div>
  );
};
