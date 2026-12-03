import { useMemo, useState } from 'react';
import { CATEGORIES, QUICK_ADD_PACKS } from '../data/catalog.js';
import { Icon } from './Icon.jsx';

export function InventoryTab({
  inventory,
  suggestions = [],
  suggestionsSource = 'local',
  suggestionsProviderName = '',
  hasAnyApiKey = false,
  activeProviderName = 'AI',
  isRefreshingSuggestions = false,
  dismissedCount = 0,
  onRefreshSuggestions,
  onDismissSuggestion,
  onResetDismissed,
  onAddItem,
  onEditItem,
  onRemoveItem
}) {
  const [newName, setNewName] = useState('');
  const [newCategory, setNewCategory] = useState('Kitchen & Home');
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('All');
  const [quickAddCategory, setQuickAddCategory] = useState('All');
  const [showQuickAdd, setShowQuickAdd] = useState(() => inventory.length < 8);
  const [editingId, setEditingId] = useState(null);
  const [editDraft, setEditDraft] = useState({ name: '', category: 'Other' });

  const startEdit = (item) => {
    setEditingId(item.id);
    setEditDraft({ name: item.name, category: item.category });
  };

  const handleSaveEdit = (e, id) => {
    e.preventDefault();
    const cleaned = editDraft.name.trim();
    if (!cleaned) return;
    const ok = onEditItem(id, { name: cleaned, category: editDraft.category });
    if (ok !== false) setEditingId(null);
  };

  const filteredInventory = useMemo(() => {
    return inventory.filter((item) => {
      const matchesSearch = item.name.toLowerCase().includes(search.toLowerCase());
      const matchesCat = categoryFilter === 'All' || item.category === categoryFilter;
      return matchesSearch && matchesCat;
    });
  }, [inventory, search, categoryFilter]);

  const visibleQuickAddChips = useMemo(() => {
    const ownedSet = new Set(inventory.map((i) => i.name.toLowerCase()));
    const entries = [];
    Object.entries(QUICK_ADD_PACKS).forEach(([cat, items]) => {
      if (quickAddCategory === 'All' || quickAddCategory === cat) {
        items.forEach((name) => {
          entries.push({ name, category: cat, alreadyOwned: ownedSet.has(name.toLowerCase()) });
        });
      }
    });
    return entries;
  }, [quickAddCategory, inventory]);

  const showSuggestionsCard = inventory.length > 0 || isRefreshingSuggestions;

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="space-y-1.5">
        <h2 className="font-display text-[30px] sm:text-[34px] text-ink">Owned</h2>
        <p className="text-[15px] text-soft">
          Log what you already have — even everyday basics like pens, notebooks, or a kettle — so checks can spot duplicates and suggest DIY alternatives.
        </p>
      </div>

      {/* 1. Your Items (Add + Search + Filter + List) */}
      <div className="bg-surface rounded-[20px] border border-line p-4 sm:p-5 space-y-4">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            onAddItem(newName, newCategory);
            setNewName('');
          }}
          className="flex flex-col sm:flex-row gap-2.5"
        >
          <label htmlFor="owned-add-name" className="sr-only">
            Item you already own
          </label>
          <input
            id="owned-add-name"
            type="text"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="Add something you own (e.g., Moka pot, Yoga mat)..."
            className="flex-1 min-h-[48px] px-4 py-2.5 rounded-[16px] bg-ground/40 border border-line-strong text-[15px] text-ink placeholder:text-soft/60 focus:outline-none focus:ring-2 focus:ring-moss focus:border-moss"
          />
          <label htmlFor="owned-add-category" className="sr-only">
            Category
          </label>
          <select
            id="owned-add-category"
            value={newCategory}
            onChange={(e) => setNewCategory(e.target.value)}
            className="min-h-[48px] px-3.5 py-2.5 rounded-[16px] bg-ground/40 border border-line-strong text-[14px] font-bold text-ink focus:outline-none focus:ring-2 focus:ring-moss"
          >
            {CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
          <button
            type="submit"
            className="min-h-[48px] px-5 py-2.5 rounded-[16px] bg-moss text-moss-ink text-[15px] font-extrabold hover:opacity-95 transition inline-flex items-center justify-center gap-1.5 shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-apricot"
          >
            <Icon name="plus" className="w-4 h-4" />
            <span>Add</span>
          </button>
        </form>

        <div className="pt-2 border-t border-line space-y-3.5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <h3 className="text-[16px] font-bold text-ink">
              Your items ({inventory.length})
            </h3>
            <div className="relative">
              <Icon
                name="search"
                className="w-4 h-4 text-soft absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
              />
              <label htmlFor="owned-search" className="sr-only">
                Search Owned
              </label>
              <input
                id="owned-search"
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search your stuff..."
                className="w-full sm:w-56 min-h-[44px] pl-10 pr-3.5 py-2 rounded-[16px] bg-ground/40 border border-line-strong text-[14px] text-ink placeholder:text-soft/60 focus:outline-none focus:ring-2 focus:ring-moss focus:border-moss"
              />
            </div>
          </div>

          {inventory.length > 0 && (
            <div className="flex gap-2 overflow-x-auto pb-1">
              {['All', ...CATEGORIES.filter((c) => inventory.some((i) => i.category === c))].map((cat) => (
                <button
                  key={cat}
                  type="button"
                  aria-pressed={categoryFilter === cat}
                  onClick={() => setCategoryFilter(cat)}
                  className={`whitespace-nowrap min-h-[44px] px-3.5 py-2 rounded-full text-[14px] font-bold border transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-moss ${
                    categoryFilter === cat
                      ? 'bg-moss text-moss-ink border-moss'
                      : 'bg-surface text-soft border-line-strong hover:text-ink hover:border-moss'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>
          )}

          {filteredInventory.length === 0 ? (
            <p className="text-[15px] text-soft py-4 text-center">
              {inventory.length === 0
                ? 'Nothing logged yet. Add items you already have above, or tap common essentials below.'
                : 'No matching items found. Try another search or add an item above.'}
            </p>
          ) : (
            <div className="divide-y divide-line">
              {filteredInventory.map((item) => (
                <div key={item.id} className="py-3">
                  {editingId === item.id ? (
                    <form
                      onSubmit={(e) => handleSaveEdit(e, item.id)}
                      className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2"
                    >
                      <label htmlFor={`edit-inv-name-${item.id}`} className="sr-only">
                        Edit item name
                      </label>
                      <input
                        id={`edit-inv-name-${item.id}`}
                        type="text"
                        required
                        value={editDraft.name}
                        onChange={(e) => setEditDraft((d) => ({ ...d, name: e.target.value }))}
                        className="flex-1 min-h-[44px] px-3.5 py-2 rounded-[14px] bg-ground/40 border border-line-strong text-[15px] font-semibold text-ink focus:outline-none focus:ring-2 focus:ring-moss"
                      />
                      <label htmlFor={`edit-inv-cat-${item.id}`} className="sr-only">
                        Edit item category
                      </label>
                      <select
                        id={`edit-inv-cat-${item.id}`}
                        value={editDraft.category}
                        onChange={(e) => setEditDraft((d) => ({ ...d, category: e.target.value }))}
                        className="min-h-[44px] px-3 py-2 rounded-[14px] bg-ground/40 border border-line-strong text-[14px] font-semibold text-ink focus:outline-none focus:ring-2 focus:ring-moss"
                      >
                        {CATEGORIES.map((c) => (
                          <option key={c} value={c}>
                            {c}
                          </option>
                        ))}
                      </select>
                      <div className="flex items-center gap-2">
                        <button
                          type="submit"
                          className="min-h-[44px] px-4 py-2 rounded-[14px] bg-moss text-moss-ink text-[14px] font-bold hover:opacity-95 transition"
                        >
                          Save
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingId(null)}
                          className="min-h-[44px] px-3.5 py-2 rounded-[14px] border border-line-strong text-[14px] font-semibold text-soft hover:text-ink transition"
                        >
                          Cancel
                        </button>
                      </div>
                    </form>
                  ) : (
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-[16px] font-bold text-ink truncate">{item.name}</div>
                        <div className="text-[14px] text-soft">{item.category}</div>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => startEdit(item)}
                          className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center text-soft hover:text-ink rounded-xl transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-moss"
                          title="Edit item"
                          aria-label={`Edit ${item.name}`}
                        >
                          <Icon name="edit" className="w-5 h-5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onRemoveItem(item)}
                          className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center text-soft hover:text-clay rounded-xl transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-clay"
                          title="Remove item (can undo)"
                          aria-label={`Remove ${item.name}`}
                        >
                          <Icon name="trash" className="w-5 h-5" />
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* 2. Collapsible Quick-Add Essentials (Starter Packs) */}
      <div className="bg-surface rounded-[20px] border border-line p-4 sm:p-5 space-y-3.5">
        <button
          type="button"
          aria-expanded={showQuickAdd}
          onClick={() => setShowQuickAdd(!showQuickAdd)}
          className="w-full min-h-[44px] flex items-center justify-between gap-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-moss rounded-xl"
        >
          <div>
            <h3 className="text-[16px] font-bold text-ink">Quick-add essentials</h3>
            <p className="text-[14px] text-soft mt-0.5">
              Tap common items you already own to build your list fast.
            </p>
          </div>
          <Icon
            name="chevronDown"
            className={`w-5 h-5 text-soft shrink-0 transition-transform ${showQuickAdd ? 'rotate-180' : ''}`}
          />
        </button>

        {showQuickAdd && (
          <div className="space-y-3 pt-1">
            <div className="flex gap-2 overflow-x-auto pb-1">
              {['All', ...Object.keys(QUICK_ADD_PACKS)].map((cat) => {
                const count =
                  cat === 'All' ? Object.values(QUICK_ADD_PACKS).flat().length : QUICK_ADD_PACKS[cat].length;
                return (
                  <button
                    key={cat}
                    type="button"
                    aria-pressed={quickAddCategory === cat}
                    onClick={() => setQuickAddCategory(cat)}
                    className={`whitespace-nowrap min-h-[44px] px-3.5 py-2 rounded-full text-[14px] font-bold border transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-moss ${
                      quickAddCategory === cat
                        ? 'bg-moss text-moss-ink border-moss'
                        : 'bg-surface text-soft border-line-strong hover:text-ink hover:border-moss'
                    }`}
                  >
                    {cat} ({count})
                  </button>
                );
              })}
            </div>

            <div className="flex flex-wrap gap-2">
              {visibleQuickAddChips.map((chip) => (
                <button
                  key={chip.name}
                  type="button"
                  disabled={chip.alreadyOwned}
                  onClick={() => onAddItem(chip.name, chip.category)}
                  style={
                    chip.alreadyOwned
                      ? { backgroundColor: 'color-mix(in srgb, var(--leaf) 18%, var(--surface))' }
                      : undefined
                  }
                  className={`min-h-[44px] px-3.5 py-2 rounded-full text-[14px] font-semibold border transition inline-flex items-center gap-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-moss ${
                    chip.alreadyOwned
                      ? 'text-moss border-leaf cursor-default'
                      : 'bg-surface text-ink border-line-strong hover:border-moss'
                  }`}
                >
                  <Icon name={chip.alreadyOwned ? 'check' : 'plus'} className="w-4 h-4 shrink-0" />
                  <span>{chip.name}</span>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* 3. Likely Also Own (Smart Suggestions) */}
      {showSuggestionsCard && (
        <div className="bg-surface rounded-[20px] border border-line p-4 sm:p-5 space-y-3.5">
          <div className="flex items-start sm:items-center justify-between gap-2.5">
            <div className="min-w-0 space-y-0.5">
              <div className="flex flex-wrap items-center gap-2">
                <Icon
                  name={suggestionsSource === 'ai' ? 'sparkles' : 'lightbulb'}
                  className="w-5 h-5 text-moss shrink-0"
                />
                <h3 className="text-[16px] font-bold text-ink">Likely also own</h3>
                {suggestionsSource === 'ai' && (
                  <span className="px-2.5 py-0.5 rounded-full bg-apricot text-apricot-ink text-[13px] font-bold">
                    AI{suggestionsProviderName ? ` · ${suggestionsProviderName}` : ''}
                  </span>
                )}
              </div>
              <p className="text-[14px] text-soft">
                {isRefreshingSuggestions
                  ? `Finding unlogged staples with ${activeProviderName}…`
                  : 'Everyday items you probably already have — tap to add, or × to dismiss.'}
              </p>
            </div>

            {onRefreshSuggestions && (
              <button
                type="button"
                onClick={onRefreshSuggestions}
                disabled={isRefreshingSuggestions || inventory.length === 0}
                title={
                  hasAnyApiKey
                    ? `Generate fresh suggestions with ${activeProviderName} based on Owned`
                    : 'Shuffle built-in suggestions based on Owned'
                }
                className="shrink-0 min-h-[44px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-[16px] bg-surface border border-line-strong hover:border-moss text-ink text-[14px] font-bold disabled:opacity-50 disabled:cursor-not-allowed transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-moss"
              >
                <Icon name="refresh" className="w-4 h-4" />
                <span>{isRefreshingSuggestions ? 'Refreshing…' : 'Refresh'}</span>
              </button>
            )}
          </div>

          {isRefreshingSuggestions && suggestions.length === 0 ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5" aria-busy="true">
              {[0, 1, 2, 3].map((idx) => (
                <div
                  key={idx}
                  className="h-16 rounded-[16px] bg-ground/50 border border-line"
                />
              ))}
            </div>
          ) : suggestions.length > 0 ? (
            <div
              className={`grid grid-cols-1 sm:grid-cols-2 gap-2.5 transition-opacity ${
                isRefreshingSuggestions ? 'opacity-60 pointer-events-none' : ''
              }`}
            >
              {suggestions.map((sug) => (
                <div
                  key={sug.name}
                  className="flex items-stretch rounded-[16px] bg-ground/40 border border-line-strong hover:border-moss transition overflow-hidden"
                >
                  <button
                    type="button"
                    onClick={() => onAddItem(sug.name, sug.category)}
                    className="flex-1 min-w-0 min-h-[56px] flex items-center justify-between gap-2 p-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-moss"
                  >
                    <div className="min-w-0">
                      <div className="text-[15px] font-bold text-ink truncate">+ {sug.name}</div>
                      <div className="text-[13px] text-soft line-clamp-1">{sug.reason}</div>
                    </div>
                    <span className="shrink-0 px-2.5 py-1 rounded-full bg-surface border border-line-strong text-moss text-[13px] font-bold">
                      Add
                    </span>
                  </button>
                  {onDismissSuggestion && (
                    <button
                      type="button"
                      onClick={() => onDismissSuggestion(sug.name)}
                      aria-label={`Dismiss ${sug.name}`}
                      title="I don't own this"
                      className="shrink-0 min-w-[44px] flex items-center justify-center border-l border-line-strong text-soft hover:text-clay transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-clay"
                    >
                      <Icon name="x" className="w-4 h-4" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          ) : (
            <p className="text-[14px] text-soft py-2">
              All caught up for now — tap <strong className="text-ink">Refresh</strong> for new ideas based on your Owned list.
            </p>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[13px] text-soft">
            <span>
              {hasAnyApiKey
                ? `Refresh uses ${activeProviderName} to suggest unlogged staples.`
                : 'Built-in coach · Add an AI key in Settings for tailored suggestions.'}
            </span>
            {dismissedCount > 0 && onResetDismissed && (
              <button
                type="button"
                onClick={onResetDismissed}
                className="min-h-[44px] inline-flex items-center font-bold text-moss underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-moss rounded-lg px-1"
              >
                {dismissedCount} dismissed · Reset
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
