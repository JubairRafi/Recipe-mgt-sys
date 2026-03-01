/* api.js — Fetch wrapper for all API calls */
'use strict';

const API = (() => {
    const BASE = '';  // same origin

    async function request(method, path, body) {
        const opts = {
            method,
            headers: { 'Content-Type': 'application/json' },
            credentials: 'include',
        };
        if (body !== undefined) opts.body = JSON.stringify(body);

        const res = await fetch(BASE + path, opts);

        if (res.status === 401) {
            // Not authenticated — redirect to login
            if (window.App) App.logout(true);
            return null;
        }

        const data = await res.json().catch(() => ({}));

        if (!res.ok) {
            throw new Error(data.error || `Request failed (${res.status})`);
        }
        return data;
    }

    return {
        get: (path) => request('GET', path),
        post: (path, body) => request('POST', path, body),
        put: (path, body) => request('PUT', path, body),
        patch: (path, body) => request('PATCH', path, body),
        delete: (path) => request('DELETE', path),
    };
})();
