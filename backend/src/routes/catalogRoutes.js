import { Router } from 'express';
import { param } from 'express-validator';
import { asyncHandler } from '../utils/errors.js';
import { requireAuth } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import * as c from '../controllers/catalogController.js';

const r = Router();
r.get('/teams', asyncHandler(c.listTeams));
r.get('/config', requireAuth, asyncHandler(c.publicConfig));
r.get('/players', requireAuth, asyncHandler(c.listPlayers));
r.get('/players/:id', requireAuth, param('id').isInt({ min: 1 }), validate, asyncHandler(c.getPlayer));
export default r;
