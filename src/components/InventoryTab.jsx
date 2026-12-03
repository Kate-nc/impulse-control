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

  const showSuggestionsCard =
    inventory.length > 0 || isRefreshingSuggestions;

  return (
    <div className="space-y-6">
      {/* Add Custom Item */}
      <div className="bg-white dark:bg-zinc-900 rounded-3xl border border-stone-200 dark:border-zinc-800 p-5 shadow-sm space-y-4">
        <div>
          <h2 className="text-xl font-extrabold text-zinc-900 dark:text-white">What I Already Own</h2>
          <p className="text-xs text-stone-600 dark:text-zinc-400">
            Log what you already have—even everyday basics like pens, notebooks, or a kettle—so reality checks can spot duplicates and suggest DIY alternatives.
          </p>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            onAddItem(newName, newCategory);
            setNewName('');
          }}
          className="flex flex-col sm:flex-row gap-2"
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
            className="flex-1 px-4 py-2.5 rounded-xl bg-stone-50 dark:bg-zinc-800 border border-stone-200 dark:border-zinc-700 text-sm text-zinc-900 dark:text-white placeholder:text-stone-400 dark:placeholder:text-zinc-500 focus:outline-none focus:ring-2 focus:ring-zinc-900 dark:focus:ring-zinc-300"
          />
          <label htmlFor="owned-add-category" className="sr-only">
            Category
          </label>
          <select
            id="owned-add-category"
            value={newCategory}
            onChange={(e) => setNewCategory(e.target.value)}
            className="px-3 py-2.5 rounded-xl bg-stone-50 dark:bg-zinc-800 border border-stone-200 dark:border-zinc-700 text-xs font-bold text-zinc-800 dark:text-zinc-200"
          >
            {CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
          <button
            type="submit"
            className="px-4 py-2.5 rounded-xl bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 text-xs font-extrabold hover:bg-zinc-800 dark:hover:bg-white transition flex items-center justify-center gap-1"
          >
            <Icon name="plus" className="w-4 h-4" />
            <span>Add</span>
          </button>
        </form>
      </div>

      {/* Likely Also Own (Smart Suggestions) */}
      {showSuggestionsCard && (
        <div className="bg-amber-50/80 dark:bg-amber-950/30 rounded-3xl border border-amber-200/90 dark:border-amber-900/70 p-5 space-y-3.5">
          <div className="flex items-start sm:items-center justify-between gap-2">
            <div className="min-w-0 space-y-0.5">
              <div className="flex flex-wrap items-center gap-1.5">
                <Icon
                  name={suggestionsSource === 'ai' ? 'sparkles' : 'lightbulb'}
                  className="w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0"
                />
                <h3 className="text-xs font-extrabold uppercase tracking-wider text-amber-950 dark:text-amber-200">
                  Likely Also Own
                </h3>
                {suggestionsSource === 'ai' && (
                  <span className="px-2 py-0.5 rounded-full bg-amber-200/70 dark:bg-amber-900/70 text-amber-950 dark:text-amber-200 text-[10px] font-bold">
                    AI{suggestionsProviderName ? ` · ${suggestionsProviderName}` : ''}
                  </span>
                )}
              </div>
              <p className="text-[11px] text-amber-900/80 dark:text-amber-300/80">
                {isRefreshingSuggestions
                  ? `Finding unlogged staples with ${activeProviderName}...`
                  : 'Everyday items you probably already have — tap to log, or × to dismiss.'}
              </p>
            </div>

            {onRefreshSuggestions && (
              <button
                type="button"
                onClick={onRefreshSuggestions}
                disabled={isRefreshingSuggestions || inventory.length === 0}
                title={
                  hasAnyApiKey
                    ? `Generate fresh suggestions with ${activeProviderName} based on your inventory`
                    : 'Shuffle offline suggestions based on your inventory'
                }
                className="shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white dark:bg-zinc-900 border border-amber-300/90 dark:border-amber-800 text-amber-950 dark:text-amber-200 text-xs font-bold hover:bg-amber-100/70 dark:hover:bg-amber-900/50 disabled:opacity-50 disabled:cursor-not-allowed transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500"
              >
                <Icon
                  name="refresh"
                  className={`w-3.5 h-3.5 ${isRefreshingSuggestions ? 'animate-spin' : ''}`}
                />
                <span>{isRefreshingSuggestions ? 'Refreshing...' : 'Refresh'}</span>
              </button>
            )}
          </div>

          {isRefreshingSuggestions && suggestions.length === 0 ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2" aria-busy="true">
              {[0, 1, 2, 3].map((idx) => (
                <div
                  key={idx}
                  className="h-14 rounded-2xl bg-white/70 dark:bg-zinc-900/70 border border-amber-200/60 dark:border-amber-900/50 animate-pulse"
                />
              ))}
            </div>
          ) : suggestions.length > 0 ? (
            <div
              className={`grid grid-cols-1 sm:grid-cols-2 gap-2 transition-opacity ${
                isRefreshingSuggestions ? 'opacity-60 pointer-events-none' : ''
              }`}
            >
              {suggestions.map((sug) => (
                <div
                  key={sug.name}
                  className="flex items-stretch rounded-2xl bg-white dark:bg-zinc-900 border border-amber-200/80 dark:border-amber-900/60 hover:border-amber-400 dark:hover:border-amber-700 transition overflow-hidden"
                >
                  <button
                    type="button"
                    onClick={() => onAddItem(sug.name, sug.category)}
                    className="flex-1 min-w-0 flex items-center justify-between gap-2 p-3 text-left group focus-visible:outline-none focus-visible:bg-amber-50/70 dark:focus-visible:bg-amber-950/40"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-zinc-900 dark:text-white group-hover:text-amber-950 dark:group-hover:text-amber-200 truncate">
                        + {sug.name}
                      </div>
                      <div className="text-[11px] text-stone-600 dark:text-zinc-400 line-clamp-1">
                        {sug.reason}
                      </div>
                    </div>
                    <span className="shrink-0 px-2 py-1 rounded-lg bg-amber-100 dark:bg-amber-900/60 text-amber-900 dark:text-amber-200 text-[10px] font-bold group-hover:bg-amber-200 dark:group-hover:bg-amber-800/80 transition">
                      Add
                    </span>
                  </button>
                  {onDismissSuggestion && (
                    <button
                      type="button"
                      onClick={() => onDismissSuggestion(sug.name)}
                      aria-label={`Dismiss ${sug.name}`}
                      title="I don't own this"
                      className="shrink-0 px-2.5 flex items-center justify-center border-l border-amber-100 dark:border-amber-900/50 text-stone-400 dark:text-zinc-500 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50/70 dark:hover:bg-rose-950/40 transition focus-visible:outline-none focus-visible:bg-rose-50 dark:focus-visible:bg-rose-950/50"
                    >
                      <Icon name="x" className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          ) : (
            <p className="text-xs text-amber-900/80 dark:text-amber-200/80 py-2">
              All caught up for now — tap <span className="font-bold">Refresh</span> to generate new ideas based on your inventory.
            </p>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5 text-[11px] text-amber-900/75 dark:text-amber-300/75">
            <span>
              {hasAnyApiKey
                ? `Refresh uses ${activeProviderName} to suggest unlogged staples.`
                : 'Offline mode · Add an AI key in Settings for tailored suggestions.'}
            </span>
            {dismissedCount > 0 && onResetDismissed && (
              <button
                type="button"
                onClick={onResetDismissed}
                className="font-semibold underline underline-offset-2 hover:text-amber-950 dark:hover:text-amber-100 transition"
              >
                {dismissedCount} dismissed · Reset
              </button>
            )}
          </div>
        </div>
      )}

      {/* Current Inventory List */}
      <div className="bg-white dark:bg-zinc-900 rounded-3xl border border-stone-200 dark:border-zinc-800 p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <h3 className="text-sm font-extrabold text-zinc-900 dark:text-white">
            Your Saved Inventory ({inventory.length})
          </h3>
          <div className="relative">
            <Icon
              name="search"
              className="w-3.5 h-3.5 text-stone-500 dark:text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2"
            />
            <label htmlFor="owned-search" className="sr-only">
              Search your inventory
            </label>
            <input
              id="owned-search"
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search your stuff..."
              className="w-full sm:w-52 pl-8 pr-3 py-1.5 rounded-xl bg-stone-50 dark:bg-zinc-800 border border-stone-200 dark:border-zinc-700 text-xs text-zinc-900 dark:text-white placeholder:text-stone-400 dark:placeholder:text-zinc-500 focus:outline-none focus:ring-2 focus:ring-zinc-900 dark:focus:ring-zinc-300"
            />
          </div>
        </div>

        {inventory.length > 0 && (
          <div className="flex gap-1.5 overflow-x-auto pb-1">
            {['All', ...CATEGORIES.filter((c) => inventory.some((i) => i.category === c))].map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategoryFilter(cat)}
                className={`whitespace-nowrap px-2.5 py-1 rounded-lg text-[11px] font-bold border transition ${
                  categoryFilter === cat
                    ? 'bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 border-zinc-900 dark:border-zinc-100'
                    : 'bg-stone-50 dark:bg-zinc-800 text-stone-600 dark:text-zinc-400 border-stone-200 dark:border-zinc-700 hover:bg-stone-100 dark:hover:bg-zinc-700'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        )}

        {filteredInventory.length === 0 ? (
          <p className="text-xs text-stone-600 dark:text-zinc-400 py-4 text-center">
            {inventory.length === 0
              ? 'Nothing logged yet. Add items you already have above, or tap common staples below.'
              : 'No matching items found. Try another search or add an item above.'}
          </p>
        ) : (
          <div className="divide-y divide-stone-100 dark:divide-zinc-800">
            {filteredInventory.map((item) => (
              <div key={item.id} className="py-2.5">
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
                      className="flex-1 px-3 py-1.5 rounded-xl bg-stone-50 dark:bg-zinc-800 border border-stone-200 dark:border-zinc-700 text-xs font-semibold text-zinc-900 dark:text-white"
                    />
                    <label htmlFor={`edit-inv-cat-${item.id}`} className="sr-only">
                      Edit item category
                    </label>
                    <select
                      id={`edit-inv-cat-${item.id}`}
                      value={editDraft.category}
                      onChange={(e) => setEditDraft((d) => ({ ...d, category: e.target.value }))}
                      className="px-2.5 py-1.5 rounded-xl bg-stone-50 dark:bg-zinc-800 border border-stone-200 dark:border-zinc-700 text-xs font-semibold text-zinc-800 dark:text-zinc-200"
                    >
                      {CATEGORIES.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="submit"
                        className="px-3 py-1.5 rounded-xl bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 text-xs font-bold"
                      >
                        Save
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingId(null)}
                        className="px-2.5 py-1.5 rounded-xl border border-stone-200 dark:border-zinc-700 text-xs font-semibold text-stone-600 dark:text-zinc-300"
                      >
                        Cancel
                      </button>
                    </div>
                  </form>
                ) : (
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-zinc-900 dark:text-white truncate">{item.name}</div>
                      <div className="text-[11px] text-stone-600 dark:text-zinc-400">{item.category}</div>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => startEdit(item)}
                        className="p-2 text-stone-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white rounded-lg transition"
                        title="Edit item"
                        aria-label={`Edit ${item.name}`}
                      >
                        <Icon name="edit" className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onRemoveItem(item)}
                        className="p-2 text-stone-500 dark:text-zinc-400 hover:text-rose-600 dark:hover:text-rose-400 rounded-lg transition"
                        title="Remove item (can undo)"
                        aria-label={`Remove ${item.name}`}
                      >
                        <Icon name="trash" className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Collapsible Quick-Add Starter Packs */}
      <div className="bg-white dark:bg-zinc-900 rounded-3xl border border-stone-200 dark:border-zinc-800 p-5 space-y-3.5">
        <button
          type="button"
          onClick={() => setShowQuickAdd(!showQuickAdd)}
          className="w-full flex items-center justify-between gap-2 text-left"
        >
          <div>
            <div className="text-xs font-extrabold uppercase tracking-wider text-stone-600 dark:text-zinc-400">
              Quick-Add Common Essentials
            </div>
            <p className="text-[11px] text-stone-500 dark:text-zinc-500 mt-0.5">
              Tap common items you already own to populate your list fast.
            </p>
          </div>
          <Icon
            name="chevronDown"
            className={`w-4 h-4 text-stone-500 transition-transform ${showQuickAdd ? 'rotate-180' : ''}`}
          />
        </button>

        {showQuickAdd && (
          <>
            <div className="flex gap-1.5 overflow-x-auto pb-1">
              {['All', ...Object.keys(QUICK_ADD_PACKS)].map((cat) => {
                const count =
                  cat === 'All' ? Object.values(QUICK_ADD_PACKS).flat().length : QUICK_ADD_PACKS[cat].length;
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setQuickAddCategory(cat)}
                    className={`whitespace-nowrap px-3 py-1.5 rounded-xl text-xs font-bold border transition ${
                      quickAddCategory === cat
                        ? 'bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 border-zinc-900 dark:border-zinc-100'
                        : 'bg-stone-50 dark:bg-zinc-800 text-stone-700 dark:text-zinc-300 border-stone-200 dark:border-zinc-700 hover:bg-stone-100 dark:hover:bg-zinc-700'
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
                  className={`px-3 py-1.5 rounded-full text-xs font-semibold border transition flex items-center gap-1 ${
                    chip.alreadyOwned
                      ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800 cursor-default'
                      : 'bg-stone-50 dark:bg-zinc-800 text-zinc-800 dark:text-zinc-200 border-stone-200 dark:border-zinc-700 hover:bg-zinc-900 dark:hover:bg-zinc-100 hover:text-white dark:hover:text-zinc-900 hover:border-zinc-900 dark:hover:border-zinc-100'
                  }`}
                >
                  <Icon name={chip.alreadyOwned ? 'check' : 'plus'} className="w-3 h-3" />
                  <span>{chip.name}</span>
                </button>
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
