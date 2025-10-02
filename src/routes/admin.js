import { Router } from 'express';
import fs from 'fs';
import path from 'path';
import multer from 'multer';
import { fileURLToPath } from 'url';
import { body, validationResult } from 'express-validator';
import { requireAuth, requireAdmin } from '../middleware/auth.js';
import User from '../models/User.js';
import File from '../models/File.js';
import xlsx from 'xlsx';
import Group from '../models/Group.js';

const router = Router();
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Multer storage for PDFs
const uploadDir = path.resolve(process.cwd(), 'uploads', 'pdfs');
fs.mkdirSync(uploadDir, { recursive: true });
const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, uploadDir),
  filename: (req, file, cb) => {
    const unique = `${Date.now()}-${Math.round(Math.random() * 1e9)}`;
    const ext = path.extname(file.originalname) || '.pdf';
    cb(null, `${unique}${ext}`);
  }
});
const upload = multer({ storage, fileFilter: (req, file, cb) => {
  if (file.mimetype !== 'application/pdf' && !file.originalname.toLowerCase().endsWith('.pdf'))
    return cb(new Error('Only PDF files are allowed'));
  cb(null, true);
}});

router.use(requireAuth, requireAdmin);

// Groups management
router.get('/groups', async (req, res) => {
  const groups = await Group.find().sort({ name: 1 }).lean();
  res.json(groups);
});

router.post('/groups', [body('name').isString().trim().notEmpty()], async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });
  const name = String(req.body.name).trim();
  try {
    const g = await Group.create({ name });
    res.status(201).json(g);
  } catch (e) {
    if (e.code === 11000) return res.status(409).json({ error: 'Group already exists' });
    res.status(500).json({ error: 'Failed to create group' });
  }
});

router.delete('/groups/:name', async (req, res) => {
  const name = decodeURIComponent(req.params.name);
  await Group.deleteOne({ name });
  // Note: We do not cascade remove from users/files; admin should update assignments manually
  res.json({ ok: true });
});

// Users CRUD
router.get('/users', async (req, res) => {
  const page = Math.max(parseInt(req.query.page || '1', 10), 1);
  const limit = Math.min(Math.max(parseInt(req.query.limit || '10', 10), 1), 100);
  const q = (req.query.q || '').toString().trim();

  const filter = q
    ? {
        $or: [
          { firstname: { $regex: q, $options: 'i' } },
          { lastname: { $regex: q, $options: 'i' } },
          { companyid: { $regex: q, $options: 'i' } },
          { department: { $regex: q, $options: 'i' } },
          { role: { $regex: q, $options: 'i' } },
          { group: { $regex: q, $options: 'i' } },
          { groups: { $elemMatch: { $regex: q, $options: 'i' } } }
        ]
      }
    : {};

  const [total, items] = await Promise.all([
    User.countDocuments(filter),
    User.find(filter)
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean()
  ]);

  res.json({ items, total, page, limit });
});

router.post(
  '/users',
  [
    body('firstname').isString().trim().notEmpty(),
    body('lastname').isString().trim().notEmpty(),
    body('companyid').isString().trim().notEmpty(),
    body('groups').isArray({ min: 1 }).withMessage('groups must be a non-empty array'),
    body('role').optional().isIn(['user', 'admin']),
    body('birthdate').isISO8601().withMessage('YYYY-MM-DD')
  ],
  async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });
    const data = req.body;
    const d = new Date(data.birthdate);
    data.birthdate = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
    // Backward compatibility: also set legacy single group as first
    if (Array.isArray(data.groups) && data.groups.length > 0) {
      data.group = data.groups[0];
    }
    try {
      const user = await User.create(data);
      res.status(201).json(user);
    } catch (e) {
      if (e.code === 11000) return res.status(409).json({ error: 'companyid must be unique' });
      res.status(500).json({ error: 'Failed to create user' });
    }
  }
);

router.delete('/users/:id', async (req, res) => {
  await User.findByIdAndDelete(req.params.id);
  res.json({ ok: true });
});

// Delete all non-admin users
router.delete('/users', async (req, res) => {
  try {
    const result = await User.deleteMany({ role: { $ne: 'admin' } });
    res.json({ ok: true, deletedCount: result.deletedCount });
  } catch (e) {
    res.status(500).json({ error: 'Failed to delete users' });
  }
});

