'use strict';
const express = require('express');
const { v4: uuidv4 } = require('uuid');
const db = require('../database/db');
const { requireAuth } = require('../middleware/auth');
const { requireRole } = require('../middleware/roles');
const router = express.Router();

router.use(requireAuth);

// ─── Helper: collect all sub-recipe IDs recursively (for circular check) ───
function getAllNestedSubRecipeIds(recipeId, visited = new Set()) {
    if (visited.has(recipeId)) return visited;
    visited.add(recipeId);
    const children = db.prepare(`
    SELECT ref_id FROM recipe_components
    WHERE recipe_id = ? AND component_type = 'sub_recipe'
  `).all(recipeId);
    for (const c of children) getAllNestedSubRecipeIds(c.ref_id, visited);
    return visited;
}

// ─── Helper: check if sub-recipe last_updated > recipe last_updated ──────────
function hasUpdatedSubRecipes(recipe) {
    const comps = db.prepare(`
    SELECT ref_id FROM recipe_components
    WHERE recipe_id = ? AND component_type = 'sub_recipe'
  `).all(recipe.id);
    for (const c of comps) {
        const sub = db.prepare('SELECT last_updated FROM recipes WHERE id = ?').get(c.ref_id);
        if (sub && sub.last_updated > recipe.last_updated) return true;
        // Check recursively
        const subRecipe = db.prepare('SELECT * FROM recipes WHERE id = ?').get(c.ref_id);
        if (subRecipe && hasUpdatedSubRecipes(subRecipe)) return true;
    }
    return false;
}

// ─── Helper: enrich recipe with components + tags ────────────────────────────
function enrichRecipe(recipe) {
    if (!recipe) return null;
    // Components
    const components = db.prepare(`
    SELECT rc.*, 
      CASE rc.component_type
        WHEN 'ingredient' THEN i.name
        WHEN 'sub_recipe' THEN r.name
      END as ref_name
    FROM recipe_components rc
    LEFT JOIN ingredients i ON rc.component_type = 'ingredient' AND i.id = rc.ref_id
    LEFT JOIN recipes r     ON rc.component_type = 'sub_recipe' AND r.id = rc.ref_id
    WHERE rc.recipe_id = ?
    ORDER BY rc.sort_order ASC
  `).all(recipe.id);

    // Tags
    const tags = db.prepare(`
    SELECT t.id, t.name FROM tags t
    JOIN recipe_tags rt ON rt.tag_id = t.id
    WHERE rt.recipe_id = ?
    ORDER BY t.name ASC
  `).all(recipe.id);

    return {
        ...recipe,
        components,
        tags,
        has_updated_sub_recipes: hasUpdatedSubRecipes(recipe),
    };
}

// ─── GET /api/recipes ─────────────────────────────────────────────────────────
router.get('/', (req, res) => {
    const { search, category, tag, status, ids } = req.query;

    // Multi-select by IDs
    if (ids) {
        const idList = ids.split(',').map(s => s.trim()).filter(Boolean);
        if (!idList.length) return res.json([]);
        const placeholders = idList.map(() => '?').join(',');
        const recipes = db.prepare(`
      SELECT * FROM recipes WHERE id IN (${placeholders})
    `).all(...idList);
        return res.json(recipes.map(enrichRecipe));
    }

    let sql = 'SELECT DISTINCT r.* FROM recipes r';
    const params = [];

    if (tag) {
        sql += `
      JOIN recipe_tags rt ON rt.recipe_id = r.id
      JOIN tags t ON t.id = rt.tag_id AND t.name = ?`;
        params.push(tag);
    }

    sql += ' WHERE 1=1';

    if (status) { sql += ' AND r.status = ?'; params.push(status); }
    else { sql += " AND r.status = 'active'"; }

    if (search) { sql += ' AND r.name LIKE ?'; params.push(`%${search}%`); }
    if (category) { sql += ' AND r.category = ?'; params.push(category); }

    sql += ' ORDER BY r.name ASC';

    const recipes = db.prepare(sql).all(...params);
    // Lightweight list: include tags for filter display, no full component tree
    const result = recipes.map(r => ({
        ...r,
        tags: db.prepare(`
      SELECT t.id, t.name FROM tags t
      JOIN recipe_tags rt ON rt.tag_id = t.id
      WHERE rt.recipe_id = ?
    `).all(r.id),
        has_updated_sub_recipes: hasUpdatedSubRecipes(r),
    }));

    res.json(result);
});

// ─── GET /api/recipes/:id ─────────────────────────────────────────────────────
router.get('/:id', (req, res) => {
    const recipe = db.prepare('SELECT * FROM recipes WHERE id = ?').get(req.params.id);
    if (!recipe) return res.status(404).json({ error: 'Recipe not found.' });
    res.json(enrichRecipe(recipe));
});

