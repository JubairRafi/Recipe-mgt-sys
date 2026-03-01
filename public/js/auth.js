/* auth.js — Login form logic */
'use strict';

document.addEventListener('DOMContentLoaded', () => {
    const form = document.getElementById('login-form');
    const errorEl = document.getElementById('login-error');
    const loginBtn = document.getElementById('login-btn');

    form.addEventListener('submit', async (e) => {
        e.preventDefault();
        errorEl.classList.remove('show');
        loginBtn.disabled = true;
        loginBtn.textContent = 'Signing in…';

        const username = document.getElementById('login-username').value.trim();
        const password = document.getElementById('login-password').value;

        try {
            const data = await API.post('/api/auth/login', { username, password });
            if (data?.user) {
                App.setUser(data.user);
                document.getElementById('login-page').classList.add('hidden');
                document.getElementById('app').classList.remove('hidden');
                App.navigate('dashboard');
            }
        } catch (err) {
            errorEl.textContent = err.message || 'Login failed.';
            errorEl.classList.add('show');
        } finally {
            loginBtn.disabled = false;
            loginBtn.textContent = 'Sign In';
        }
    });
});
