// Small AI tools that work on a few saved items at once.
import { Router } from 'express';
import { z } from 'zod';
import { MAX_RECIPES, shoppingList } from '../../services/shopping.js';

const router = Router();
const objectId = z.string().regex(/^[a-f\d]{24}$/i, 'Invalid id');

// Recipes → one merged shopping list.
router.post('/shopping-list', async (req, res) => {
  const { itemIds } = z.object({ itemIds: z.array(objectId).min(1).max(MAX_RECIPES) }).parse(req.body);
  res.json(await shoppingList(req.userId, itemIds));
});

export default router;
