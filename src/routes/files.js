import { Router } from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { requireAuth } from '../middleware/auth.js';
import File from '../models/File.js';
import User from '../models/User.js';

const router = Router();
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

router.get('/files', requireAuth, async (req, res) => {
  const user = await User.findById(req.user.id).lean();
  if (!user) return res.status(401).json({ error: 'User not found' });
  const userGroups = Array.isArray(user.groups) && user.groups.length > 0 ? user.groups : [user.group].filter(Boolean);
  const files = await File.find({ groups: { $in: userGroups } }).sort({ uploadDate: -1 }).lean();
  res.json(files.map(f => ({ id: f._id, originalName: f.originalName, displayName: f.displayName, uploadDate: f.uploadDate })));
});

router.get('/files/:id', requireAuth, async (req, res) => {
  const fileDoc = await File.findById(req.params.id).lean();
  if (!fileDoc) return res.status(404).json({ error: 'File not found' });
  const user = await User.findById(req.user.id).lean();
  if (!user) return res.status(401).json({ error: 'User not found' });
  const userGroups = Array.isArray(user.groups) && user.groups.length > 0 ? user.groups : [user.group].filter(Boolean);
  const allowed = (fileDoc.groups || []).some(g => userGroups.includes(g));
  if (!allowed) return res.status(403).json({ error: 'Not authorized for this file' });
 
  let fullPath = path.resolve(process.cwd(), fileDoc.path);
  if (!fs.existsSync(fullPath)) {
    // Fallback for files uploaded before path fix (stored under extra 'server' segment)
    const alt = path.resolve(process.cwd(), 'server', fileDoc.path);
    if (fs.existsSync(alt)) {
      fullPath = alt;
    } else {
      return res.status(410).json({ error: 'File missing from server' });
    }
  }

  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `inline; filename="${fileDoc.originalName}"`);
  fs.createReadStream(fullPath).pipe(res);
});

export default router;
