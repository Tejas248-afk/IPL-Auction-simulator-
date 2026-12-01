import { Router } from 'express';
import multer from 'multer';
import { body, param } from 'express-validator';
import { asyncHandler } from '../utils/errors.js';
import { requireAuth, requireAdmin } from '../middleware/auth.js';
import { validate, sanitizeText } from '../middleware/validate.js';
import * as c from '../controllers/adminController.js';

const r = Router();
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024 } });
const dbUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 200 * 1024 * 1024 } });
const id = param('id').isInt({ min: 1 }).toInt();
const hex = (f) => body(f).optional().matches(/^#[0-9a-fA-F]{6}$/).withMessage(`${f} must be a hex colour like #1A2B3C`);

r.use(requireAuth, requireAdmin);
r.get('/dashboard', asyncHandler(c.dashboard));
r.post('/players', body('fullName').isString().trim().isLength({ min: 2, max: 80 }).customSanitizer(sanitizeText), validate, asyncHandler(c.createPlayer));
r.put('/players/order', body('playerIds').isArray({ min: 1, max: 5000 }), body('playerIds.*').isInt({ min: 1 }), validate, asyncHandler(c.setOrder));
r.put('/players/:id', id, body('fullName').optional().isString().trim().isLength({ min: 2, max: 80 }).customSanitizer(sanitizeText), validate, asyncHandler(c.updatePlayer));
r.delete('/players/:id', id, validate, asyncHandler(c.deletePlayer));
r.post('/players/import', upload.single('file'), asyncHandler(c.importPlayers));
r.get('/players/export', asyncHandler(c.exportPlayers));
r.get('/teams', asyncHandler(c.listTeams));
r.put('/teams/:id', id, body('name').optional().isString().isLength({ min: 2, max: 60 }).customSanitizer(sanitizeText),
  body('shortName').optional().isString().isLength({ min: 2, max: 6 }).customSanitizer(sanitizeText),
  body('description').optional().isString().isLength({ max: 400 }).customSanitizer(sanitizeText),
  body('homeGround').optional().isString().isLength({ max: 120 }).customSanitizer(sanitizeText),
  body('logoUrl').optional({ values: 'falsy' }).isURL({ protocols: ['http', 'https'] }).withMessage('Logo must be an http(s) URL'),
  hex('primaryColor'), hex('secondaryColor'), validate, asyncHandler(c.updateTeam));
r.get('/config', asyncHandler(c.getConfig));
r.put('/config',
  body(['startingPurse']).optional().isInt({ min: 1000, max: 100000 }).withMessage('Starting purse must be between ₹10 Cr and ₹1000 Cr'),
  body('squadSize').optional().isInt({ min: 11, max: 25 }), body('overseasLimit').optional().isInt({ min: 0, max: 25 }), body('minIndian').optional().isInt({ min: 0, max: 25 }),
  body(['minBatters', 'minBowlers', 'minAllRounders', 'minWicketkeepers']).optional().isInt({ min: 0, max: 15 }),
  body('countdownSeconds').optional().isInt({ min: 3, max: 30 }), body('defaultDifficulty').optional().isIn(['EASY', 'MEDIUM', 'HARD']),
  body('bidIncrements').optional().isArray({ min: 1, max: 8 }), body('scoringWeights').optional().isObject(), body('categoryOrder').optional().isArray(),
  validate, asyncHandler(c.updateConfig));
r.get('/logs', asyncHandler(c.logs));
r.get('/backup', asyncHandler(c.backup));
r.post('/restore', dbUpload.single('file'), asyncHandler(c.restore));
export default r;
