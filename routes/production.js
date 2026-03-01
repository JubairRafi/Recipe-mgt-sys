'use strict';
const express = require('express');
const db = require('../database/db');
const { requireAuth } = require('../middleware/auth');
const router = express.Router();

router.use(requireAuth);

// ─── Recursive scaling engine ─────────────────────────────────────────────────
// Returns an array of groups: { recipe, scaleFactor, ingredients, subRecipeGroups }
function scaleRecipe(recipeId, targetYield, depth = 0) {
    const MAX_DEPTH = 20;
    if (depth > MAX_DEPTH) throw new Error('Max nesting depth exceeded. Possible circular reference.');

    const recipe = db.prepare('SELECT * FROM recipes WHERE id = ?').get(recipeId);
    if (!recipe) throw new Error(`Recipe ${recipeId} not found.`);

    const scaleFactor = targetYield / recipe.base_yield;

    const components = db.prepare(`
    SELECT rc.*,
      CASE rc.component_type
        WHEN 'ingredient' THEN i.name
        WHEN 'sub_recipe' THEN r.name
      END as ref_name,
      CASE rc.component_type
        WHEN 'ingredient' THEN i.default_unit
        ELSE NULL
      END as default_unit
    FROM recipe_components rc
    LEFT JOIN ingredients i ON rc.component_type = 'ingredient' AND i.id = rc.ref_id
    LEFT JOIN recipes r     ON rc.component_type = 'sub_recipe' AND r.id = rc.ref_id
    WHERE rc.recipe_id = ?
    ORDER BY rc.sort_order ASC
  `).all(recipeId);

    const ingredients = [];
    const subRecipeGroups = [];

    for (const comp of components) {
        const scaledQty = (comp.quantity / recipe.base_yield) * targetYield;

        if (comp.component_type === 'ingredient') {
            ingredients.push({
                id: comp.id,
                ingredient_id: comp.ref_id,
                name: comp.ref_name,
                base_quantity: comp.quantity,
                scaled_quantity: parseFloat(scaledQty.toFixed(4)),
                unit: comp.unit,
            });
        } else if (comp.component_type === 'sub_recipe') {
            // Scale the sub-recipe proportionally
            const subTargetYield = (comp.quantity / recipe.base_yield) * targetYield;
            // We need the sub-recipe base yield to get the sub-recipe scale factor
            const subRecipe = db.prepare('SELECT base_yield FROM recipes WHERE id = ?').get(comp.ref_id);
            if (!subRecipe) continue;

            // subTargetYield here is in the PARENT unit (e.g. how much of this sub-recipe we need)
            // Sub-recipe scale: how much of sub-recipe's "portion" do we need?
            const subGroup = scaleRecipe(comp.ref_id, subTargetYield, depth + 1);
            subGroup.parent_component = {
                quantity: comp.quantity,
                scaled_quantity: parseFloat(scaledQty.toFixed(4)),
                unit: comp.unit,
            };
            subRecipeGroups.push(subGroup);
        }
    }

    return {
        recipe: {
            id: recipe.id,
            name: recipe.name,
            base_yield: recipe.base_yield,
            yield_unit: recipe.yield_unit,
            category: recipe.category,
        },
        target_yield: targetYield,
        scale_factor: parseFloat(scaleFactor.toFixed(6)),
        ingredients,
        sub_recipe_groups: subRecipeGroups,
    };
}

// POST /api/production/scale
// Body: { recipeId: string, targetYield: number }
router.post('/scale', (req, res) => {
    const { recipeId, targetYield } = req.body;

    if (!recipeId) return res.status(400).json({ error: 'recipeId is required.' });
    if (!targetYield || isNaN(parseFloat(targetYield)) || parseFloat(targetYield) <= 0) {
        return res.status(400).json({ error: 'targetYield must be a positive number.' });
    }

    try {
        const result = scaleRecipe(recipeId, parseFloat(targetYield));
        res.json(result);
    } catch (err) {
        res.status(400).json({ error: err.message });
    }
});

// POST /api/production/scale-batch
// Body: [{ recipeId, targetYield }, ...]
router.post('/scale-batch', (req, res) => {
    const items = req.body;
    if (!Array.isArray(items) || !items.length) {
        return res.status(400).json({ error: 'Expected an array of { recipeId, targetYield }.' });
    }

    const results = [];
    for (const item of items) {
        const { recipeId, targetYield } = item;
        if (!recipeId || !targetYield || isNaN(parseFloat(targetYield))) {
            return res.status(400).json({ error: 'Each item needs recipeId and targetYield.' });
        }
        try {
            results.push(scaleRecipe(recipeId, parseFloat(targetYield)));
        } catch (err) {
            return res.status(400).json({ error: err.message });
        }
    }

    res.json(results);
});

module.exports = router;