// Update user
router.put(
  '/users/:id',
  [
    body('firstname').optional().isString().trim().notEmpty(),
    body('lastname').optional().isString().trim().notEmpty(),
    body('companyid').optional().isString().trim().notEmpty(),
    body('role').optional().isIn(['user', 'admin']),
    body('department').optional().isString(),
    body('birthdate').optional().isISO8601().withMessage('YYYY-MM-DD'),
    body('groups').optional().isArray().withMessage('groups must be an array')
  ],
  async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });

    const update = { ...req.body };
    if (update.birthdate) {
      const d = new Date(update.birthdate);
      update.birthdate = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
    }
    if (Array.isArray(update.groups)) {
      if (update.groups.length === 0) return res.status(400).json({ error: 'groups must have at least one value' });
      update.group = update.groups[0];
    }

    try {
      const user = await User.findByIdAndUpdate(req.params.id, { $set: update }, { new: true, runValidators: true });
      if (!user) return res.status(404).json({ error: 'User not found' });
      res.json(user);
    } catch (e) {
      if (e.code === 11000) return res.status(409).json({ error: 'companyid must be unique' });
      res.status(500).json({ error: 'Failed to update user' });
    }
  }
);

// Import users from xlsx/csv
router.post('/import-users', multer({ storage: multer.memoryStorage() }).single('file'), async (req, res) => {
  // Expect file in multipart form field named 'file'
  if (!req.file) return res.status(400).json({ error: 'No file uploaded' });
  try {
    const wb = xlsx.read(req.file.buffer, { type: 'buffer' });
    const ws = wb.Sheets[wb.SheetNames[0]];
    const rows = xlsx.utils.sheet_to_json(ws, { defval: '' });

    const requiredHeaders = ['firstname','lastname','department','role','birthdate','companyid','group'];
    const headerRow = xlsx.utils.sheet_to_json(ws, { header: 1 })[0] || [];
    const headersOk = requiredHeaders.every(h => headerRow.includes(h));
    if (!headersOk) return res.status(400).json({ error: 'Invalid headers. See spec.' });

    // Build a set of existing firstname+lastname pairs to skip duplicates
    const existingUsers = await User.find({}, { firstname: 1, lastname: 1, _id: 0 }).lean();
    const existingSet = new Set(existingUsers.map(u => `${String(u.firstname).trim().toLowerCase()}|${String(u.lastname).trim().toLowerCase()}`));

    const docs = [];
    let skippedExisting = 0;
    let skippedInvalidDate = 0;

    const excelSerialToUTCDate = (n) => {
      if (typeof n !== 'number' || !isFinite(n)) return null;
      const epoch = Date.UTC(1899, 11, 30); // Excel epoch (accounts for the 1900 leap year bug via 1899-12-30)
      return new Date(epoch + n * 86400000);
    };

    const parseBirth = (val) => {
      if (!val && val !== 0) return null;
      if (val instanceof Date && !isNaN(val)) return new Date(Date.UTC(val.getUTCFullYear(), val.getUTCMonth(), val.getUTCDate()));
      if (typeof val === 'number') {
        const d = excelSerialToUTCDate(val);
        if (d && !isNaN(d)) return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
        return null;
      }
      if (typeof val === 'string') {
        const s = val.trim();
        // YYYY-MM-DD
        const m1 = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
        if (m1) {
          const y = parseInt(m1[1], 10), mo = parseInt(m1[2], 10) - 1, da = parseInt(m1[3], 10);
          return new Date(Date.UTC(y, mo, da));
        }
        // MM/DD/YYYY
        const m2 = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
        if (m2) {
          const mo = parseInt(m2[1], 10) - 1, da = parseInt(m2[2], 10), y = parseInt(m2[3], 10);
          return new Date(Date.UTC(y, mo, da));
        }
      }
      return null;
    };
    for (const r of rows) {
      if (!r.firstname || !r.lastname || !r.companyid || !r.group) continue;
      const key = `${String(r.firstname).trim().toLowerCase()}|${String(r.lastname).trim().toLowerCase()}`;
      if (existingSet.has(key)) { skippedExisting++; continue; }
      const parsed = parseBirth(r.birthdate);
      if (!parsed || isNaN(parsed)) { skippedInvalidDate++; continue; }
      const normalized = parsed;
      const doc = {
        firstname: String(r.firstname).trim(),
        lastname: String(r.lastname).trim(),
        department: r.department ? String(r.department).trim() : undefined,
        role: r.role === 'admin' ? 'admin' : 'user',
        birthdate: normalized,
        companyid: String(r.companyid).trim(),
        group: String(r.group).trim(),
        groups: [String(r.group).trim()]
      };
      docs.push(doc);
      existingSet.add(key); // avoid duplicates within the same file too
    }

    // Insert ignoring duplicates by companyid
    const ops = docs.map(d => ({ updateOne: { filter: { companyid: d.companyid }, update: { $setOnInsert: d }, upsert: true } }));
    const result = await User.bulkWrite(ops);
    res.json({ inserted: result.upsertedCount, matchedExisting: result.matchedCount, skippedExistingName: skippedExisting, skippedInvalidDate });
  } catch (e) {
    res.status(500).json({ error: e?.message || 'Failed to import users' });
  }
});

