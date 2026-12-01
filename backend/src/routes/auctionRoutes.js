import { Router } from 'express';
import { body, param } from 'express-validator';
import { asyncHandler } from '../utils/errors.js';
import { requireAuth } from '../middleware/auth.js';
import { validate, sanitizeText } from '../middleware/validate.js';
import * as c from '../controllers/auctionController.js';

const r = Router();
r.use(requireAuth);
const id = param('id').isInt({ min: 1 }).toInt();

r.get('/', asyncHandler(c.list));
r.post('/',
  body('teamCode').isString().isIn(['RCB', 'MI', 'CSK', 'KKR', 'RR', 'SRH', 'DC', 'PBKS', 'GT', 'LSG']).withMessage('Choose a valid franchise'),
  body('difficulty').optional().isIn(['EASY', 'MEDIUM', 'HARD']).withMessage('Invalid difficulty'),
  body('speed').optional().isIn(['NORMAL', 'FAST']).withMessage('Invalid speed'),
  body('name').optional().isString().isLength({ max: 60 }).customSanitizer(sanitizeText),
  body('overrides').optional().isObject(),
  body('multiplayer').optional().isBoolean().toBoolean(),
  body('overrides.countdownSeconds').optional().isInt({ min: 3, max: 30 }).toInt(),
  validate, asyncHandler(c.create));
r.get('/:id', id, validate, asyncHandler(c.summary));
r.delete('/:id', id, validate, asyncHandler(c.remove));
r.get('/:id/state', id, validate, asyncHandler(c.state));
r.post('/:id/actions/:action', id, param('action').isIn(['start', 'resume', 'pause', 'bid', 'simulate', 'autopilot', 'speed']),
  body('amount').optional({ values: 'null' }).isInt({ min: 1, max: 100000 }).withMessage('Invalid bid amount').toInt(),
  validate, asyncHandler(c.command));
r.get('/:id/squads', id, validate, asyncHandler(c.squads));
r.get('/:id/results', id, validate, asyncHandler(c.results));
r.post('/:id/rankings/recalculate', id, validate, asyncHandler(c.recalc));
r.get('/:id/history', id, validate, asyncHandler(c.history));
r.get('/:id/bids/:playerId', id, param('playerId').isInt({ min: 1 }), validate, asyncHandler(c.lotBids));
r.get('/:id/xi/:atId', id, param('atId').isInt({ min: 1 }).toInt(), validate, asyncHandler(c.getXI));
r.post('/:id/xi/:atId/preview', id, param('atId').isInt({ min: 1 }).toInt(), body('playerIds').isArray({ max: 11 }), validate, asyncHandler(c.previewXI));
r.put('/:id/xi/:atId', id, param('atId').isInt({ min: 1 }).toInt(),
  body('playerIds').isArray({ min: 11, max: 11 }).withMessage('Select exactly 11 players'),
  body('playerIds.*').isInt({ min: 1 }), body('captainId').isInt({ min: 1 }), body('viceCaptainId').isInt({ min: 1 }),
  validate, asyncHandler(c.updateXI));
r.post('/:id/xi/:atId/reset', id, param('atId').isInt({ min: 1 }).toInt(), validate, asyncHandler(c.resetTeamXI));
export default r;
