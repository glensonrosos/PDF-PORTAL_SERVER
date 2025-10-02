import dotenv from 'dotenv';
import connectDB from '../lib/db.js';
import User from '../models/User.js';

// Load env
dotenv.config();

// Helper: normalize YYYY-MM-DD to UTC midnight
function normalizeDateIso(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) throw new Error(`Invalid date: ${iso}`);
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()))
}

async function main() {
  await connectDB();

  // Defaults, can be overridden by env
  const companyid = process.env.SEED_COMPANYID || 'A123';
  const birthdateStr = process.env.SEED_BIRTHDATE || '1990-05-10'; // YYYY-MM-DD
  const firstname = process.env.SEED_FIRSTNAME || 'Admin';
  const lastname = process.env.SEED_LASTNAME || 'User';
  const department = process.env.SEED_DEPARTMENT || 'IT';
  const group = process.env.SEED_GROUP || 'finance';
  const role = 'admin';

  const birthdate = normalizeDateIso(birthdateStr);

  const update = {
    $setOnInsert: { companyid, birthdate, firstname, lastname, department, role, group }
  };

  const res = await User.updateOne({ companyid }, update, { upsert: true });

  if (res.upsertedCount) {
    console.log(`Inserted admin user companyid=${companyid}`);
  } else {
    console.log(`Admin already exists for companyid=${companyid}. No changes.`);
  }

  process.exit(0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
