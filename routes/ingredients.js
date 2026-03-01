'use strict';
const express = require('express');
const { v4: uuidv4 } = require('uuid');
const XLSX = require('xlsx');
const db = require('../database/db');
const { requireAuth } = require('../middleware/auth');
const { requireRole } = require('../middleware/roles');
const router = express.Router();

router.use(requireAuth);

// GET /api/ingredients/template — download example .xlsx
router.get('/template', (req, res) => {
    const wb = XLSX.utils.book_new();
    const data = [
        ['Name', 'Unit'],
        ['Bread Flour', 'kg'],
        ['Butter', 'g'],
        ['Vanilla Extract', 'ml'],
        ['Fresh Yeast', 'g'],
        ['Whole Milk', 'L'],
    ];
    const ws = XLSX.utils.aoa_to_sheet(data);
    ws['!cols'] = [{ wch: 25 }, { wch: 10 }];
    XLSX.utils.book_append_sheet(wb, ws, 'Ingredients');
    const buf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
    res.setHeader('Content-Disposition', 'attachment; filename="ingredients_template.xlsx"');
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.send(buf);
});

// POST /api/ingredients/bulk  (admin)
router.post('/bulk', requireRole('admin'), (req, res) => {
    const { items } = req.body;
    if (!Array.isArray(items) || !items.length) {
        return res.status(400).json({ error: 'items array is required.' });
    }

    const created = [];
    const skipped = [];
    const errors = [];

    const insertStmt = db.prepare('INSERT INTO ingredients (id, name, default_unit) VALUES (?, ?, ?)');
    const checkStmt = db.prepare('SELECT id FROM ingredients WHERE name = ? COLLATE NOCASE');

    const runBulk = db.transaction(() => {
        items.forEach((item, index) => {
            const name = (item.name || '').trim();
            const unit = (item.default_unit || '').trim();

            if (!name || !unit) {
                errors.push({ row: index + 2, name: name || '(empty)', reason: 'Missing name or unit' });
                return;
            }

            const existing = checkStmt.get(name);
            if (existing) {
                skipped.push({ name, reason: 'Already exists' });
                return;
            }

            const id = uuidv4();
            insertStmt.run(id, name, unit);
            created.push({ id, name, default_unit: unit });
        });
    });

    try {
        runBulk();
        res.json({ created, skipped, errors });
    } catch (e) {
        res.status(500).json({ error: 'Bulk import failed: ' + e.message });
    }
});

// GET /api/ingredients?active=true
router.get('/', (req, res) => {
    const { active } = req.query;
    let sql = 'SELECT * FROM ingredients';
    const params = [];
    if (active === 'true') { sql += ' WHERE active = 1'; }
    if (active === 'false') { sql += ' WHERE active = 0'; }
    sql += ' ORDER BY name ASC';
    res.json(db.prepare(sql).all(...params));
});

// GET /api/ingredients/:id
router.get('/:id', (req, res) => {
    const row = db.prepare('SELECT * FROM ingredients WHERE id = ?').get(req.params.id);
    if (!row) return res.status(404).json({ error: 'Ingredient not found.' });
    res.json(row);
});

// POST /api/ingredients  (admin)
router.post('/', requireRole('admin'), (req, res) => {
    const { name, default_unit } = req.body;
    if (!name || !default_unit) {
        return res.status(400).json({ error: 'name and default_unit are required.' });
    }
    const existing = db.prepare('SELECT id FROM ingredients WHERE name = ? COLLATE NOCASE').get(name.trim());
    if (existing) return res.status(409).json({ error: 'Ingredient name already exists.' });

    const id = uuidv4();
    db.prepare(`
    INSERT INTO ingredients (id, name, default_unit) VALUES (?, ?, ?)
  `).run(id, name.trim(), default_unit.trim());

    res.status(201).json({ id, name: name.trim(), default_unit: default_unit.trim(), active: 1 });
});

// PUT /api/ingredients/:id  (admin)
router.put('/:id', requireRole('admin'), (req, res) => {
    const { name, default_unit, active } = req.body;
    const row = db.prepare('SELECT id FROM ingredients WHERE id = ?').get(req.params.id);
    if (!row) return res.status(404).json({ error: 'Ingredient not found.' });

    const updates = [];
    const vals = [];
    if (name !== undefined) { updates.push('name = ?'); vals.push(name.trim()); }
    if (default_unit !== undefined) { updates.push('default_unit = ?'); vals.push(default_unit.trim()); }
    if (active !== undefined) { updates.push('active = ?'); vals.push(active ? 1 : 0); }
    updates.push("updated_at = datetime('now')");

    vals.push(req.params.id);
    db.prepare(`UPDATE ingredients SET ${updates.join(', ')} WHERE id = ?`).run(...vals);
    res.json({ success: true });
});

// DELETE /api/ingredients/:id — only if not used in any recipe
router.delete('/:id', requireRole('admin'), (req, res) => {
    const used = db.prepare(`
    SELECT id FROM recipe_components
    WHERE component_type = 'ingredient' AND ref_id = ?
    LIMIT 1
  `).get(req.params.id);

    if (used) {
        return res.status(409).json({
            error: 'Cannot delete: this ingredient is used in one or more recipes. Deactivate it instead.'
        });
    }

    db.prepare('DELETE FROM ingredients WHERE id = ?').run(req.params.id);
    res.json({ success: true });
});

module.exports = router;
