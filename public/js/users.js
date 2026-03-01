/* users.js — User management page (admin only) */
'use strict';

const UsersPage = (() => {
    let allUsers = [];

    function escHtml(str) {
        return String(str || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    }

    async function load() {
        document.getElementById('new-user-btn').onclick = openAddModal;
        try {
            allUsers = await API.get('/api/users') || [];
            renderRows();
        } catch (e) { App.toast('Failed to load users.', 'error'); }
    }

    function renderRows() {
        const tbody = document.getElementById('users-tbody');
        const me = App.getUser();

        if (!allUsers.length) {
            tbody.innerHTML = `<tr><td colspan="6"><div class="empty-state"><div class="empty-icon">👥</div><h3>No users</h3></div></td></tr>`;
            return;
        }

        tbody.innerHTML = allUsers.map(u => `
      <tr>
        <td><strong>${escHtml(u.username)}</strong> ${u.id === me?.id ? '<span class="badge badge-accent">You</span>' : ''}</td>
        <td>${escHtml(u.display_name)}</td>
        <td>
          <span class="badge ${u.role === 'admin' ? 'badge-accent' : 'badge-info'}">${u.role}</span>
        </td>
        <td>
          <span class="badge ${u.active ? 'badge-success' : 'badge-danger'}">${u.active ? 'Active' : 'Inactive'}</span>
        </td>
        <td class="text-muted" style="font-size:0.8rem">${u.created_at?.slice(0, 10) || ''}</td>
        <td class="table-actions">
          <button class="btn btn-ghost btn-sm" onclick="UsersPage.openEditModal('${u.id}')">✏️ Edit</button>
          ${u.id !== me?.id ? `<button class="btn btn-danger btn-sm" onclick="UsersPage.deactivate('${u.id}', '${escHtml(u.username)}')">${u.active ? '🚫' : '✓'}</button>` : ''}
        </td>
      </tr>
    `).join('');
    }

    function openAddModal() {
        App.openModal({
            title: 'Add User',
            body: `
        <div class="form-grid col-2">
          <div class="form-group">
            <label class="form-label">Username *</label>
            <input class="form-control" id="u-username" type="text" placeholder="username" autocomplete="off" />
          </div>
          <div class="form-group">
            <label class="form-label">Display Name *</label>
            <input class="form-control" id="u-display" type="text" placeholder="Full name" />
          </div>
        </div>
        <div class="form-group">
          <label class="form-label">Password *</label>
          <input class="form-control" id="u-pass" type="password" placeholder="••••••••" autocomplete="new-password" />
        </div>
        <div class="form-group">
          <label class="form-label">Role *</label>
          <select class="form-control" id="u-role">
            <option value="staff">Staff</option>
            <option value="admin">Admin</option>
          </select>
        </div>
      `,
            footer: `
        <button class="btn btn-ghost" onclick="App.closeModal()">Cancel</button>
        <button class="btn btn-primary" onclick="UsersPage.saveNew()">Create User</button>
      `,
        });
        setTimeout(() => document.getElementById('u-username')?.focus(), 80);
    }

    async function saveNew() {
        const username = document.getElementById('u-username').value.trim();
        const display_name = document.getElementById('u-display').value.trim();
        const password = document.getElementById('u-pass').value;
        const role = document.getElementById('u-role').value;

        if (!username || !display_name || !password) {
            App.toast('All fields are required.', 'error'); return;
        }
        if (password.length < 6) {
            App.toast('Password must be at least 6 characters.', 'error'); return;
        }

        try {
            await API.post('/api/users', { username, display_name, password, role });
            App.closeModal();
            App.toast(`User "${username}" created.`, 'success');
            await load();
        } catch (e) { App.toast(e.message, 'error'); }
    }

    function openEditModal(id) {
        const user = allUsers.find(u => u.id === id);
        if (!user) return;
        App.openModal({
            title: `Edit User: ${user.username}`,
            body: `
        <div class="form-group">
          <label class="form-label">Display Name</label>
          <input class="form-control" id="eu-display" type="text" value="${escHtml(user.display_name)}" />
        </div>
        <div class="form-group">
          <label class="form-label">New Password <span class="text-muted">(leave blank to keep)</span></label>
          <input class="form-control" id="eu-pass" type="password" placeholder="New password…" autocomplete="new-password" />
        </div>
        <div class="form-group">
          <label class="form-label">Role</label>
          <select class="form-control" id="eu-role">
            <option value="staff"  ${user.role === 'staff' ? 'selected' : ''}>Staff</option>
            <option value="admin"  ${user.role === 'admin' ? 'selected' : ''}>Admin</option>
          </select>
        </div>
        <div class="form-group">
          <label class="form-label">Status</label>
          <select class="form-control" id="eu-active">
            <option value="1" ${user.active ? 'selected' : ''}>Active</option>
            <option value="0" ${!user.active ? 'selected' : ''}>Inactive</option>
          </select>
        </div>
      `,
            footer: `
        <button class="btn btn-ghost" onclick="App.closeModal()">Cancel</button>
        <button class="btn btn-primary" onclick="UsersPage.saveEdit('${id}')">Save Changes</button>
      `,
        });
    }

    async function saveEdit(id) {
        const display_name = document.getElementById('eu-display').value.trim();
        const password = document.getElementById('eu-pass').value;
        const role = document.getElementById('eu-role').value;
        const active = document.getElementById('eu-active').value === '1';

        if (!display_name) { App.toast('Display name required.', 'error'); return; }
        if (password && password.length < 6) {
            App.toast('Password must be at least 6 characters.', 'error'); return;
        }

        const payload = { display_name, role, active };
        if (password) payload.password = password;

        try {
            await API.put(`/api/users/${id}`, payload);
            App.closeModal();
            App.toast('User updated.', 'success');
            await load();
        } catch (e) { App.toast(e.message, 'error'); }
    }

    async function deactivate(id, username) {
        const user = allUsers.find(u => u.id === id);
        const action = user?.active ? 'deactivate' : 'activate';
        if (!confirm(`${action} user "${username}"?`)) return;
        try {
            await API.put(`/api/users/${id}`, { active: !user.active });
            App.toast(`User ${action}d.`, 'success');
            await load();
        } catch (e) { App.toast(e.message, 'error'); }
    }

    return { load, saveNew, openEditModal, saveEdit, deactivate };
})();
