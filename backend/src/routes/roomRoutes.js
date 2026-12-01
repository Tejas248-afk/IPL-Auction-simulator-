import { Router } from 'express';
import { body, param } from 'express-validator';
import { asyncHandler } from '../utils/errors.js';
import { requireAuth } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import * as c from '../controllers/auctionController.js';

const r = Router();
r.use(requireAuth);
const code = param('code').isString().trim().toUpperCase().matches(/^[A-Z0-9]{6}$/).withMessage('Room codes are 6 letters/numbers');
r.get('/:code', code, validate, asyncHandler(c.roomInfo));
r.post('/:code/join', code, body('teamCode').isIn(['RCB', 'MI', 'CSK', 'KKR', 'RR', 'SRH', 'DC', 'PBKS', 'GT', 'LSG']).withMessage('Choose a valid franchise'), validate, asyncHandler(c.roomJoin));
r.post('/:code/leave', code, validate, asyncHandler(c.roomLeave));
export default r;
