/* recipe-editor.js — Create/Edit Recipe with dynamic component builder */
'use strict';

const RecipeEditor = (() => {
    let mode = 'new';    // 'new' | 'edit'
    let recipeId = null;
    let components = [];       // current component rows
    let allIngredients = [];
    let allRecipes = [];
    let allTags = [];
    let selectedTags = new Set();
    let categories = [];

    function escHtml(str) {
        return String(str || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    }

    async function load(params = {}) {
        mode = params.mode || 'new';
        recipeId = params.id || null;

        document.getElementById('editor-title').textContent = mode === 'edit' ? 'Edit Recipe' : 'New Recipe';
        document.getElementById('editor-subtitle').textContent = mode === 'edit'
            ? 'Modify recipe details and components'
            : 'Create a new recipe and add its components';

        document.getElementById('recipe-editor-root').innerHTML =
            '<div class="loading-overlay"><div class="spinner"></div> Loading…</div>';

        try {
            const [ings, recipes, tags, cats] = await Promise.all([
                API.get('/api/ingredients?active=true'),
                API.get('/api/recipes?status=active'),
                API.get('/api/tags'),
                API.get('/api/recipes/meta/categories'),
            ]);
            allIngredients = ings || [];
            allTags = tags || [];
            categories = cats || [];
            // Exclude self from sub-recipe list
            allRecipes = (recipes || []).filter(r => r.id !== recipeId);

            let existing = null;
            if (mode === 'edit' && recipeId) {
                existing = await API.get(`/api/recipes/${recipeId}`);
                components = (existing.components || []).map(c => ({ ...c }));
                selectedTags = new Set((existing.tags || []).map(t => t.id));
            } else {
                components = [];
                selectedTags = new Set();
            }

            renderEditor(existing);
        } catch (e) {
            App.toast('Failed to load editor data.', 'error');
            App.navigate('recipes');
        }
    }

    function renderEditor(existing) {
        const catOptions = categories.map(c =>
            `<option value="${escHtml(c)}" ${existing?.category === c ? 'selected' : ''}>${escHtml(c)}</option>`
        ).join('');

        const tagOptions = allTags.map(t => `
      <span class="tag-opt ${selectedTags.has(t.id) ? 'selected' : ''}"
            data-id="${t.id}" onclick="RecipeEditor.toggleTag(this, ${t.id})">
        🏷️ ${escHtml(t.name)}
      </span>
    `).join('');

        document.getElementById('recipe-editor-root').innerHTML = `
      <form id="recipe-form" onsubmit="RecipeEditor.save(event)">
        <div class="recipe-editor-layout">

          <!-- LEFT: Main fields -->
          <div>
            <div class="card mb-16">
              <div class="card-header"><h3>Basic Information</h3></div>

              <div class="form-group">
                <label class="form-label">Recipe Name *</label>
                <input class="form-control" id="rf-name" type="text"
                       placeholder="e.g. Sourdough Loaf"
                       value="${escHtml(existing?.name || '')}" required />
              </div>

              <div class="form-grid col-2">
                <div class="form-group">
                  <label class="form-label">Category *</label>
                  <select class="form-control" id="rf-category">
                    <option value="">Select category…</option>
                    ${catOptions}
                  </select>
                </div>
                <div class="form-group">
                  <label class="form-label">Status</label>
                  <select class="form-control" id="rf-status">
                    <option value="active"   ${existing?.status !== 'archived' ? 'selected' : ''}>Active</option>
                    <option value="archived" ${existing?.status === 'archived' ? 'selected' : ''}>Archived</option>
                  </select>
                </div>
              </div>

              <div class="form-grid col-2">
                <div class="form-group">
                  <label class="form-label">Base Yield *</label>
                  <input class="form-control" id="rf-yield" type="number"
                         min="0.001" step="any" placeholder="e.g. 12"
                         value="${existing?.base_yield || ''}" required />
                </div>
                <div class="form-group">
                  <label class="form-label">Yield Unit *</label>
                  <input class="form-control" id="rf-yield-unit" type="text"
                         placeholder="e.g. pcs, kg, tray"
                         value="${escHtml(existing?.yield_unit || '')}" required />
                </div>
              </div>

              <div class="form-group">
                <label class="form-label">Description <span class="text-muted">(optional)</span></label>
                <textarea class="form-control" id="rf-desc"
                          placeholder="Internal notes about this recipe…">${escHtml(existing?.description || '')}</textarea>
              </div>
            </div>

            <div class="card mb-16">
              <div class="card-header"><h3>Instructions <span class="text-muted" style="font-weight:400;font-size:0.85rem">(optional)</span></h3></div>
              <textarea class="form-control" id="rf-instructions"
                        style="min-height:180px"
                        placeholder="Step-by-step production instructions…">${escHtml(existing?.instructions || '')}</textarea>
            </div>

            <!-- Components -->
            <div class="card">
              <div class="card-header">
                <h3>Recipe Components</h3>
                <div class="flex gap-8">
                  <button type="button" class="btn btn-secondary btn-sm"
                          onclick="RecipeEditor.addComponent('ingredient')">+ Ingredient</button>
                  <button type="button" class="btn btn-ghost btn-sm"
                          onclick="RecipeEditor.addComponent('sub_recipe')">+ Sub-Recipe</button>
                </div>
              </div>
              <div id="component-list" class="component-list"></div>
              <p class="form-hint mt-8" id="component-empty-hint" style="text-align:center;padding:16px">
                No components yet. Add ingredients or sub-recipes above.
              </p>
            </div>
          </div>

          <!-- RIGHT: Tags + Actions -->
          <div>
            <div class="card mb-16">
              <div class="card-header"><h3>Tags</h3></div>
              <div class="tag-selector" id="tag-selector">
                ${tagOptions || '<span class="text-muted" style="font-size:0.8rem">No tags available</span>'}
              </div>
              <div class="form-hint mt-8">Click to toggle. Multiple selection allowed.</div>
            </div>

            <div class="card">
              <div class="card-header"><h3>Actions</h3></div>
              <div class="flex gap-8" style="flex-direction:column">
                <button type="submit" class="btn btn-primary btn-lg">
                  ${mode === 'edit' ? '💾 Save Changes' : '✓ Create Recipe'}
                </button>
                <button type="button" class="btn btn-ghost" onclick="App.navigate('recipes')">
                  Cancel
                </button>
              </div>
              <div id="save-error" class="alert alert-danger mt-16" style="display:none"></div>
            </div>
          </div>
        </div>
      </form>
    `;

        renderComponents();
    }

    function renderComponents() {
        const list = document.getElementById('component-list');
        const emptyHint = document.getElementById('component-empty-hint');
        if (!list) return;

        if (!components.length) {
            list.innerHTML = '';
            if (emptyHint) emptyHint.style.display = '';
            return;
        }
        if (emptyHint) emptyHint.style.display = 'none';

        list.innerHTML = components.map((c, i) => {
            const isIng = c.component_type === 'ingredient';
            const options = isIng
                ? allIngredients.map(ing =>
                    `<option value="${ing.id}" ${c.ref_id === ing.id ? 'selected' : ''}>${escHtml(ing.name)} (${escHtml(ing.default_unit)})</option>`
                ).join('')
                : allRecipes.map(r =>
                    `<option value="${r.id}" ${c.ref_id === r.id ? 'selected' : ''}>${escHtml(r.name)}</option>`
                ).join('');

            return `
        <div class="component-row" data-index="${i}">
          <span class="comp-type-badge ${isIng ? 'comp-ingredient' : 'comp-subrecipe'}">
            ${isIng ? 'Ingredient' : 'Sub-Recipe'}
          </span>
          <select class="form-control" onchange="RecipeEditor.updateComp(${i},'ref_id',this.value)">
            <option value="">— Select —</option>
            ${options}
          </select>
          <input class="form-control" type="number" min="0.001" step="any"
                 placeholder="Qty" value="${c.quantity || ''}"
                 onchange="RecipeEditor.updateComp(${i},'quantity',this.value)" />
          <input class="form-control" type="text"
                 placeholder="Unit" value="${escHtml(c.unit || '')}"
                 oninput="RecipeEditor.updateComp(${i},'unit',this.value)" />
          <button type="button" class="btn btn-danger btn-sm"
                  onclick="RecipeEditor.removeComp(${i})">✕</button>
        </div>
      `;
        }).join('');
    }

    function addComponent(type) {
        components.push({ component_type: type, ref_id: '', quantity: '', unit: '', sort_order: components.length });
        renderComponents();
    }

    function updateComp(index, field, value) {
        if (components[index]) components[index][field] = value;
    }

    function removeComp(index) {
        components.splice(index, 1);
        renderComponents();
    }

    function toggleTag(el, tagId) {
        if (selectedTags.has(tagId)) {
            selectedTags.delete(tagId);
            el.classList.remove('selected');
        } else {
            selectedTags.add(tagId);
            el.classList.add('selected');
        }
    }

    async function save(e) {
        e.preventDefault();
        const errEl = document.getElementById('save-error');
        if (errEl) errEl.style.display = 'none';

        const name = document.getElementById('rf-name').value.trim();
        const category = document.getElementById('rf-category').value;
        const base_yield = parseFloat(document.getElementById('rf-yield').value);
        const yield_unit = document.getElementById('rf-yield-unit').value.trim();
        const description = document.getElementById('rf-desc').value.trim();
        const instructions = document.getElementById('rf-instructions').value.trim();
        const status = document.getElementById('rf-status').value;

        if (!name || !category || !base_yield || !yield_unit) {
            if (errEl) { errEl.textContent = 'Please fill in all required fields.'; errEl.style.display = ''; }
            return;
        }

        // Validate components
        for (const c of components) {
            if (!c.ref_id || !c.quantity || !c.unit) {
                if (errEl) { errEl.textContent = 'All component rows must have a selection, quantity, and unit.'; errEl.style.display = ''; }
                return;
            }
            if (parseFloat(c.quantity) <= 0) {
                if (errEl) { errEl.textContent = 'Component quantities must be greater than 0.'; errEl.style.display = ''; }
                return;
            }
        }

        const payload = {
            name, category, base_yield, yield_unit,
            description: description || null,
            instructions: instructions || null,
            status,
            tags: [...selectedTags],
            components: components.map((c, i) => ({
                component_type: c.component_type,
                ref_id: c.ref_id,
                quantity: parseFloat(c.quantity),
                unit: c.unit,
                sort_order: i,
            })),
        };

        try {
            if (mode === 'edit') {
                await API.put(`/api/recipes/${recipeId}`, payload);
                App.toast('Recipe updated successfully.', 'success');
            } else {
                await API.post('/api/recipes', payload);
                App.toast('Recipe created successfully.', 'success');
            }
            App.navigate('recipes');
        } catch (err) {
            if (errEl) { errEl.textContent = err.message; errEl.style.display = ''; }
        }
    }

    return { load, addComponent, updateComp, removeComp, toggleTag, save };
})();
