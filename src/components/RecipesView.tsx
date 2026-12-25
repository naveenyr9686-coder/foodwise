import { CheckCircle2, ChefHat, Clock, Leaf, Loader2, RefreshCw, Sprout, Utensils } from 'lucide-react';
import { motion } from 'motion/react';
import React, { useEffect, useState } from 'react';
import { getDaysRemainingClient, TranslationPack } from '../i18n';
import { apiRequest } from '../lib/api';
import type { FoodItem, RecipeSuggestion } from '../types';
import { EmptyState } from './ui/MotionPrimitives';

interface RecipesViewProps {
  items: FoodItem[];
  t: TranslationPack;
  onItemAction: (itemId: string, action: 'consume' | 'waste') => Promise<void>;
}

const DIETARY_OPTIONS = ['Balanced', 'Vegetarian', 'Vegan', 'High-Protein', 'Quick 15-Minute'];

export function RecipesView({ items, t, onItemAction }: RecipesViewProps) {
  const eligibleItems = items
    .filter((i) => getDaysRemainingClient(i.expiryDate) >= 0)
    .sort((a, b) => a.expiryDate.localeCompare(b.expiryDate));

  const [selectedIds, setSelectedIds] = useState<string[]>(() =>
    eligibleItems.slice(0, 4).map((i) => i.id)
  );
  const [dietary, setDietary] = useState('Balanced');
  const [recipes, setRecipes] = useState<RecipeSuggestion[]>([]);
  const [modelUsed, setModelUsed] = useState<string>('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [cookedRecipeId, setCookedRecipeId] = useState<string | null>(null);

  async function fetchRecipes() {
    setLoading(true);
    setError(null);
    setCookedRecipeId(null);
    try {
      const res = await apiRequest<{
        recipes: RecipeSuggestion[];
        modelUsed: string;
      }>('/api/recipes/suggest', {
        method: 'POST',
        body: JSON.stringify({
          itemIds: selectedIds,
          dietary,
        }),
      });
      setRecipes(res.recipes || []);
      setModelUsed(res.modelUsed || '');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to generate recipes.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (eligibleItems.length > 0 && recipes.length === 0) {
      void fetchRecipes();
    }
  }, []);

  function toggleItem(id: string) {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  }

  async function handleMarkRecipeCooked(recipe: RecipeSuggestion) {
    const matched = eligibleItems.filter((item) =>
      recipe.expiringIngredientsUsed.some(
        (name) =>
          item.name.toLowerCase().includes(name.toLowerCase()) ||
          name.toLowerCase().includes(item.name.toLowerCase())
      )
    );
    for (const item of matched) {
      await onItemAction(item.id, 'consume');
    }
    setCookedRecipeId(recipe.id);
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-[#143325] dark:text-[#EDF3EE]">{t.recipesTitle}</h2>
          <p className="text-xs text-[#5E6D63] dark:text-[#9BB0A3] mt-0.5">
            Prioritizes pantry ingredients closest to expiry with zero-waste prep tips
          </p>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <select
            value={dietary}
            onChange={(e) => setDietary(e.target.value)}
            className="px-3 py-2 text-xs bg-[#FFFEFB] dark:bg-[#13241B] text-[#1A241E] dark:text-[#EDF3EE] border border-[#DED8C9] dark:border-[#2C4B3A] rounded-lg focus:outline-none focus:border-[#1B4332] dark:focus:border-[#84A98C]"
            aria-label="Dietary preference"
          >
            {DIETARY_OPTIONS.map((opt) => (
              <option key={opt} value={opt}>
                {opt}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => void fetchRecipes()}
            disabled={loading}
            className="px-4 py-2 bg-[#1B4332] hover:bg-[#143325] dark:bg-[#2D6A4F] dark:hover:bg-[#3A8162] text-[#FBF9F4] text-xs font-semibold rounded-lg flex items-center gap-2 transition-colors cursor-pointer disabled:opacity-60 whitespace-nowrap"
          >
            {loading ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <RefreshCw className="w-3.5 h-3.5" />
            )}
            <span>Generate Rescue Recipes</span>
          </button>
        </div>
      </div>

      {/* Priority Expiring Ingredient Selector */}
      <section className="glass-panel rounded-2xl p-5 space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-semibold text-[#3D4B41] dark:text-[#B6C7BC]">
            Prioritized Ingredients (Nearest Expiry First)
          </h3>
          <span className="text-xs font-mono text-[#5E6D63] dark:text-[#9BB0A3] tabular-nums">
            {selectedIds.length} selected
          </span>
        </div>

        {eligibleItems.length === 0 ? (
          <p className="text-xs text-[#6B7A70] dark:text-[#9BB0A3]">
            Add active pantry items to receive tailored rescue recipes.
          </p>
        ) : (
          <div className="flex flex-wrap gap-2">
            {eligibleItems.slice(0, 10).map((item) => {
              const days = getDaysRemainingClient(item.expiryDate);
              const active = selectedIds.includes(item.id);
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => toggleItem(item.id)}
                  className={`px-3 py-1.5 text-xs rounded-lg border transition-colors cursor-pointer flex items-center gap-2 ${
                    active
                      ? 'bg-[#1B4332] dark:bg-[#2D6A4F] text-[#FBF9F4] border-[#143325] dark:border-[#84A98C]/40'
                      : 'bg-[#FBF9F4] dark:bg-[#13241B] text-[#1A241E] dark:text-[#EDF3EE] border-[#DED8C9] dark:border-[#2C4B3A] hover:bg-[#EFEAE0] dark:hover:bg-[#1D3529]'
                  }`}
                >
                  <span className="font-medium">{item.name}</span>
                  <span
                    className={`font-mono text-[11px] tabular-nums ${
                      active
                        ? 'text-[#A9C4B0]'
                        : days === 0
                          ? 'text-[#B91C1C] dark:text-[#FCA5A5]'
                          : 'text-[#6B7A70] dark:text-[#9BB0A3]'
                    }`}
                  >
                    {days === 0 ? 'Today' : `${days}d`}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </section>

      {error && (
        <div className="bg-[#FEF2F2] dark:bg-[#3B181A] border border-[#FECACA] dark:border-[#991B1B] text-[#991B1B] dark:text-[#FCA5A5] text-xs px-4 py-3 rounded-xl">
          {error}
        </div>
      )}

      {/* Recipe Cards / Loading Shimmer / Empty State */}
      {loading ? (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {[1, 2, 3].map((n) => (
            <motion.div
              key={n}
              animate={{ opacity: [0.48, 0.88, 0.48] }}
              transition={{ duration: 1.5, repeat: Infinity, delay: n * 0.12, ease: 'easeInOut' }}
              className="glass-panel rounded-2xl p-6 space-y-4 h-80"
            >
              <div className="h-5 bg-[#EFEAE0] dark:bg-[#213B2D] rounded w-3/4" />
              <div className="h-3 bg-[#EFEAE0] dark:bg-[#1D3428] rounded w-full" />
              <div className="h-3 bg-[#EFEAE0] dark:bg-[#1D3428] rounded w-5/6" />
              <div className="h-24 bg-[#E9F0EA]/70 dark:bg-[#172B21] rounded-xl w-full mt-4" />
            </motion.div>
          ))}
        </div>
      ) : recipes.length === 0 ? (
        <div className="glass-panel rounded-2xl">
          <EmptyState
            icon={Sprout}
            title="No recipes generated yet"
            description="Select ingredients expiring soon and generate AI zero-waste meal ideas."
            actionLabel="Generate Rescue Recipes"
            onAction={() => void fetchRecipes()}
          />
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-stretch">
          {recipes.map((recipe, idx) => {
            const isCooked = cookedRecipeId === recipe.id;
            return (
              <motion.article
                key={recipe.id}
                initial={{ opacity: 0, y: 14 }}
                animate={{ opacity: 1, y: 0 }}
                whileHover={{ y: -4 }}
                transition={{ delay: idx * 0.08, duration: 0.32, ease: [0.16, 1, 0.3, 1] }}
                className="glass-panel rounded-2xl p-6 flex flex-col justify-between gap-5"
              >
                <div className="space-y-4">
                  <div>
                    <div className="flex items-center gap-2 text-xs font-mono text-[#52796F] dark:text-[#84A98C] tabular-nums">
                      <Clock className="w-3.5 h-3.5" />
                      <span>
                        Prep {recipe.prepTimeMinutes}m · Cook {recipe.cookTimeMinutes}m · {recipe.servings} servings
                      </span>
                    </div>
                    <h3 className="text-lg font-bold text-[#143325] dark:text-[#EDF3EE] mt-2 leading-snug">
                      {recipe.title}
                    </h3>
                    <p className="text-xs text-[#526056] dark:text-[#9BB0A3] mt-1.5 leading-relaxed">
                      {recipe.summary}
                    </p>
                  </div>

                  {/* Expiring Ingredients Rescued */}
                  <div className="border-t border-[#EFEAE0] dark:border-[#244031] pt-3 space-y-1.5">
                    <p className="text-[11px] font-semibold text-[#1B4332] dark:text-[#9FD3B2] flex items-center gap-1.5">
                      <ChefHat className="w-3.5 h-3.5" />
                      <span>Expiring Ingredients Rescued</span>
                    </p>
                    <p className="text-xs text-[#1A241E] dark:text-[#EDF3EE] font-medium">
                      {recipe.expiringIngredientsUsed.join(' · ') || 'Pantry essentials'}
                    </p>
                    {recipe.additionalIngredients.length > 0 && (
                      <p className="text-xs text-[#6B7A70] dark:text-[#9BB0A3]">
                        Plus: {recipe.additionalIngredients.join(', ')}
                      </p>
                    )}
                  </div>

                  {/* Steps */}
                  <div className="border-t border-[#EFEAE0] dark:border-[#244031] pt-3 space-y-2">
                    <p className="text-[11px] font-semibold text-[#3D4B41] dark:text-[#B6C7BC]">
                      Preparation Steps
                    </p>
                    <ol className="space-y-2 text-xs text-[#4A5A4F] dark:text-[#B6C7BC]">
                      {recipe.steps.map((step, sIdx) => (
                        <li key={sIdx} className="flex gap-2">
                          <span className="font-mono font-semibold text-[#1B4332] dark:text-[#84A98C] shrink-0">
                            {sIdx + 1}.
                          </span>
                          <span className="leading-relaxed">{step}</span>
                        </li>
                      ))}
                    </ol>
                  </div>
                </div>

                <div className="space-y-3 pt-2">
                  <div className="glass-panel-sage rounded-xl p-3 space-y-1">
                    <p className="text-[11px] font-semibold text-[#1B4332] dark:text-[#CBE3D2] flex items-center gap-1.5">
                      <Leaf className="w-3.5 h-3.5" />
                      <span>Chef Waste-Reduction Tip</span>
                    </p>
                    <p className="text-xs text-[#2D4A3B] dark:text-[#B6C7BC] leading-relaxed">
                      {recipe.wasteReductionTip}
                    </p>
                  </div>

                  <button
                    type="button"
                    disabled={isCooked}
                    onClick={() => void handleMarkRecipeCooked(recipe)}
                    className={`w-full py-2 px-3.5 rounded-lg text-xs font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer ${
                      isCooked
                        ? 'bg-[#E9F0EA] dark:bg-[#1E3B2C] text-[#1B4332] dark:text-[#CBE3D2] border border-[#C6D8C9] dark:border-[#345C46]'
                        : 'bg-[#1B4332] hover:bg-[#143325] dark:bg-[#2D6A4F] dark:hover:bg-[#3A8162] text-[#FBF9F4]'
                    }`}
                  >
                    {isCooked ? (
                      <>
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>Ingredients Marked Saved</span>
                      </>
                    ) : (
                      <>
                        <Utensils className="w-3.5 h-3.5" />
                        <span>Cooked This · Mark Ingredients Saved</span>
                      </>
                    )}
                  </button>
                </div>
              </motion.article>
            );
          })}
        </div>
      )}

      {modelUsed && (
        <p className="text-[11px] font-mono text-[#6B7A70] dark:text-[#9BB0A3] text-right">
          Recipe engine: {modelUsed === 'gemini-4-hydrogen' ? 'Gemini AI Culinary Studio' : 'Built-in Culinary Rescue Engine'}
        </p>
      )}
    </div>
  );
}
