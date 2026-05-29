import express from 'express';
import cors from 'cors';
import morgan from 'morgan';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';

import connectDB from './lib/db.js';
import authRoutes from './routes/auth.js';
import fileRoutes from './routes/files.js';
import adminRoutes from './routes/admin.js';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();

// Middlewares
app.use(cors());
app.use(express.json({ limit: '2mb' }));
app.use(morgan('dev'));

// Optional gateway enforcement: if GATEWAY_KEY is set, require matching header on all requests
const GATEWAY_KEY = process.env.GATEWAY_KEY;
if (GATEWAY_KEY) {
  app.use((req, res, next) => {
    const provided = req.header('x-gateway-key');
    if (provided !== GATEWAY_KEY) {
      return res.status(403).json({ error: 'Forbidden' });
    }
    next();
  });
}

// Connect DB
await connectDB();

// Routes
app.use('/api/auth', authRoutes);
app.use('/api', fileRoutes);
app.use('/api/admin', adminRoutes);

// Health
app.get('/api/health', (req, res) => res.json({ ok: true }));

const PORT = process.env.PORT || 5000;
const HOST = process.env.HOST || '0.0.0.0';
app.listen(PORT, HOST, () => {
  const advertised = process.env.PUBLIC_URL || `http://10.0.1.249:${PORT}`;
  console.log(`Server listening on ${advertised} (bound to ${HOST})`);
});
