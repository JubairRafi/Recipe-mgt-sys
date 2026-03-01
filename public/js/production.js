/* production.js — Production Workspace: compact input cards + multi-column results grid */
'use strict';

const ProductionWorkspace = (() => {
  let workspaceRecipes = [];
  // [{ id, name, baseYield, yieldUnit, category, targetYield, scaledData, _debounce }]

  function escHtml(str) {
    return String(str || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  function formatQty(val) {
    if (val == null) return '—';
    const n = parseFloat(val);
    if (isNaN(n)) return '—';
    return parseFloat(n.toFixed(3)).toString();
  }

  // ─── Load ───────────────────────────────────────────────────
  async function load() {
    const selectedIds = App.getSelectedRecipeIds();
    const printBtn = document.getElementById('print-btn');

    if (!selectedIds.length) {
      renderEmpty();
      if (printBtn) printBtn.style.display = 'none';
      return;
    }

    document.getElementById('workspace-root').innerHTML =
      '<div class="loading-overlay"><div class="spinner"></div> Loading recipes…</div>';

    try {
      const ids = selectedIds.join(',');
      const recipes = await API.get(`/api/recipes?ids=${ids}`);

      // Keep existing targetYield if recipe was already loaded (preserve user input)
      workspaceRecipes = (recipes || []).map(r => {
        const existing = workspaceRecipes.find(w => w.id === r.id);
        return {
          id: r.id,
          name: r.name,
          baseYield: r.base_yield,
          yieldUnit: r.yield_unit,
          category: r.category,
          targetYield: existing ? existing.targetYield : r.base_yield,
          scaledData: null,
        };
      });

      await batchScale();
      render();
      if (printBtn) { printBtn.style.display = ''; printBtn.onclick = () => PrintSheet.generate(workspaceRecipes); }
    } catch (e) {
      App.toast('Failed to load workspace.', 'error');
    }
  }

  // ─── Batch scale all recipes ─────────────────────────────────
  async function batchScale() {
    if (!workspaceRecipes.length) return;
    try {
      const payload = workspaceRecipes.map(r => ({ recipeId: r.id, targetYield: r.targetYield }));
      const results = await API.post('/api/production/scale-batch', payload);
      results.forEach((res, i) => { workspaceRecipes[i].scaledData = res; });
    } catch (e) {
      App.toast('Scaling error: ' + e.message, 'error');
    }
  }

  // ─── Scale single recipe on input change ─────────────────────
  async function scaleOne(index) {
    const r = workspaceRecipes[index];
    if (!r) return;
    try {
      r.scaledData = await API.post('/api/production/scale', {
        recipeId: r.id,
        targetYield: r.targetYield,
      });
      renderResultsSection();
    } catch (e) {
      App.toast('Scaling error: ' + e.message, 'error');
    }
  }

  function onYieldChange(index, value) {
    const parsed = parseFloat(value);
    if (!isNaN(parsed) && parsed > 0) {
      workspaceRecipes[index].targetYield = parsed;
      clearTimeout(workspaceRecipes[index]._debounce);
      workspaceRecipes[index]._debounce = setTimeout(() => scaleOne(index), 420);
    }
  }

  function removeRecipe(index) {
    const r = workspaceRecipes[index];
    if (r) App.toggleRecipeSelection(r.id);
    workspaceRecipes.splice(index, 1);
    if (!workspaceRecipes.length) {
      renderEmpty();
      const p = document.getElementById('print-btn');
      if (p) p.style.display = 'none';
    } else {
      render();
    }
  }

  // ─── Render everything ────────────────────────────────────────
  function render() {
    const root = document.getElementById('workspace-root');
    root.innerHTML = `
      <!-- ── Section 1: Yield Inputs ── -->
      <div class="ws-section">
        <div class="ws-section-label">⚙ Yield Inputs</div>
        <div class="ws-inputs-row" id="ws-inputs-row"></div>
      </div>

      <!-- ── Section 2: Scaled Ingredients ── -->
      <div class="ws-section">
        <div class="ws-section-label">📊 Scaled Ingredients</div>
        <div class="ws-results-grid" id="ws-results-grid"></div>
      </div>
    `;
    renderInputsSection();
    renderResultsSection();
  }

  // ─── Section 1: compact input cards ──────────────────────────
  function renderInputsSection() {
    const row = document.getElementById('ws-inputs-row');
    if (!row) return;

    row.innerHTML = workspaceRecipes.map((r, i) => `
      <div class="ws-input-card">
        <div class="ws-input-card-header">
          <span class="ws-input-recipe-name">${escHtml(r.name)}</span>
          <button class="ws-remove-btn" onclick="ProductionWorkspace.removeRecipe(${i})" title="Remove">✕</button>
        </div>
        <div class="ws-input-body">
          <label class="ws-yield-label">Target yield</label>
          <div class="ws-yield-row">
            <input class="ws-yield-input" type="number" min="0.001" step="any"
                   value="${r.targetYield}"
                   data-index="${i}"
                   onchange="ProductionWorkspace.onYieldChange(${i}, this.value)"
                   oninput="ProductionWorkspace.onYieldChange(${i}, this.value)" />
            <span class="ws-yield-unit">${escHtml(r.yieldUnit)}</span>
          </div>
          <div class="ws-base-note">Base: ${r.baseYield} ${escHtml(r.yieldUnit)}</div>
        </div>
      </div>
    `).join('');
  }

  // ─── Section 2: compact results tables ───────────────────────
  function renderResultsSection() {
    const grid = document.getElementById('ws-results-grid');
    if (!grid) return;

    grid.innerHTML = workspaceRecipes.map((r, i) => {
      const data = r.scaledData;
      if (!data) return `<div class="ws-result-card"><div class="ws-result-header">${escHtml(r.name)}</div><div class="loading-overlay"><div class="spinner"></div></div></div>`;
      return buildResultCard(r, data, i);
    }).join('');
  }

  function buildResultCard(r, data, colorIndex) {
    const colorClass = `card-color-${colorIndex % 8}`;

    let rows = '';
    // Direct ingredients
    (data.ingredients || []).forEach(ing => {
      rows += `<tr><td class="res-name">${escHtml(ing.name)}</td><td class="res-qty">${formatQty(ing.scaled_quantity)}</td><td class="res-unit">${escHtml(ing.unit)}</td></tr>`;
    });
    // Sub-recipe groups (flattened for compact display)
    (data.sub_recipe_groups || []).forEach(sub => {
      rows += `<tr class="res-sub-header"><td colspan="3">↳ ${escHtml(sub.recipe?.name || 'Sub-Recipe')}</td></tr>`;
      flattenSubIngredients(sub).forEach(ing => {
        rows += `<tr><td class="res-name">${escHtml(ing.name)}</td><td class="res-qty">${formatQty(ing.scaled_quantity)}</td><td class="res-unit">${escHtml(ing.unit)}</td></tr>`;
      });
    });

    if (!rows) rows = '<tr><td colspan="3" style="color:var(--text-muted);font-size:0.78rem;padding:8px">No components</td></tr>';

    return `
      <div class="ws-result-card">
        <div class="ws-result-header ${colorClass}">
          <span>${escHtml(r.name)}</span>
          <span class="ws-result-yield">${r.targetYield} ${escHtml(r.yieldUnit)}</span>
        </div>
        <table class="ws-result-table">
          <tbody>${rows}</tbody>
        </table>
      </div>
    `;
  }

  function flattenSubIngredients(sub) {
    let ings = [...(sub.ingredients || [])];
    (sub.sub_recipe_groups || []).forEach(nested => {
      ings = ings.concat(flattenSubIngredients(nested));
    });
    return ings;
  }

  // ─── Empty state ──────────────────────────────────────────────
  function renderEmpty() {
    document.getElementById('workspace-root').innerHTML = `
      <div class="workspace-empty">
        <div class="ws-icon">🏭</div>
        <h2>Production Workspace</h2>
        <p>Select recipes from the Recipes page to add them here for scaling and printing.</p>
        <button class="btn btn-primary btn-lg" onclick="App.navigate('recipes')">Browse Recipes</button>
      </div>
    `;
  }

  return { load, onYieldChange, removeRecipe };
})();
