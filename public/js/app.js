/* app.js — SPA router, session state, shared utilities */
'use strict';

const App = (() => {
    // ─── State ────────────────────────────────────────────────
    let currentUser = null;
    let currentPage = null;
    const selectedRecipes = new Set(); // IDs selected for workspace

    // ─── Toast ────────────────────────────────────────────────
    function toast(msg, type = 'success', duration = 3500) {
        const icons = { success: '✓', error: '✕', warning: '⚠' };
        const el = document.createElement('div');
        el.className = `toast ${type}`;
        el.innerHTML = `<span>${icons[type] || 'ℹ'}</span> ${msg}`;
        document.getElementById('toast-container').appendChild(el);
        setTimeout(() => el.remove(), duration);
    }

    // ─── Modal ────────────────────────────────────────────────
    function openModal({ title, body, footer = '', large = false, id = null }) {
        const overlay = document.getElementById('modal-overlay');
        const box = document.getElementById('modal-box');
        document.getElementById('modal-title').textContent = title;
        document.getElementById('modal-body').innerHTML = body;
        document.getElementById('modal-footer').innerHTML = footer;
        if (id) box.id = id;
        box.className = 'modal-box' + (large ? ' modal-lg' : '');
        overlay.classList.remove('hidden');
    }

    function closeModal() {
        document.getElementById('modal-overlay').classList.add('hidden');
        document.getElementById('modal-box').id = 'modal-box';
        document.getElementById('modal-body').innerHTML = '';
        document.getElementById('modal-footer').innerHTML = '';
    }

    // ─── Navigation ───────────────────────────────────────────
    function navigate(page, params = {}) {
        // Hide all pages
        document.querySelectorAll('.page').forEach(p => p.classList.remove('active'));
        document.querySelectorAll('.nav-item').forEach(n => n.classList.remove('active'));

        const pageEl = document.getElementById(`page-${page}`);
        const navEl = document.getElementById(`nav-${page}`);

        if (!pageEl) return;
        pageEl.classList.add('active');
        if (navEl) navEl.classList.add('active');

        currentPage = page;

        // Update topbar title
        const titles = {
            dashboard: '📊 Dashboard',
            recipes: '📋 Recipes',
            workspace: '🏭 Production Workspace',
            ingredients: '🧂 Ingredients',
            tags: '🏷️ Tags',
            users: '👥 User Management',
            'recipe-editor': '✏️ Recipe Editor',
            'recipe-detail': '📋 Recipe Detail',
        };
        document.getElementById('topbar-title').textContent = titles[page] || 'Bakery System';

        // Close mobile sidebar
        closeSidebar();

        // Page-specific init
        switch (page) {
            case 'dashboard': loadDashboard(); break;
            case 'recipes': RecipesPage.load(params); break;
            case 'workspace': ProductionWorkspace.load(); break;
            case 'ingredients': IngredientsPage.load(); break;
            case 'tags': TagsPage.load(); break;
            case 'users': UsersPage.load(); break;
            case 'recipe-editor': RecipeEditor.load(params); break;
            case 'recipe-detail': RecipeDetail.load(params); break;
        }

        // Store in hash
        window.location.hash = `#/${page}`;
    }

    // ─── Dashboard ────────────────────────────────────────────
    async function loadDashboard() {
        try {
            const [recipes, ingredients, tags, users] = await Promise.all([
                API.get('/api/recipes?status=active'),
                API.get('/api/ingredients'),
                API.get('/api/tags'),
                currentUser.role === 'admin' ? API.get('/api/users') : Promise.resolve([]),
            ]);
            document.getElementById('stat-recipes').textContent = recipes?.length ?? '—';
            document.getElementById('stat-ingredients').textContent = ingredients?.length ?? '—';
            document.getElementById('stat-tags').textContent = tags?.length ?? '—';
            document.getElementById('stat-users').textContent = currentUser.role === 'admin' ? (users?.length ?? '—') : '–';
        } catch (e) { /* silent */ }
    }

    // ─── Session Management ───────────────────────────────────
    function setUser(user) {
        currentUser = user;

        // Update sidebar user chip
        document.getElementById('user-display-name').textContent = user.displayName || user.username;
        document.getElementById('user-role-label').textContent = user.role;
        const initials = (user.displayName || user.username).split(' ').map(w => w[0]).join('').toUpperCase().slice(0, 2);
        document.getElementById('user-avatar').textContent = initials;

        // Show admin-only nav
        const adminSection = document.getElementById('nav-admin-section');
        if (user.role === 'admin') {
            adminSection.style.display = '';
            document.querySelectorAll('.admin-only').forEach(el => { el.style.display = ''; });
        }
    }

    function getUser() { return currentUser; }
    function isAdmin() { return currentUser?.role === 'admin'; }

    async function logout(silent = false) {
        if (!silent) await API.post('/api/auth/logout');
        currentUser = null;
        selectedRecipes.clear();
        document.getElementById('login-page').classList.remove('hidden');
        document.getElementById('app').classList.add('hidden');
    }

    // ─── Selected Recipes (workspace) ─────────────────────────
    function toggleRecipeSelection(id) {
        if (selectedRecipes.has(id)) selectedRecipes.delete(id);
        else selectedRecipes.add(id);
        updateSelectionUI();
    }
    function clearSelection() { selectedRecipes.clear(); updateSelectionUI(); }
    function getSelectedRecipeIds() { return [...selectedRecipes]; }
    function isRecipeSelected(id) { return selectedRecipes.has(id); }

    function updateSelectionUI() {
        const count = selectedRecipes.size;
        const openBtn = document.getElementById('open-workspace-btn');
        const selectedCount = document.getElementById('selected-count');
        const clearBtn = document.getElementById('clear-selection-btn');

        if (openBtn) {
            openBtn.style.display = count > 0 ? '' : 'none';
            if (selectedCount) selectedCount.textContent = count;
        }
        if (clearBtn) clearBtn.style.display = count > 0 ? '' : 'none';

        // Update card check states
        document.querySelectorAll('.recipe-card').forEach(card => {
            const id = card.dataset.id;
            const check = card.querySelector('.recipe-select-check');
            if (selectedRecipes.has(id)) {
                card.classList.add('selected');
                if (check) check.textContent = '✓';
            } else {
                card.classList.remove('selected');
                if (check) check.textContent = '';
            }
        });
    }

    // ─── Mobile sidebar ───────────────────────────────────────
    function closeSidebar() {
        document.getElementById('sidebar').classList.remove('open');
        document.getElementById('sidebar-overlay').classList.remove('show');
    }

    // ─── Bootstrap ────────────────────────────────────────────
    async function init() {
        // Bind modal close
        document.getElementById('modal-close-btn').addEventListener('click', closeModal);
        document.getElementById('modal-overlay').addEventListener('click', e => {
            if (e.target === document.getElementById('modal-overlay')) closeModal();
        });

        // Sidebar nav clicks
        document.querySelectorAll('.nav-item[data-page]').forEach(el => {
            el.addEventListener('click', () => navigate(el.dataset.page));
        });

        // Logout
        document.getElementById('logout-btn').addEventListener('click', () => logout());

        // Menu toggle (mobile)
        document.getElementById('menu-toggle').addEventListener('click', () => {
            document.getElementById('sidebar').classList.toggle('open');
            document.getElementById('sidebar-overlay').classList.toggle('show');
        });
        document.getElementById('sidebar-overlay').addEventListener('click', closeSidebar);

        // Open workspace button
        document.getElementById('open-workspace-btn')?.addEventListener('click', () => {
            navigate('workspace');
        });

        // Check existing session
        try {
            const data = await API.get('/api/auth/me');
            if (data?.user) {
                setUser(data.user);
                document.getElementById('login-page').classList.add('hidden');
                document.getElementById('app').classList.remove('hidden');
                navigate('dashboard');
            } else {
                document.getElementById('login-page').classList.remove('hidden');
            }
        } catch {
            document.getElementById('login-page').classList.remove('hidden');
        }
    }

    // Start when DOM ready
    document.addEventListener('DOMContentLoaded', init);

    // Public API
    return {
        navigate,
        toast,
        openModal,
        closeModal,
        getUser,
        isAdmin,
        logout,
        setUser,
        toggleRecipeSelection,
        clearSelection,
        getSelectedRecipeIds,
        isRecipeSelected,
        updateSelectionUI,
    };
})();
