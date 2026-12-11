// Database setup, helpers and first-run seed data.
// Uses better-sqlite3 (synchronous). Tables mirror the screens in the Figma file.
import 'dotenv/config';
import Database from 'better-sqlite3';
import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
export const db = new Database(process.env.DATABASE_PATH || path.join(here, 'data.db'));
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

// Property details shown in the header ("Shanti Nilaya · 12 Rooms").
export const PROPERTY = { name: 'Shanti Nilaya', units: 12 };

db.exec(`
CREATE TABLE IF NOT EXISTS rooms (
  id INTEGER PRIMARY KEY,
  number INTEGER NOT NULL UNIQUE,
  tenant_name TEXT,
  phone TEXT UNIQUE,
  pin_hash TEXT,
  rent INTEGER NOT NULL DEFAULT 0,
  suspended INTEGER NOT NULL DEFAULT 0,
  failed_attempts INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS owners (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  phone TEXT UNIQUE NOT NULL,
  pin_hash TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS bills (
  id INTEGER PRIMARY KEY,
  room_id INTEGER NOT NULL REFERENCES rooms(id),
  period TEXT NOT NULL,                       -- 'YYYY-MM'
  status TEXT NOT NULL DEFAULT 'due',         -- due | overdue | awaiting_confirmation | paid
  method TEXT,                                -- upi | cash | owner
  amount INTEGER,                             -- locked-in total once paid or submitted
  paid_on TEXT,
  UNIQUE(room_id, period)
);
CREATE TABLE IF NOT EXISTS charges (
  id INTEGER PRIMARY KEY,
  room_id INTEGER NOT NULL REFERENCES rooms(id),
  period TEXT NOT NULL,
  label TEXT NOT NULL,
  amount INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS invite_codes (
  code TEXT PRIMARY KEY,
  room_id INTEGER NOT NULL REFERENCES rooms(id),
  phone TEXT NOT NULL,
  tenant_name TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  used INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS notices (
  id INTEGER PRIMARY KEY,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS requests (
  id INTEGER PRIMARY KEY,
  room_id INTEGER NOT NULL REFERENCES rooms(id),
  description TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS activity (
  id INTEGER PRIMARY KEY,
  kind TEXT NOT NULL DEFAULT 'log',           -- log | flag
  text TEXT NOT NULL,
  detail TEXT,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS sessions (
  token TEXT PRIMARY KEY,
  role TEXT NOT NULL,                         -- tenant | admin
  room_id INTEGER,
  created_at TEXT NOT NULL
);
`);

// ---------- small helpers ----------

export const money = (n) => '₹' + Number(n || 0).toLocaleString('en-IN');

