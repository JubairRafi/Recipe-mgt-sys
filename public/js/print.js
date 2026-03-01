/* print.js — Kitchen Production Sheet: multi-column compact format */
'use strict';

const PrintSheet = (() => {
  // Color palette cycling (matching professional bakery sheet style)
  const HEADER_COLORS = [
    { bg: '#c8b89a', text: '#2a1f0e' },  // warm tan
    { bg: '#a8c4d8', text: '#0e2030' },  // blue
    { bg: '#e8d87a', text: '#2a200a' },  // yellow
    { bg: '#7ab89a', text: '#0a2018' },  // green
    { bg: '#e8a878', text: '#2a1008' },  // salmon
    { bg: '#b87878', text: '#2a0a0a' },  // red-brown
    { bg: '#8ab8d8', text: '#0a1828' },  // steel blue
    { bg: '#c8a8d8', text: '#1e0a2a' },  // mauve
  ];

  function escHtml(str) {
    return String(str || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  function formatQty(val) {
    if (val == null) return '0';
    const n = parseFloat(val);
    if (isNaN(n)) return '0';
    return parseFloat(n.toFixed(3)).toString();
  }

  function flattenSubIngredients(sub) {
    let ings = [...(sub.ingredients || [])];
    (sub.sub_recipe_groups || []).forEach(nested => {
      ings = ings.concat(flattenSubIngredients(nested));
    });
    return ings;
  }

  function buildRecipeTable(r, colorIndex) {
    const color = HEADER_COLORS[colorIndex % HEADER_COLORS.length];
    const data = r.scaledData;

    // Collect all ingredient rows
    let rows = [];
    if (data) {
      (data.ingredients || []).forEach(ing => {
        rows.push({ name: ing.name, qty: formatQty(ing.scaled_quantity), unit: ing.unit });
      });
      (data.sub_recipe_groups || []).forEach(sub => {
        flattenSubIngredients(sub).forEach(ing => {
          rows.push({ name: ing.name, qty: formatQty(ing.scaled_quantity), unit: ing.unit });
        });
      });
    }

    // Always add "rendement" row at the end (scaled yield)
    const scaledYield = r.targetYield;
    rows.push({ name: 'rendement', qty: `${scaledYield} ${r.yieldUnit}`, unit: '' });

    const rowsHtml = rows.map(row => `
      <tr>
        <td class="pt-name">${escHtml(row.name)}</td>
        <td class="pt-qty">${escHtml(row.qty)}${row.unit ? `<span class="pt-unit"> ${escHtml(row.unit)}</span>` : ''}</td>
      </tr>
    `).join('');

    return `
      <div class="pt-card">
        <div class="pt-header" style="background:${color.bg};color:${color.text}">
          ${escHtml(r.name)}
        </div>
        <table class="pt-table">
          <tbody>${rowsHtml}</tbody>
        </table>
      </div>
    `;
  }

  function generate(workspaceRecipes) {
    if (!workspaceRecipes || !workspaceRecipes.length) {
      App.toast('No recipes loaded in workspace.', 'warning');
      return;
    }

    const user = App.getUser();
    const now = new Date();
    const dateStr = now.toLocaleDateString('en-GB', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' });
    const timeStr = now.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });

    const tablesHtml = workspaceRecipes.map((r, i) => buildRecipeTable(r, i)).join('');

    const printArea = document.getElementById('print-area');
    printArea.innerHTML = `
      <div class="pt-sheet">
        <div class="pt-sheet-header">
          <div class="pt-sheet-title">🥐 Production Sheet</div>
          <div class="pt-sheet-meta">
            ${escHtml(dateStr)} ${escHtml(timeStr)}
            &nbsp;·&nbsp; ${escHtml(user?.displayName || user?.username || '—')}
          </div>
        </div>
        <div class="pt-grid">
          ${tablesHtml}
        </div>
      </div>
    `;

    setTimeout(() => window.print(), 150);
  }


  // ─── Recipe Detail Print ──────────────────────────────────────
  function printRecipeDetail(recipe) {
    if (!recipe) { App.toast('No recipe to print.', 'warning'); return; }

    const user = App.getUser();
    const now = new Date();
    const dateStr = now.toLocaleDateString('en-GB', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' });
    const timeStr = now.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });

    // Components table rows
    const components = recipe.components || [];
    const compRows = components.map(c => `
      <tr>
        <td class="rd-comp-type">${c.component_type === 'ingredient' ? 'Ingredient' : 'Sub-Recipe'}</td>
        <td class="rd-comp-name">${escHtml(c.ref_name || '—')}</td>
        <td class="rd-comp-qty">${escHtml(String(c.quantity))}</td>
        <td class="rd-comp-unit">${escHtml(c.unit)}</td>
      </tr>
    `).join('');

    // Tags
    const tagsHtml = (recipe.tags || []).length
      ? recipe.tags.map(t => `<span class="rd-tag">${escHtml(t.name)}</span>`).join('')
      : '<span style="color:#888">—</span>';

    const printArea = document.getElementById('print-area');
    printArea.innerHTML = `
      <div class="rd-sheet">

        <!-- Header -->
        <div class="rd-header">
          <div class="rd-header-left">
            <h1 class="rd-title">${escHtml(recipe.name)}</h1>
            <div class="rd-category">${escHtml(recipe.category || '—')}</div>
          </div>
          <div class="rd-header-right">
            <div class="rd-meta-row"><span class="rd-label">Base Yield</span><span class="rd-value">${recipe.base_yield} ${escHtml(recipe.yield_unit)}</span></div>
            <div class="rd-meta-row"><span class="rd-label">Status</span><span class="rd-value">${escHtml(recipe.status)}</span></div>
            <div class="rd-meta-row"><span class="rd-label">Tags</span><span class="rd-value">${tagsHtml}</span></div>
          </div>
        </div>

        ${recipe.description ? `
        <div class="rd-section">
          <div class="rd-section-title">Description</div>
          <p class="rd-description">${escHtml(recipe.description)}</p>
        </div>` : ''}

        <!-- Components -->
        <div class="rd-section">
          <div class="rd-section-title">Ingredients &amp; Components</div>
          ${components.length ? `
          <table class="rd-comp-table">
            <thead>
              <tr>
                <th>Type</th>
                <th>Name</th>
                <th>Quantity</th>
                <th>Unit</th>
              </tr>
            </thead>
            <tbody>${compRows}</tbody>
          </table>` : '<p class="rd-empty">No components defined.</p>'}
        </div>

        ${recipe.instructions ? `
        <div class="rd-section">
          <div class="rd-section-title">Instructions</div>
          <div class="rd-instructions">${escHtml(recipe.instructions).replace(/\n/g, '<br>')}</div>
        </div>` : ''}

        <!-- Footer -->
        <div class="rd-footer">
          Printed ${escHtml(dateStr)} at ${escHtml(timeStr)}
          &nbsp;·&nbsp; ${escHtml(user?.displayName || user?.username || '—')}
          &nbsp;·&nbsp; Bakery Production System
        </div>

      </div>
    `;

    setTimeout(() => window.print(), 150);
  }

  return { generate, printRecipeDetail };
})();
