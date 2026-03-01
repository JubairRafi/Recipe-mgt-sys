/* ingredients.js — Ingredient management page */
'use strict';

const IngredientsPage = (() => {
  let allIngredients = [];
  let bulkParsedItems = [];

  function renderRows(list) {
    const tbody = document.getElementById('ingredients-tbody');
    const isAdmin = App.isAdmin();

    if (!list.length) {
      tbody.innerHTML = `<tr><td colspan="5"><div class="empty-state"><div class="empty-icon">🧂</div><h3>No ingredients found</h3><p>Add your first ingredient to get started.</p></div></td></tr>`;
      return;
    }

    tbody.innerHTML = list.map(ing => `
      <tr>
        <td><strong>${escHtml(ing.name)}</strong></td>
        <td>${escHtml(ing.default_unit)}</td>
        <td>
          <span class="badge ${ing.active ? 'badge-success' : 'badge-danger'}">
            ${ing.active ? 'Active' : 'Inactive'}
          </span>
        </td>
        <td class="text-muted" style="font-size:0.8rem">${ing.created_at?.slice(0, 10) || ''}</td>
        <td class="table-actions admin-only" ${isAdmin ? '' : 'style="display:none"'}>
          <button class="btn btn-ghost btn-sm" onclick="IngredientsPage.openEditModal('${ing.id}')">✏️</button>
          <button class="btn btn-ghost btn-sm" onclick="IngredientsPage.toggleActive('${ing.id}', ${ing.active})">
            ${ing.active ? '🚫 Deactivate' : '✓ Activate'}
          </button>
          <button class="btn btn-danger btn-sm" onclick="IngredientsPage.deleteIngredient('${ing.id}', '${escHtml(ing.name)}')">🗑️</button>
        </td>
      </tr>
    `).join('');
  }

  function filterAndRender() {
    const q = document.getElementById('ingredient-search').value.toLowerCase();
    const status = document.getElementById('ingredient-status-filter').value;
    let list = allIngredients;
    if (q) list = list.filter(i => i.name.toLowerCase().includes(q));
    if (status === 'true') list = list.filter(i => i.active);
    if (status === 'false') list = list.filter(i => !i.active);
    renderRows(list);
  }

  async function load() {
    const isAdmin = App.isAdmin();
    const newBtn = document.getElementById('new-ingredient-btn');
    const bulkBtn = document.getElementById('bulk-ingredient-btn');
    if (newBtn) newBtn.style.display = isAdmin ? '' : 'none';
    if (bulkBtn) bulkBtn.style.display = isAdmin ? '' : 'none';

    try {
      allIngredients = await API.get('/api/ingredients') || [];
      filterAndRender();
    } catch (e) {
      App.toast('Failed to load ingredients.', 'error');
    }

    document.getElementById('ingredient-search').oninput = filterAndRender;
    document.getElementById('ingredient-status-filter').onchange = filterAndRender;
    if (newBtn) newBtn.onclick = () => openAddModal();
    if (bulkBtn) bulkBtn.onclick = () => openBulkModal();
  }

  function openAddModal() {
    App.openModal({
      title: 'Add Ingredient',
      body: `
        <div class="form-group">
          <label class="form-label">Name *</label>
          <input class="form-control" id="ing-name" type="text" placeholder="e.g. Bread Flour" />
        </div>
        <div class="form-group">
          <label class="form-label">Default Unit *</label>
          <input class="form-control" id="ing-unit" type="text" placeholder="e.g. kg, g, ml, pcs" />
          <div class="form-hint">Manual entry — no auto conversion.</div>
        </div>
      `,
      footer: `
        <button class="btn btn-ghost" onclick="App.closeModal()">Cancel</button>
        <button class="btn btn-primary" onclick="IngredientsPage.saveNew()">Add Ingredient</button>
      `,
    });
    setTimeout(() => document.getElementById('ing-name')?.focus(), 80);
  }

  async function saveNew() {
    const name = document.getElementById('ing-name').value.trim();
    const default_unit = document.getElementById('ing-unit').value.trim();
    if (!name || !default_unit) { App.toast('Name and unit are required.', 'error'); return; }

    try {
      const created = await API.post('/api/ingredients', { name, default_unit });
      App.closeModal();
      App.toast(`Ingredient "${created.name}" added.`, 'success');
      await load();
    } catch (e) {
      App.toast(e.message, 'error');
    }
  }

  function openEditModal(id) {
    const ing = allIngredients.find(i => i.id === id);
    if (!ing) return;
    App.openModal({
      title: 'Edit Ingredient',
      body: `
        <div class="form-group">
          <label class="form-label">Name *</label>
          <input class="form-control" id="edit-ing-name" type="text" value="${escHtml(ing.name)}" />
        </div>
        <div class="form-group">
          <label class="form-label">Default Unit *</label>
          <input class="form-control" id="edit-ing-unit" type="text" value="${escHtml(ing.default_unit)}" />
        </div>
      `,
      footer: `
        <button class="btn btn-ghost" onclick="App.closeModal()">Cancel</button>
        <button class="btn btn-primary" onclick="IngredientsPage.saveEdit('${id}')">Save Changes</button>
      `,
    });
  }

  async function saveEdit(id) {
    const name = document.getElementById('edit-ing-name').value.trim();
    const default_unit = document.getElementById('edit-ing-unit').value.trim();
    if (!name || !default_unit) { App.toast('Name and unit required.', 'error'); return; }
    try {
      await API.put(`/api/ingredients/${id}`, { name, default_unit });
      App.closeModal();
      App.toast('Ingredient updated.', 'success');
      await load();
    } catch (e) { App.toast(e.message, 'error'); }
  }

  async function toggleActive(id, currentActive) {
    try {
      await API.put(`/api/ingredients/${id}`, { active: !currentActive });
      App.toast(`Ingredient ${currentActive ? 'deactivated' : 'activated'}.`, 'success');
      await load();
    } catch (e) { App.toast(e.message, 'error'); }
  }

  async function deleteIngredient(id, name) {
    if (!confirm(`Delete ingredient "${name}"? This cannot be undone.`)) return;
    try {
      await API.delete(`/api/ingredients/${id}`);
      App.toast(`Ingredient "${name}" deleted.`, 'success');
      await load();
    } catch (e) { App.toast(e.message, 'error'); }
  }

  // ─── Bulk Upload ────────────────────────────────────────────
  function openBulkModal() {
    bulkParsedItems = [];
    App.openModal({
      title: '📥 Bulk Upload Ingredients',
      body: `
        <div class="form-group">
          <label class="form-label">Upload Excel File (.xlsx)</label>
          <p style="font-size:0.78rem;color:var(--text-muted);margin-bottom:8px">
            Excel must have two columns: <strong>Name</strong> (column A) and <strong>Unit</strong> (column B).
            Row 1 is treated as the header and will be skipped.
          </p>
          <a href="/api/ingredients/template" class="btn btn-ghost btn-sm" style="margin-bottom:10px;display:inline-block">
            📄 Download Example Template
          </a>
          <input class="form-control" type="file" id="bulk-file-input" accept=".xlsx,.xls" />
        </div>
        <div id="bulk-preview" style="margin-top:12px"></div>
        <div id="bulk-results" style="margin-top:12px"></div>
      `,
      footer: `
        <button class="btn btn-ghost" onclick="App.closeModal()">Cancel</button>
        <button class="btn btn-primary" id="bulk-import-btn" disabled onclick="IngredientsPage.submitBulk()">Import</button>
      `,
    });

    setTimeout(() => {
      const fileInput = document.getElementById('bulk-file-input');
      if (fileInput) fileInput.onchange = (e) => handleBulkFile(e.target.files[0]);
    }, 80);
  }

  function handleBulkFile(file) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const wb = XLSX.read(new Uint8Array(e.target.result), { type: 'array' });
        const ws = wb.Sheets[wb.SheetNames[0]];
        const rows = XLSX.utils.sheet_to_json(ws, { header: 1 });

        bulkParsedItems = [];
        const previewRows = [];
        for (let i = 1; i < rows.length; i++) {
          const row = rows[i];
          const name = (row[0] || '').toString().trim();
          const unit = (row[1] || '').toString().trim();
          if (!name && !unit) continue;
          bulkParsedItems.push({ name, default_unit: unit });
          const valid = name && unit;
          previewRows.push(`
            <tr style="${valid ? '' : 'color:var(--danger)'}">
              <td style="padding:4px 8px;font-size:0.82rem">${i + 1}</td>
              <td style="padding:4px 8px;font-size:0.82rem">${escHtml(name) || '<em>empty</em>'}</td>
              <td style="padding:4px 8px;font-size:0.82rem">${escHtml(unit) || '<em>empty</em>'}</td>
              <td style="padding:4px 8px;font-size:0.82rem">${valid ? '✅' : '❌'}</td>
            </tr>
          `);
        }

        const preview = document.getElementById('bulk-preview');
        if (bulkParsedItems.length === 0) {
          preview.innerHTML = '<p style="color:var(--danger);font-size:0.85rem">No data rows found in the file.</p>';
          document.getElementById('bulk-import-btn').disabled = true;
          return;
        }

        preview.innerHTML = `
          <div style="font-size:0.78rem;color:var(--text-muted);margin-bottom:6px">
            <strong>${bulkParsedItems.length}</strong> rows found — preview:
          </div>
          <div style="max-height:200px;overflow-y:auto;border:1px solid var(--border-subtle);border-radius:var(--radius-sm)">
            <table style="width:100%;border-collapse:collapse">
              <thead>
                <tr style="background:var(--bg-elevated);font-size:0.72rem;text-transform:uppercase;color:var(--text-muted)">
                  <th style="padding:4px 8px;text-align:left">Row</th>
                  <th style="padding:4px 8px;text-align:left">Name</th>
                  <th style="padding:4px 8px;text-align:left">Unit</th>
                  <th style="padding:4px 8px;text-align:left">OK</th>
                </tr>
              </thead>
              <tbody>${previewRows.join('')}</tbody>
            </table>
          </div>
        `;
        document.getElementById('bulk-import-btn').disabled = false;
        document.getElementById('bulk-results').innerHTML = '';

      } catch (err) {
        document.getElementById('bulk-preview').innerHTML =
          `<p style="color:var(--danger);font-size:0.85rem">Failed to read file: ${escHtml(err.message)}</p>`;
        document.getElementById('bulk-import-btn').disabled = true;
      }
    };
    reader.readAsArrayBuffer(file);
  }

  async function submitBulk() {
    if (!bulkParsedItems.length) return;

    const btn = document.getElementById('bulk-import-btn');
    btn.disabled = true;
    btn.textContent = 'Importing…';

    try {
      const res = await API.post('/api/ingredients/bulk', { items: bulkParsedItems });
      const resultsDiv = document.getElementById('bulk-results');

      let html = '<div style="margin-top:8px">';
      if (res.created.length) {
        html += `<div style="color:var(--success);font-size:0.82rem;margin-bottom:4px">
          ✅ <strong>${res.created.length}</strong> ingredient(s) added
        </div>`;
      }
      if (res.skipped.length) {
        html += `<div style="color:var(--warning);font-size:0.82rem;margin-bottom:4px">
          ⚠️ <strong>${res.skipped.length}</strong> skipped (already exist):
          <span style="color:var(--text-muted)">${res.skipped.map(s => escHtml(s.name)).join(', ')}</span>
        </div>`;
      }
      if (res.errors.length) {
        html += `<div style="color:var(--danger);font-size:0.82rem;margin-bottom:4px">
          ❌ <strong>${res.errors.length}</strong> error(s):
          ${res.errors.map(e => `<div style="margin-left:16px">Row ${e.row}: ${escHtml(e.reason)}</div>`).join('')}
        </div>`;
      }
      html += '</div>';
      resultsDiv.innerHTML = html;

      document.getElementById('bulk-preview').style.display = 'none';
      btn.textContent = 'Done';
      btn.onclick = () => { App.closeModal(); load(); };
      btn.disabled = false;

      App.toast(`Bulk import: ${res.created.length} added, ${res.skipped.length} skipped.`, 'success');
    } catch (e) {
      App.toast('Bulk import failed: ' + e.message, 'error');
      btn.disabled = false;
      btn.textContent = 'Import';
    }
  }

  function escHtml(str) {
    return String(str || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  return { load, saveNew, saveEdit, openEditModal, toggleActive, deleteIngredient, openBulkModal, submitBulk };
})();