// ─── POST /api/recipes ────────────────────────────────────────────────────────
router.post('/', requireRole('admin'), (req, res) => {
    const { name, category, base_yield, yield_unit, description, instructions, tags = [], components = [] } = req.body;

    if (!name || !category || base_yield == null || !yield_unit) {
        return res.status(400).json({ error: 'name, category, base_yield, and yield_unit are required.' });
    }
    if (isNaN(parseFloat(base_yield)) || parseFloat(base_yield) <= 0) {
        return res.status(400).json({ error: 'base_yield must be a positive number.' });
    }

    const id = uuidv4();

    // Validate components
    for (const comp of components) {
        if (!['ingredient', 'sub_recipe'].includes(comp.component_type)) {
            return res.status(400).json({ error: 'component_type must be ingredient or sub_recipe.' });
        }
        if (!comp.ref_id || !comp.quantity || !comp.unit) {
            return res.status(400).json({ error: 'Each component needs ref_id, quantity, and unit.' });
        }
        if (isNaN(parseFloat(comp.quantity)) || parseFloat(comp.quantity) <= 0) {
            return res.status(400).json({ error: 'Component quantity must be a positive number.' });
        }
        // Circular reference check for sub_recipes
        if (comp.component_type === 'sub_recipe') {
            if (comp.ref_id === id) {
                return res.status(400).json({ error: 'A recipe cannot reference itself as a sub-recipe.' });
            }
            const nested = getAllNestedSubRecipeIds(comp.ref_id);
            if (nested.has(id)) {
                return res.status(400).json({ error: 'Circular sub-recipe reference detected.' });
            }
        }
    }

    const saveRecipe = db.transaction(() => {
        db.prepare(`
      INSERT INTO recipes (id, name, category, base_yield, yield_unit, description, instructions, updated_by)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(id, name.trim(), category, parseFloat(base_yield), yield_unit.trim(),
            description || null, instructions || null, req.session.user.id);

        const insertComp = db.prepare(`
      INSERT INTO recipe_components (id, recipe_id, component_type, ref_id, quantity, unit, sort_order)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `);
        components.forEach((c, i) => {
            insertComp.run(uuidv4(), id, c.component_type, c.ref_id, parseFloat(c.quantity), c.unit, i);
        });

        const insertTag = db.prepare('INSERT OR IGNORE INTO recipe_tags (recipe_id, tag_id) VALUES (?, ?)');
        tags.forEach(tagId => insertTag.run(id, tagId));
    });

    saveRecipe();
    res.status(201).json(enrichRecipe(db.prepare('SELECT * FROM recipes WHERE id = ?').get(id)));
});

// ─── PUT /api/recipes/:id ─────────────────────────────────────────────────────
router.put('/:id', requireRole('admin'), (req, res) => {
    const existing = db.prepare('SELECT * FROM recipes WHERE id = ?').get(req.params.id);
    if (!existing) return res.status(404).json({ error: 'Recipe not found.' });

    const { name, category, base_yield, yield_unit, description, instructions, tags = [], components = [] } = req.body;

    if (!name || !category || base_yield == null || !yield_unit) {
        return res.status(400).json({ error: 'name, category, base_yield, and yield_unit are required.' });
    }
    if (isNaN(parseFloat(base_yield)) || parseFloat(base_yield) <= 0) {
        return res.status(400).json({ error: 'base_yield must be a positive number.' });
    }

    const recipeId = req.params.id;

    // Validate components
    for (const comp of components) {
        if (comp.component_type === 'sub_recipe') {
            if (comp.ref_id === recipeId) {
                return res.status(400).json({ error: 'A recipe cannot reference itself as a sub-recipe.' });
            }
            const nested = getAllNestedSubRecipeIds(comp.ref_id);
            if (nested.has(recipeId)) {
                return res.status(400).json({ error: 'Circular sub-recipe reference detected.' });
            }
        }
    }

    const updateRecipe = db.transaction(() => {
        db.prepare(`
      UPDATE recipes SET
        name = ?, category = ?, base_yield = ?, yield_unit = ?,
        description = ?, instructions = ?,
        last_updated = datetime('now'), updated_by = ?
      WHERE id = ?
    `).run(name.trim(), category, parseFloat(base_yield), yield_unit.trim(),
            description || null, instructions || null, req.session.user.id, recipeId);

        // Replace components
        db.prepare('DELETE FROM recipe_components WHERE recipe_id = ?').run(recipeId);
        const insertComp = db.prepare(`
      INSERT INTO recipe_components (id, recipe_id, component_type, ref_id, quantity, unit, sort_order)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `);
        components.forEach((c, i) => {
            insertComp.run(uuidv4(), recipeId, c.component_type, c.ref_id, parseFloat(c.quantity), c.unit, i);
        });

        // Replace tags
        db.prepare('DELETE FROM recipe_tags WHERE recipe_id = ?').run(recipeId);
        const insertTag = db.prepare('INSERT OR IGNORE INTO recipe_tags (recipe_id, tag_id) VALUES (?, ?)');
        tags.forEach(tagId => insertTag.run(recipeId, tagId));
    });

    updateRecipe();
    res.json(enrichRecipe(db.prepare('SELECT * FROM recipes WHERE id = ?').get(recipeId)));
});

// ─── PATCH /api/recipes/:id/archive ──────────────────────────────────────────
router.patch('/:id/archive', requireRole('admin'), (req, res) => {
    const recipe = db.prepare('SELECT id, status FROM recipes WHERE id = ?').get(req.params.id);
    if (!recipe) return res.status(404).json({ error: 'Recipe not found.' });

    const newStatus = recipe.status === 'active' ? 'archived' : 'active';
    db.prepare(`
    UPDATE recipes SET status = ?, last_updated = datetime('now'), updated_by = ?
    WHERE id = ?
  `).run(newStatus, req.session.user.id, req.params.id);

    res.json({ success: true, status: newStatus });
});

// ─── GET /api/recipes/meta/categories ─────────────────────────────────────────
router.get('/meta/categories', (req, res) => {
    res.json(['Bread', 'Pastry', 'Cake', 'Filling', 'Sauce', 'Dough', 'Cream', 'Other']);
});

module.exports = router;