// Export users in importable format
router.get('/export-users', async (req, res) => {
  const format = (req.query.format || 'xlsx').toString().toLowerCase();
  const users = await User.find().sort({ lastname: 1, firstname: 1 }).lean();
  const rows = users.map(u => ({
    firstname: u.firstname || '',
    lastname: u.lastname || '',
    department: u.department || '',
    role: u.role || 'user',
    // Use a real Date object so Excel recognizes it as a date
    birthdate: u.birthdate ? new Date(u.birthdate) : '',
    companyid: u.companyid || '',
    group: (Array.isArray(u.groups) && u.groups.length ? u.groups[0] : (u.group || ''))
  }));

  const ws = xlsx.utils.json_to_sheet(rows);
  // Force the birthdate column (E) to use a yyyy-mm-dd number format in Excel
  if (ws['!ref']) {
    const range = xlsx.utils.decode_range(ws['!ref']);
    // Header is row 1; data starts at row 2
    for (let r = range.s.r + 1; r <= range.e.r; r++) {
      const addr = xlsx.utils.encode_cell({ r, c: 4 }); // column index 4 => 'E'
      if (ws[addr]) {
        ws[addr].z = 'yyyy-mm-dd';
      }
    }
  }
  const wb = xlsx.utils.book_new();
  xlsx.utils.book_append_sheet(wb, ws, 'Users');

  if (format === 'csv') {
    const csv = xlsx.utils.sheet_to_csv(ws);
    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', 'attachment; filename="users.csv"');
    return res.send(csv);
  }

  // default xlsx
  const buf = xlsx.write(wb, { bookType: 'xlsx', type: 'buffer' });
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', 'attachment; filename="users.xlsx"');
  return res.send(buf);
});

// Upload PDF and assign groups
router.post('/upload', upload.single('file'), async (req, res) => {
  const { groups, displayName } = req.body; // groups can be comma-separated or array
  const groupList = Array.isArray(groups) ? groups : String(groups || '').split(',').map(s => s.trim()).filter(Boolean);
  if (!req.file) return res.status(400).json({ error: 'No file uploaded' });
  if (groupList.length === 0) return res.status(400).json({ error: 'At least one group is required' });

  const relPath = path.join('uploads', 'pdfs', req.file.filename);
  const fileDoc = await File.create({
    filename: req.file.filename,
    originalName: req.file.originalname,
    displayName: displayName ? String(displayName).trim() : undefined,
    path: relPath.replace(/\\/g, '/'),
    groups: groupList
  });
  res.status(201).json(fileDoc);
});

// Admin: list files
router.get('/files', async (req, res) => {
  const page = Math.max(parseInt(req.query.page || '1', 10), 1);
  const limit = Math.min(Math.max(parseInt(req.query.limit || '10', 10), 1), 100);
  const q = (req.query.q || '').toString().trim();

  const filter = q
    ? {
        $or: [
          { displayName: { $regex: q, $options: 'i' } },
          { originalName: { $regex: q, $options: 'i' } },
          { filename: { $regex: q, $options: 'i' } },
          { groups: { $elemMatch: { $regex: q, $options: 'i' } } }
        ]
      }
    : {};

  const [total, items] = await Promise.all([
    File.countDocuments(filter),
    File.find(filter)
      .sort({ uploadDate: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean()
  ]);

  res.json({ items, total, page, limit });
});

// Admin: update file groups
router.put('/files/:id', async (req, res) => {
  const { groups, displayName } = req.body;
  const update = {};
  if (typeof displayName === 'string') update.displayName = displayName.trim();
  if (groups !== undefined) {
    const groupList = Array.isArray(groups) ? groups : String(groups || '').split(',').map(s => s.trim()).filter(Boolean);
    update.groups = groupList;
  }
  const file = await File.findByIdAndUpdate(req.params.id, { $set: update }, { new: true });
  if (!file) return res.status(404).json({ error: 'File not found' });
  res.json(file);
});

// Admin: delete file
router.delete('/files/:id', async (req, res) => {
  const file = await File.findByIdAndDelete(req.params.id);
  if (!file) return res.status(404).json({ error: 'File not found' });
  // Remove file from disk
  try {
    // Primary: current correct storage (uploads/pdfs under cwd)
    let fullPath = path.resolve(process.cwd(), file.path);
    if (fs.existsSync(fullPath)) {
      fs.unlinkSync(fullPath);
    } else {
      // Legacy fallback: extra 'server' segment from older uploads
      const legacy = path.resolve(process.cwd(), 'server', file.path);
      if (fs.existsSync(legacy)) fs.unlinkSync(legacy);
    }
  } catch {}
  res.json({ ok: true });
});

export default router;
