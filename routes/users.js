'use strict';
const express = require('express');
const bcrypt = require('bcrypt');
const { v4: uuidv4 } = require('uuid');
const db = require('../database/db');
const { requireAuth } = require('../middleware/auth');
const { requireRole } = require('../middleware/roles');
const router = express.Router();

// All user routes require auth + admin
router.use(requireAuth, requireRole('admin'));

// GET /api/users
router.get('/', (req, res) => {
    const users = db.prepare(`
    SELECT u.id, u.username, u.display_name, r.name as role, u.active, u.created_at
    FROM users u
    JOIN roles r ON r.id = u.role_id
    ORDER BY u.created_at ASC
  `).all();
    res.json(users);
});

// POST /api/users
router.post('/', (req, res) => {
    const { username, display_name, password, role } = req.body;
    if (!username || !display_name || !password || !role) {
        return res.status(400).json({ error: 'username, display_name, password, and role are required.' });
    }
    if (!['admin', 'staff'].includes(role)) {
        return res.status(400).json({ error: 'Role must be admin or staff.' });
    }

    const existing = db.prepare('SELECT id FROM users WHERE username = ?').get(username.trim());
    if (existing) return res.status(409).json({ error: 'Username already exists.' });

    const roleRow = db.prepare('SELECT id FROM roles WHERE name = ?').get(role);
    const hash = bcrypt.hashSync(password, 10);
    const id = uuidv4();

    db.prepare(`
    INSERT INTO users (id, username, display_name, password_hash, role_id)
    VALUES (?, ?, ?, ?, ?)
  `).run(id, username.trim(), display_name.trim(), hash, roleRow.id);

    res.status(201).json({ id, username: username.trim(), display_name: display_name.trim(), role, active: 1 });
});

// PUT /api/users/:id
router.put('/:id', (req, res) => {
    const { display_name, password, role, active } = req.body;
    const user = db.prepare('SELECT id FROM users WHERE id = ?').get(req.params.id);
    if (!user) return res.status(404).json({ error: 'User not found.' });

    if (role && !['admin', 'staff'].includes(role)) {
        return res.status(400).json({ error: 'Role must be admin or staff.' });
    }

    const updates = [];
    const vals = [];

    if (display_name !== undefined) { updates.push('display_name = ?'); vals.push(display_name.trim()); }
    if (password) { updates.push('password_hash = ?'); vals.push(bcrypt.hashSync(password, 10)); }
    if (active !== undefined) { updates.push('active = ?'); vals.push(active ? 1 : 0); }
    if (role) {
        const roleRow = db.prepare('SELECT id FROM roles WHERE name = ?').get(role);
        updates.push('role_id = ?'); vals.push(roleRow.id);
    }

    if (updates.length === 0) return res.status(400).json({ error: 'No fields to update.' });

    vals.push(req.params.id);
    db.prepare(`UPDATE users SET ${updates.join(', ')} WHERE id = ?`).run(...vals);
    res.json({ success: true });
});

// DELETE /api/users/:id  (soft deactivate)
router.delete('/:id', (req, res) => {
    if (req.params.id === req.session.user.id) {
        return res.status(400).json({ error: 'Cannot deactivate your own account.' });
    }
    db.prepare('UPDATE users SET active = 0 WHERE id = ?').run(req.params.id);
    res.json({ success: true });
});

module.exports = router;
