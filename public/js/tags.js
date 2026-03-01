/* tags.js — Tag management page */
'use strict';

const TagsPage = (() => {
    let allTags = [];
    let allRecipes = [];

    async function load() {
        const isAdmin = App.isAdmin();
        const newBtn = document.getElementById('new-tag-btn');
        if (newBtn) newBtn.style.display = isAdmin ? '' : 'none';
        if (newBtn) newBtn.onclick = openAddModal;

        try {
            [allTags, allRecipes] = await Promise.all([
                API.get('/api/tags'),
                API.get('/api/recipes?status=active'),
            ]);
            renderRows();
        } catch (e) { App.toast('Failed to load tags.', 'error'); }
    }

    function renderRows() {
        const tbody = document.getElementById('tags-tbody');
        const isAdmin = App.isAdmin();

        if (!allTags.length) {
            tbody.innerHTML = `<tr><td colspan="3"><div class="empty-state"><div class="empty-icon">🏷️</div><h3>No tags yet</h3><p>Create tags to organise your recipes.</p></div></td></tr>`;
            return;
        }

        tbody.innerHTML = allTags.map(tag => {
            const usageCount = (allRecipes || []).filter(r =>
                r.tags && r.tags.some(t => t.id === tag.id)
            ).length;
            return `
        <tr>
          <td><span class="tag-pill">🏷️ ${escHtml(tag.name)}</span></td>
          <td>
            <span class="badge badge-muted">${usageCount} recipe${usageCount !== 1 ? 's' : ''}</span>
          </td>
          <td class="table-actions admin-only" ${isAdmin ? '' : 'style="display:none"'}>
            <button class="btn btn-danger btn-sm" onclick="TagsPage.deleteTag(${tag.id}, '${escHtml(tag.name)}', ${usageCount})">🗑️</button>
          </td>
        </tr>
      `;
        }).join('');
    }

    function openAddModal() {
        App.openModal({
            title: 'Add Tag',
            body: `
        <div class="form-group">
          <label class="form-label">Tag Name *</label>
          <input class="form-control" id="tag-name" type="text" placeholder="e.g. Sourdough, Vegan…" />
        </div>
      `,
            footer: `
        <button class="btn btn-ghost" onclick="App.closeModal()">Cancel</button>
        <button class="btn btn-primary" onclick="TagsPage.saveNew()">Add Tag</button>
      `,
        });
        setTimeout(() => document.getElementById('tag-name')?.focus(), 80);
    }

    async function saveNew() {
        const name = document.getElementById('tag-name').value.trim();
        if (!name) { App.toast('Tag name is required.', 'error'); return; }
        try {
            await API.post('/api/tags', { name });
            App.closeModal();
            App.toast(`Tag "${name}" added.`, 'success');
            await load();
        } catch (e) { App.toast(e.message, 'error'); }
    }

    async function deleteTag(id, name, usageCount) {
        const msg = usageCount > 0
            ? `Delete tag "${name}"? It is used in ${usageCount} recipe(s) and will be removed from them.`
            : `Delete tag "${name}"?`;
        if (!confirm(msg)) return;
        try {
            await API.delete(`/api/tags/${id}`);
            App.toast(`Tag "${name}" deleted.`, 'success');
            await load();
        } catch (e) { App.toast(e.message, 'error'); }
    }

    function escHtml(str) {
        return String(str || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    }

    return { load, saveNew, deleteTag };
})();
