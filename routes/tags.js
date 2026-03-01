'use strict';
const express = require('express');
const db = require('../database/db');
const { requireAuth } = require('../middleware/auth');
const { requireRole } = require('../middleware/roles');
const router = express.Router();

router.use(requireAuth);

// GET /api/tags
router.get('/', (req, res) => {
    res.json(db.prepare('SELECT * FROM tags ORDER BY name ASC').all());
});

// POST /api/tags  (admin)
router.post('/', requireRole('admin'), (req, res) => {
    const { name } = req.body;
    if (!name) return res.status(400).json({ error: 'Tag name is required.' });

    const existing = db.prepare('SELECT id FROM tags WHERE name = ? COLLATE NOCASE').get(name.trim());
    if (existing) return res.status(409).json({ error: 'Tag already exists.' });

    const info = db.prepare('INSERT INTO tags (name) VALUES (?)').run(name.trim());
    res.status(201).json({ id: info.lastInsertRowid, name: name.trim() });
});

// DELETE /api/tags/:id  (admin)
router.delete('/:id', requireRole('admin'), (req, res) => {
    db.prepare('DELETE FROM tags WHERE id = ?').run(req.params.id);
    res.json({ success: true });
});

module.exports = router;
