/* recipes.js — Recipe list page with search, filter, multi-select */
'use strict';

const RecipesPage = (() => {
  let allRecipes = [];
  let allTags = [];
  let categories = [];
  let filtersInit = false;

  function escHtml(str) {
    return String(str || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  async function load(params = {}) {
    const isAdmin = App.isAdmin();
    const newBtn = document.getElementById('new-recipe-btn');
    if (newBtn) newBtn.style.display = isAdmin ? '' : 'none';
    if (newBtn) newBtn.onclick = () => App.navigate('recipe-editor', { mode: 'new' });

    // Init filters once
    if (!filtersInit) {
      try {
        [allTags, categories] = await Promise.all([
          API.get('/api/tags'),
          API.get('/api/recipes/meta/categories'),
        ]);
        populateFilters();
      } catch (e) { /* ignore */ }
      filtersInit = true;
    }

    await fetchAndRender();
    bindFilters();

    // Restore selection UI
    App.updateSelectionUI();
    updateSelectionButtons();
  }

  function populateFilters() {
    const catSel = document.getElementById('recipe-cat-filter');
    const tagSel = document.getElementById('recipe-tag-filter');

    (categories || []).forEach(cat => {
      catSel.innerHTML += `<option value="${escHtml(cat)}">${escHtml(cat)}</option>`;
    });
    (allTags || []).forEach(tag => {
      tagSel.innerHTML += `<option value="${escHtml(tag.name)}">${escHtml(tag.name)}</option>`;
    });
  }

  function bindFilters() {
    const doFetch = () => fetchAndRender();
    document.getElementById('recipe-search').oninput = doFetch;
    document.getElementById('recipe-cat-filter').onchange = doFetch;
    document.getElementById('recipe-tag-filter').onchange = doFetch;
    document.getElementById('recipe-status-filter').onchange = doFetch;

    document.getElementById('select-all-btn').onclick = () => {
      const allSelected = allRecipes.every(r => App.isRecipeSelected(r.id));
      if (allSelected) {
        allRecipes.forEach(r => { if (App.isRecipeSelected(r.id)) App.toggleRecipeSelection(r.id); });
      } else {
        allRecipes.forEach(r => { if (!App.isRecipeSelected(r.id)) App.toggleRecipeSelection(r.id); });
      }
      updateSelectionButtons();
      renderCards();
    };
    document.getElementById('clear-selection-btn').onclick = () => {
      App.clearSelection();
      updateSelectionButtons();
      renderCards();
    };
    document.getElementById('open-workspace-btn').onclick = () => {
      App.navigate('workspace');
    };
  }

  async function fetchAndRender() {
    const search = document.getElementById('recipe-search').value.trim();
    const category = document.getElementById('recipe-cat-filter').value;
    const tag = document.getElementById('recipe-tag-filter').value;
    const status = document.getElementById('recipe-status-filter').value;

    const params = new URLSearchParams();
    if (search) params.set('search', search);
    if (category) params.set('category', category);
    if (tag) params.set('tag', tag);
    if (status) params.set('status', status);

    document.getElementById('recipes-list').innerHTML =
      '<div class="loading-overlay"><div class="spinner"></div> Loading…</div>';

    try {
      allRecipes = await API.get(`/api/recipes?${params.toString()}`) || [];
      renderCards();
    } catch (e) {
      document.getElementById('recipes-list').innerHTML =
        '<div class="empty-state"><div class="empty-icon">⚠️</div><h3>Failed to load recipes</h3></div>';
    }
  }

  function renderCards() {
    const container = document.getElementById('recipes-list');
    if (!allRecipes.length) {
      container.innerHTML = `<div class="empty-state" style="grid-column:1/-1">
        <div class="empty-icon">📋</div>
        <h3>No recipes found</h3>
        <p>Try adjusting your filters or create a new recipe.</p>
      </div>`;
      return;
    }

    container.innerHTML = allRecipes.map(r => {
      const isSelected = App.isRecipeSelected(r.id);
      const stale = r.has_updated_sub_recipes;
      return `
        <div class="recipe-card ${isSelected ? 'selected' : ''}" data-id="${r.id}">
          <div class="recipe-card-header">
            <div>
              <div class="recipe-card-title">${escHtml(r.name)}</div>
              <div class="recipe-card-category">${escHtml(r.category)}</div>
            </div>
            <div class="recipe-select-check">${isSelected ? '✓' : ''}</div>
          </div>
          ${stale ? `<div class="stale-indicator" style="margin-bottom:4px">⚠ Updated sub-recipes</div>` : ''}
          <div class="recipe-card-meta">
            <span class="recipe-card-yield">⚖ ${r.base_yield} ${escHtml(r.yield_unit)}</span>
            <span class="badge ${r.status === 'archived' ? 'badge-warning' : 'badge-success'}">${r.status}</span>
          </div>
          ${(r.tags || []).length ? `
          <div class="recipe-card-tags">
            ${r.tags.map(t => `<span class="tag-pill">🏷️ ${escHtml(t.name)}</span>`).join('')}
          </div>` : ''}
          <div class="recipe-card-footer">
            <span class="card-action-link" onclick="RecipesPage.viewRecipe('${r.id}'); event.stopPropagation()">👁 View</span>
            ${App.isAdmin() ? `<span class="card-action-link" onclick="App.navigate('recipe-editor',{mode:'edit',id:'${r.id}'}); event.stopPropagation()">✏ Edit</span>` : ''}
          </div>
        </div>
      `;
    }).join('');

    // Update Select All button label
    const selAllBtn = document.getElementById('select-all-btn');
    if (selAllBtn) {
      const allSelected = allRecipes.length > 0 && allRecipes.every(r => App.isRecipeSelected(r.id));
      selAllBtn.textContent = allSelected ? 'Deselect All' : 'Select All';
    }

    // Bind card click (toggle selection)
    container.querySelectorAll('.recipe-card').forEach(card => {
      card.addEventListener('click', (e) => {
        if (e.target.closest('button')) return;
        const id = card.dataset.id;
        App.toggleRecipeSelection(id);
        updateSelectionButtons();
      });
    });

    App.updateSelectionUI();
  }

  function updateSelectionButtons() {
    const count = App.getSelectedRecipeIds().length;
    const openBtn = document.getElementById('open-workspace-btn');
    const clearBtn = document.getElementById('clear-selection-btn');
    const selAllBtn = document.getElementById('select-all-btn');
    if (openBtn) openBtn.style.display = count > 0 ? '' : 'none';
    if (clearBtn) clearBtn.style.display = count > 0 ? '' : 'none';
    const countEl = document.getElementById('selected-count');
    if (countEl) countEl.textContent = count;
    // Update Select All label
    if (selAllBtn) {
      const allSelected = allRecipes.length > 0 && allRecipes.every(r => App.isRecipeSelected(r.id));
      selAllBtn.textContent = allSelected ? 'Deselect All' : 'Select All';
    }
  }

  function viewRecipe(id) {
    App.navigate('recipe-detail', { id });
  }

  return { load, viewRecipe, renderCards };
})();

// ─── Recipe Detail Page ───────────────────────────────────────
const RecipeDetail = (() => {
  let currentRecipe = null;

  function escHtml(str) {
    return String(str || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  async function load({ id } = {}) {
    if (!id) return App.navigate('recipes');
    const editBtn = document.getElementById('detail-edit-btn');
    const archiveBtn = document.getElementById('detail-archive-btn');

    document.getElementById('recipe-detail-root').innerHTML =
      '<div class="loading-overlay"><div class="spinner"></div> Loading…</div>';

    try {
      currentRecipe = await API.get(`/api/recipes/${id}`);
      render();
    } catch (e) {
      App.toast('Failed to load recipe.', 'error');
      App.navigate('recipes');
    }

    if (App.isAdmin()) {
      if (editBtn) { editBtn.style.display = ''; editBtn.onclick = () => App.navigate('recipe-editor', { mode: 'edit', id }); }
      if (archiveBtn) { archiveBtn.style.display = ''; archiveBtn.onclick = () => archive(id); }
    }

    const printBtn = document.getElementById('detail-print-btn');
    if (printBtn) {
      printBtn.onclick = () => PrintSheet.printRecipeDetail(currentRecipe);
    }
  }

  function render() {
    const r = currentRecipe;
    document.getElementById('detail-title').textContent = r.name;
    document.getElementById('detail-archive-btn').textContent =
      r.status === 'archived' ? '✓ Unarchive' : '🗃️ Archive';

    const root = document.getElementById('recipe-detail-root');
    root.innerHTML = `
      ${r.has_updated_sub_recipes ? `
        <div class="alert alert-warning mb-16">
          ⚠ This recipe contains updated sub-recipes. Review components before generating production.
        </div>` : ''}
      <div class="card mb-16">
        <div class="card-header">
          <h3>Recipe Information</h3>
          <span class="badge ${r.status === 'archived' ? 'badge-warning' : 'badge-success'}">${r.status}</span>
        </div>
        <div class="form-grid col-3">
          <div>
            <div class="form-label">Category</div>
            <div>${escHtml(r.category)}</div>
          </div>
          <div>
            <div class="form-label">Base Yield</div>
            <div class="text-accent fw-700">${r.base_yield} ${escHtml(r.yield_unit)}</div>
          </div>
          <div>
            <div class="form-label">Last Updated</div>
            <div class="text-muted" style="font-size:0.85rem">${r.last_updated?.slice(0, 16).replace('T', ' ') || '—'}</div>
          </div>
        </div>
        ${r.description ? `<div class="mt-16"><div class="form-label">Description</div><p style="font-size:0.9rem;color:var(--text-secondary)">${escHtml(r.description)}</p></div>` : ''}
        ${(r.tags || []).length ? `
          <div class="mt-16"><div class="form-label">Tags</div>
            <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:4px">
              ${r.tags.map(t => `<span class="tag-pill">🏷️ ${escHtml(t.name)}</span>`).join('')}
            </div>
          </div>` : ''}
      </div>

      <div class="card mb-16">
        <div class="card-header"><h3>Components</h3></div>
        ${renderComponents(r.components || [])}
      </div>

      ${r.instructions ? `
        <div class="card">
          <div class="card-header"><h3>Instructions</h3></div>
          <p style="font-size:0.9rem;line-height:1.8;white-space:pre-wrap;color:var(--text-secondary)">${escHtml(r.instructions)}</p>
        </div>` : ''}
    `;
  }

  function renderComponents(components) {
    if (!components.length) {
      return '<div class="empty-state" style="padding:24px"><div class="empty-icon">📦</div><h3>No components</h3></div>';
    }
    return `
      <table class="ingredient-table">
        <thead><tr>
          <th>Type</th><th>Name</th><th>Quantity</th><th>Unit</th>
        </tr></thead>
        <tbody>
          ${components.map(c => `
            <tr>
              <td><span class="badge ${c.component_type === 'ingredient' ? 'badge-info' : 'badge-accent'}">
                ${c.component_type === 'ingredient' ? 'Ingredient' : 'Sub-Recipe'}
              </span></td>
              <td><strong>${escHtml(c.ref_name || '—')}</strong></td>
              <td class="qty">${c.quantity}</td>
              <td>${escHtml(c.unit)}</td>
            </tr>
          `).join('')}
        </tbody>
      </table>
    `;
  }

  async function archive(id) {
    try {
      const res = await API.patch(`/api/recipes/${id}/archive`);
      App.toast(`Recipe ${res.status === 'archived' ? 'archived' : 'restored'}.`, 'success');
      await load({ id });
    } catch (e) { App.toast(e.message, 'error'); }
  }

  return { load };
})();