export function hashPin(pin) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(String(pin), salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

export function verifyPin(pin, stored) {
  const [salt, hash] = String(stored).split(':');
  const test = crypto.scryptSync(String(pin), salt, 64);
  return crypto.timingSafeEqual(Buffer.from(hash, 'hex'), test);
}

// Current billing period in Indian time, e.g. '2026-12'.
export function currentPeriod(date = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit' })
    .format(date);
}

export function nextPeriod(period) {
  const [y, m] = period.split('-').map(Number);
  return new Date(Date.UTC(y, m, 1)).toISOString().slice(0, 7); // month is 1-based here, so this is next month
}

export function periodLabel(period) {
  return new Date(`${period}-01T00:00:00+05:30`).toLocaleString('en-IN', {
    month: 'long',
    year: 'numeric',
    timeZone: 'Asia/Kolkata',
  });
}

export function log(kind, text, detail = null) {
  db.prepare('INSERT INTO activity (kind, text, detail, created_at) VALUES (?,?,?,?)')
    .run(kind, text, detail, new Date().toISOString());
}

export function ensureBill(roomId, period) {
  db.prepare("INSERT OR IGNORE INTO bills (room_id, period, status) VALUES (?,?, 'due')").run(roomId, period);
}

// Full bill view for one room and period: rent + charges, plus status.
export function billFor(roomId, period) {
  const room = db.prepare('SELECT rent FROM rooms WHERE id=?').get(roomId);
  const bill = db.prepare('SELECT * FROM bills WHERE room_id=? AND period=?').get(roomId, period);
  const draftCharges = db.prepare('SELECT id, label, amount FROM charges WHERE room_id=? AND period=? ORDER BY id')
    .all(roomId, period);
  const published = Boolean(bill?.published);
  let charges = draftCharges;
  if (published && bill.published_charges) {
    try { charges = JSON.parse(bill.published_charges); } catch { charges = draftCharges; }
  }
  const rent = published ? Number(bill.published_rent || 0) : room.rent;
  const draftTotal = room.rent + draftCharges.reduce((sum, c) => sum + c.amount, 0);
  const computed = published ? Number(bill.published_total ?? rent + charges.reduce((sum, c) => sum + c.amount, 0)) : draftTotal;
  const locked = bill && ['paid', 'awaiting_confirmation'].includes(bill.status) && bill.amount != null;
  return {
    period,
    periodLabel: periodLabel(period),
    status: bill?.status ?? 'due',
    method: bill?.method ?? null,
    paidOn: bill?.paid_on ?? null,
    rent,
    draftRent: room.rent,
    charges,
    published,
    publishedAt: bill?.published_at ?? null,
    total: locked ? bill.amount : computed,
    dueDate: `${period}-15`,
  };
}

// Display status for room tiles: vacant | paid | due | overdue.
export function roomStatus(room, period) {
  if (!room.tenant_name) return 'vacant';
  const bill = db.prepare('SELECT status FROM bills WHERE room_id=? AND period=?').get(room.id, period);
  const s = bill?.status ?? 'due';
  if (s === 'paid') return 'paid';
  if (s === 'overdue') return 'overdue';
  return 'due'; // includes awaiting_confirmation
}

// ---------- first-run seed (only when the database is empty) ----------

export function seedIfEmpty() {
  const ownerName = process.env.OWNER_NAME || 'Rajeshwar Rao';
  const ownerPhone = process.env.OWNER_PHONE || '+919000000000';
  const ownerPinHash = hashPin(process.env.OWNER_PIN || '123456');

  const existingOwner = db.prepare('SELECT id FROM owners ORDER BY id LIMIT 1').get();
  if (existingOwner) {
    db.prepare('UPDATE owners SET name=?, phone=?, pin_hash=? WHERE id=?')
      .run(ownerName, ownerPhone, ownerPinHash, existingOwner.id);
  } else {
    db.prepare('INSERT INTO owners (name, phone, pin_hash) VALUES (?,?,?)')
      .run(ownerName, ownerPhone, ownerPinHash);
  }

  const { c } = db.prepare('SELECT COUNT(*) AS c FROM rooms').get();
  if (c > 0) {
    const period = currentPeriod();
    const occupied = db.prepare('SELECT id, rent FROM rooms WHERE tenant_name IS NOT NULL').all();
    db.transaction(() => {
      for (const room of occupied) {
        ensureBill(room.id, period);
        const bill = db.prepare('SELECT published FROM bills WHERE room_id=? AND period=?').get(room.id, period);
        if (bill.published) continue;
        const charges = db.prepare('SELECT id, label, amount FROM charges WHERE room_id=? AND period=? ORDER BY id')
          .all(room.id, period);
        const total = room.rent + charges.reduce((sum, charge) => sum + charge.amount, 0);
        db.prepare(`UPDATE bills SET published=1, published_rent=?, published_total=?, published_charges=?, published_at=? WHERE room_id=? AND period=?`)
          .run(room.rent, total, JSON.stringify(charges), new Date().toISOString(), room.id, period);
      }
    })();
    return;
  }

  const period = currentPeriod();
  const now = Date.now();
  const ago = (hours) => new Date(now - hours * 3600e3).toISOString();

  db.transaction(() => {
    // Owner login
    db.prepare('INSERT INTO owners (name, phone, pin_hash) VALUES (?,?,?)').run(
      process.env.OWNER_NAME || 'Rajeshwar Rao',
      process.env.OWNER_PHONE || '+919000000000',
      hashPin(process.env.OWNER_PIN || '123456'),
    );

    // 12 rooms. Rent + status mirror the Figma mock (8 paid, 2 due, 1 overdue, 1 vacant).
    // Phone numbers are only set where the Figma file shows one.
    const rooms = [
      { n: 1, tenant: 'Ananya', rent: 7800, status: 'paid' },
      { n: 2, tenant: 'Rohan', rent: 8100, status: 'paid' },
      { n: 3, tenant: 'Priya', rent: 7750, status: 'paid' },
      { n: 4, tenant: 'Vikram', rent: 9200, status: 'due' },
      { n: 5, tenant: 'Meera', rent: 7750, status: 'paid' },
      { n: 6, tenant: 'Arjun', rent: 9950, status: 'overdue', phone: '+919900144521' },
      { n: 7, tenant: 'Karthik Menon', rent: 7500, status: 'due', phone: '+919845072310',
        charges: [['Electricity', 650], ['Water', 300]] },
      { n: 8, tenant: 'Sneha', rent: 7750, status: 'paid' },
      { n: 9, tenant: null, rent: 7750, status: null },
      { n: 10, tenant: 'Deepak', rent: 7750, status: 'paid' },
      { n: 11, tenant: 'Kavya', rent: 7750, status: 'paid' },
      { n: 12, tenant: 'Siddharth', rent: 7750, status: 'paid' },
    ];
    const insRoom = db.prepare('INSERT INTO rooms (number, tenant_name, phone, pin_hash, rent) VALUES (?,?,?,?,?)');
    const insBill = db.prepare('INSERT INTO bills (room_id, period, status, method, amount, paid_on) VALUES (?,?,?,?,?,?)');
    const insCharge = db.prepare('INSERT INTO charges (room_id, period, label, amount) VALUES (?,?,?,?)');

    for (const r of rooms) {
      // Demo PIN for the seeded tenant with a phone number: 1234. Change or remove before real use.
      const info = insRoom.run(r.n, r.tenant, r.phone ?? null, r.phone ? hashPin('1234') : null, r.rent);
      if (!r.tenant) continue;
      const roomId = info.lastInsertRowid;
      (r.charges || []).forEach(([label, amount]) => insCharge.run(roomId, period, label, amount));
      if (r.status === 'paid') {
        const total = r.rent + (r.charges || []).reduce((s, [, a]) => s + a, 0);
        insBill.run(roomId, period, 'paid', 'upi', total, `${period}-04`);
      } else {
        insBill.run(roomId, period, r.status, null, null, null);
      }
    }

    // Invite codes: one active for Room 9, one already used for Room 7.
    const room9 = db.prepare('SELECT id FROM rooms WHERE number=9').get().id;
    const room7 = db.prepare('SELECT id FROM rooms WHERE number=7').get().id;
    const inDays = new Date(now + 48 * 3600e3).toISOString();
    db.prepare('INSERT INTO invite_codes (code, room_id, phone, tenant_name, expires_at, used) VALUES (?,?,?,?,?,?)')
      .run('482917', room9, '+919741288304', 'Nikhil Sharma', inDays, 0);
    db.prepare('INSERT INTO invite_codes (code, room_id, phone, tenant_name, expires_at, used) VALUES (?,?,?,?,?,?)')
      .run('193045', room7, '+919845072310', 'Karthik Menon', ago(24 * 30), 1);

    // Owner notices (tenant home shows the first one as "Latest notice")
    const insNotice = db.prepare('INSERT INTO notices (title, body, created_at) VALUES (?,?,?)');
    insNotice.run('Water tank cleaning',
      'Overhead water tank cleaning is scheduled for Sunday, 13 Dec between 10:00 AM and 1:00 PM. Please store water in advance.',
      ago(24 * 3));
    insNotice.run('Main gate lock timing',
      'The main gate will be latched at 10:30 PM daily. Please use your spare key if returning late.',
      ago(24 * 9));
    insNotice.run('December meter reading',
      'Sub-meter readings for November usage have been added to your December rent statement.',
      ago(24 * 10));

    // Activity: flagged lockout + audit log entries
    const insAct = db.prepare('INSERT INTO activity (kind, text, detail, created_at) VALUES (?,?,?,?)');
    insAct.run('flag', 'Phone locked after 5 wrong PINs', 'Room 6 · Arjun (+91 99001 44521)', ago(2));
    insAct.run('log', 'Issued bills for 11 rooms', null, ago(60));
    insAct.run('log', 'Added Electricity ₹650 to Room 7', null, ago(90));
    insAct.run('log', 'Marked Room 2 rent as Paid (₹8,100)', null, ago(160));
  })();
}

// Migrate the bills table and return published monthly snapshots instead of live rent edits.
const billColumns = db.prepare('PRAGMA table_info(bills)').all().map((column) => column.name);
for (const [name, definition] of [
  ['published', 'INTEGER NOT NULL DEFAULT 0'],
  ['published_rent', 'INTEGER'],
  ['published_total', 'INTEGER'],
  ['published_charges', 'TEXT'],
  ['published_at', 'TEXT'],
]) {
  if (!billColumns.includes(name)) db.exec(`ALTER TABLE bills ADD COLUMN ${name} ${definition}`);
}
