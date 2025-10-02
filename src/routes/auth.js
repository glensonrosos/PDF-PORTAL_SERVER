import { Router } from 'express';
import jwt from 'jsonwebtoken';
import { body, validationResult } from 'express-validator';
import User from '../models/User.js';

const router = Router();

function escapeRegex(str) {
  return String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

router.post(
  '/login',
  [
    body('companyid').isString().trim().notEmpty(),
    body('birthdate').isISO8601().withMessage('birthdate must be YYYY-MM-DD')
  ],
  async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });

    const { companyid, birthdate } = req.body;

    // Normalize input date to UTC midnight
    const d = new Date(birthdate);
    const normalized = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));

    // Case-insensitive companyid match
    const cidRegex = new RegExp(`^${escapeRegex(companyid)}$`, 'i');
    const user = await User.findOne({ companyid: cidRegex, birthdate: normalized }).lean();
    if (!user) return res.status(401).json({ error: 'Invalid credentials' });

    const token = jwt.sign({ id: user._id, role: user.role }, process.env.JWT_SECRET, {
      expiresIn: '8h'
    });

    res.json({ token, user: { id: user._id, role: user.role, firstname: user.firstname, lastname: user.lastname } });
  }
);

export default router;
