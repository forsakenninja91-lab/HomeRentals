// Express API for Home Rentals. Serves /api/* and (when built) the React app from dist/.
import express from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  db, seedIfEmpty, hashPin, verifyPin, currentPeriod, nextPeriod, periodLabel,
  ensureBill, billFor, roomStatus, log, money, PROPERTY,
} from './db.js';

seedIfEmpty();

const here = path.dirname(fileURLToPath(import.meta.url));
const app = express();
app.use(express.json({ limit: '50kb' }));

// ---------- helpers ----------

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

// Wrap sync handlers so thrown HttpErrors become clean JSON responses.
const wrap = (fn) => (req, res) => {
  try {
    fn(req, res);
  } catch (err) {
    if (!(err instanceof HttpError)) console.error(err);
    res.status(err.status || 500).json({
      error: err instanceof HttpError ? err.message : 'Something went wrong. Please try again.',
    });
  }
};

const normPhone = (p) => {
  const v = String(p ?? '').replace(/[^\d+]/g, '');
  return /^\+?\d{10,15}$/.test(v) ? v : null;
};
const isPin = (p) => /^\d{4,6}$/.test(String(p ?? ''));
const isCode = (c) => /^\d{6}$/.test(String(c ?? ''));

function newSession(role, roomId, name) {
  const token = crypto.randomBytes(32).toString('hex');
  db.prepare('INSERT INTO sessions (token, role, room_id, created_at) VALUES (?,?,?,?)')
    .run(token, role, roomId ?? null, new Date().toISOString());
  return { token, role, roomId: roomId ?? null, name };
}

// Requires a valid bearer token, optionally with a given role.
function auth(role) {
  return (req, res, next) => {
    const token = (req.get('authorization') || '').replace(/^Bearer /, '');
    const session = token ? db.prepare('SELECT * FROM sessions WHERE token=?').get(token) : null;
    if (!session || (role && session.role !== role)) {
      return res.status(401).json({ error: 'Please sign in again.' });
    }
    req.session = session;
    req.token = token;
    next();
  };
}

// Tenants may only read or change their own room.
function ownRoom(req, res, next) {
  if (Number(req.params.roomId) !== req.session.room_id) {
    return res.status(403).json({ error: 'Not allowed.' });
  }
  next();
}

function roomOr404(id) {
  const room = db.prepare('SELECT * FROM rooms WHERE id=?').get(Number(id));
  if (!room) throw new HttpError(404, 'Room not found.');
  return room;
}

// ---------- auth ----------

app.post('/api/login', wrap((req, res) => {
  const { role, phone, pin } = req.body ?? {};
  const p = normPhone(phone);
  if (!p || !isPin(pin)) throw new HttpError(400, 'Enter your phone number and PIN.');

  if (role === 'admin') {
    const owner = db.prepare('SELECT * FROM owners WHERE phone=?').get(p);
    if (!owner || !verifyPin(pin, owner.pin_hash)) throw new HttpError(401, 'Incorrect phone number or PIN.');
    return res.json(newSession('admin', null, owner.name));
  }

  const room = db.prepare('SELECT * FROM rooms WHERE phone=?').get(p);
  if (!room || !room.pin_hash) throw new HttpError(401, 'Incorrect phone number or PIN.');
  if (room.failed_attempts >= 5) throw new HttpError(423, 'This phone is locked. Contact the owner.');
  if (room.suspended) throw new HttpError(403, 'Your login is suspended. Contact the owner.');

  if (!verifyPin(pin, room.pin_hash)) {
    const attempts = room.failed_attempts + 1;
    db.prepare('UPDATE rooms SET failed_attempts=? WHERE id=?').run(attempts, room.id);
    if (attempts === 5) {
      log('flag', 'Phone locked after 5 wrong PINs', `Room ${room.number} · ${room.tenant_name} (${p})`);
    }
    throw new HttpError(401, 'Incorrect phone number or PIN.');
  }
  db.prepare('UPDATE rooms SET failed_attempts=0 WHERE id=?').run(room.id);
  res.json(newSession('tenant', room.id, room.tenant_name));
}));

// First-time tenant: invite code + phone + new PIN.
app.post('/api/activate', wrap((req, res) => {
  const { phone, code, pin } = req.body ?? {};
  const p = normPhone(phone);
  if (!p) throw new HttpError(400, 'Enter a valid phone number.');
  if (!isCode(code)) throw new HttpError(400, 'Enter the 6-digit invite code.');
  if (!isPin(pin) ) throw new HttpError(400, 'Choose a 4 to 6 digit PIN.');

  const invite = db.prepare('SELECT * FROM invite_codes WHERE code=?').get(String(code));
  const valid = invite && !invite.used
    && new Date(invite.expires_at) > new Date()
    && normPhone(invite.phone) === p;
  if (!valid) throw new HttpError(400, 'That invite code is invalid or has expired.');

  try {
    db.transaction(() => {
      db.prepare('UPDATE rooms SET tenant_name=?, phone=?, pin_hash=?, failed_attempts=0 WHERE id=?')
        .run(invite.tenant_name, p, hashPin(pin), invite.room_id);
      db.prepare('UPDATE invite_codes SET used=1 WHERE code=?').run(invite.code);
    })();
  } catch {
    throw new HttpError(409, 'This phone number is already linked to a room.');
  }

  const room = db.prepare('SELECT number FROM rooms WHERE id=?').get(invite.room_id);
  log('log', `${invite.tenant_name} activated account for Room ${room.number}`);
  res.json(newSession('tenant', invite.room_id, invite.tenant_name));
}));

app.post('/api/logout', auth(), wrap((req, res) => {
  db.prepare('DELETE FROM sessions WHERE token=?').run(req.token);
  res.json({ ok: true });
}));

// ---------- tenant ----------

const T = '/api/tenant/:roomId';

// Tenant Home: rent card + latest notice
app.get(`${T}/home`, auth('tenant'), ownRoom, wrap((req, res) => {
  const room = roomOr404(req.params.roomId);
  const period = currentPeriod();
  ensureBill(room.id, period);
  const latest = db.prepare('SELECT * FROM notices ORDER BY created_at DESC LIMIT 1').get() ?? null;
  const bill = billFor(room.id, period);
  const previousDue = unpaidPreviousDue(room.id, period);
  const tenantBill = bill.published
    ? { ...bill, previousDue, total: bill.total + previousDue }
    : { ...bill, rent: 0, charges: [], previousDue, total: previousDue, published: false };
  res.json({
    property: PROPERTY,
    room: { id: room.id, number: room.number, tenantName: room.tenant_name },
    bill: tenantBill,
    latestNotice: latest,
  });
}));

// Tenant Payment: submit UPI or cash. Owner confirms afterwards.
app.post(`${T}/pay`, auth('tenant'), ownRoom, wrap((req, res) => {
  const room = roomOr404(req.params.roomId);
  const method = req.body?.method;
  if (!['upi', 'cash'].includes(method)) throw new HttpError(400, 'Choose a payment method.');

  const period = currentPeriod();
  ensureBill(room.id, period);
  const bill = billFor(room.id, period);
  if (!bill.published) throw new HttpError(409, 'This month’s rent has not been submitted by the owner yet.');
  const previousDue = unpaidPreviousDue(room.id, period);
  const total = bill.total + previousDue;
  if (['paid', 'awaiting_confirmation'].includes(bill.status)) {
    throw new HttpError(409, 'Payment is already submitted for this month.');
  }
  db.prepare("UPDATE bills SET status='awaiting_confirmation', method=?, amount=? WHERE room_id=? AND period=?")
    .run(method, total, room.id, period);
  log('log', `Room ${room.number} submitted rent via ${method === 'upi' ? 'UPI' : 'cash'}`, money(total));
  res.json({ bill: { ...billFor(room.id, period), previousDue, total } });
}));

// Tenant Bills: paid months only
app.get(`${T}/bills`, auth('tenant'), ownRoom, wrap((req, res) => {
  const room = roomOr404(req.params.roomId);
  const rows = db.prepare("SELECT period FROM bills WHERE room_id=? AND status='paid' ORDER BY period DESC LIMIT 24")
    .all(room.id);
  res.json({
    room: { id: room.id, number: room.number, tenantName: room.tenant_name },
    bills: rows.map((r) => billFor(room.id, r.period)),
  });
}));

// Download receipt as a plain-text file
app.get(`${T}/receipts/:period`, auth('tenant'), ownRoom, wrap((req, res) => {
  const room = roomOr404(req.params.roomId);
  if (!/^\d{4}-\d{2}$/.test(req.params.period)) throw new HttpError(400, 'Invalid period.');
  const bill = billFor(room.id, req.params.period);
  if (bill.status !== 'paid') throw new HttpError(404, 'Receipt not available.');

  const lines = [
    'Home Rentals · ' + PROPERTY.name,
    `Receipt for Room ${room.number}`,
    `Period: ${bill.periodLabel}`,
    '',
    `Monthly rent: ${money(bill.rent)}`,
    ...bill.charges.map((c) => `${c.label}: ${money(c.amount)}`),
    '',
    `Total paid: ${money(bill.total)}`,
    `Method: ${bill.method === 'upi' ? 'UPI' : bill.method === 'cash' ? 'Cash' : 'Owner confirmation'}`,
    `Paid on: ${bill.paidOn}`,
  ];
  res.set({
    'Content-Type': 'text/plain; charset=utf-8',
    'Content-Disposition': `attachment; filename="receipt-${room.number}-${req.params.period}.txt"`,
  });
  res.send(lines.join('\n'));
}));

// Notices list (owner announcements)
app.get(`${T}/notices`, auth('tenant'), ownRoom, wrap((req, res) => {
  res.json({ notices: db.prepare('SELECT * FROM notices ORDER BY created_at DESC').all() });
}));

// Repair request. TODO: photo upload from the Figma form is not stored yet.
app.post(`${T}/requests`, auth('tenant'), ownRoom, wrap((req, res) => {
  const room = roomOr404(req.params.roomId);
  const description = String(req.body?.description ?? '').trim();
  if (!description) throw new HttpError(400, 'Describe the issue first.');
  if (description.length > 1000) throw new HttpError(400, 'Keep the description under 1000 characters.');
  db.prepare('INSERT INTO requests (room_id, description, created_at) VALUES (?,?,?)')
    .run(room.id, description, new Date().toISOString());
  log('log', `Room ${room.number} raised a repair request`, description.slice(0, 120));
  res.status(201).json({ ok: true });
}));

// ---------- admin ----------

app.get('/api/admin/activity', auth('admin'), wrap((req, res) => {
  const flagged = db.prepare("SELECT * FROM activity WHERE kind='flag' ORDER BY created_at DESC").all();
  const audit = db.prepare("SELECT * FROM activity WHERE kind!='flag' ORDER BY created_at DESC").all();
  const inviteRows = db.prepare(`
    SELECT i.*, r.number AS room_number
    FROM invite_codes i
    JOIN rooms r ON r.id=i.room_id
    ORDER BY i.expires_at DESC
  `).all();
  const now = Date.now();
  const invites = inviteRows.map((invite) => ({
    code: invite.code,
    roomNumber: invite.room_number,
    tenantName: invite.tenant_name,
    status: invite.used ? 'Used' : (new Date(invite.expires_at).getTime() > now ? 'Active' : 'Expired'),
  }));

  res.json({
    flagged: flagged.map((row) => ({ id: row.id, text: row.text, detail: row.detail, created_at: row.created_at })),
    invites,
    audit: audit.map((row) => ({ id: row.id, text: row.text, created_at: row.created_at })),
  });
}));

app.post('/api/admin/charges/apply', auth('admin'), wrap((req, res) => {
  const label = String(req.body?.label ?? '').trim();
  const amount = Number(req.body?.amount);
  if (!label || label.length > 60) throw new HttpError(400, 'Enter a charge name.');
  if (!Number.isInteger(amount) || amount <= 0) throw new HttpError(400, 'Enter a valid amount.');

  const period = currentPeriod();
  const rooms = db.prepare('SELECT * FROM rooms WHERE tenant_name IS NOT NULL ORDER BY number').all();
  let applied = 0;
  let skipped = 0;

  db.transaction(() => {
    for (const room of rooms) {
      ensureBill(room.id, period);
      const bill = db.prepare('SELECT status, published FROM bills WHERE room_id=? AND period=?').get(room.id, period);
      if (bill.published || ['paid', 'awaiting_confirmation'].includes(bill.status)) {
        skipped++;
        continue;
      }
      db.prepare('INSERT INTO charges (room_id, period, label, amount) VALUES (?,?,?,?)')
        .run(room.id, period, label, amount);
      applied++;
    }
  })();

  log('log', `Applied ${label} ${money(amount)} to ${applied} occupied ${applied === 1 ? 'room' : 'rooms'}`,
    skipped ? `${skipped} locked or submitted ${skipped === 1 ? 'room was' : 'rooms were'} skipped` : null);
  res.status(201).json({ ok: true, applied, skipped });
}));

app.get('/api/admin/summary', auth('admin'), wrap((req, res) => {
  const period = currentPeriod();
  const rooms = db.prepare('SELECT * FROM rooms ORDER BY number').all();
  let occupied = 0, paidCount = 0, collected = 0, pendingCount = 0, pending = 0;
  for (const room of rooms) {
    if (!room.tenant_name) continue;
    occupied++;
    ensureBill(room.id, period);
    const bill = billFor(room.id, period);
    if (bill.status === 'paid') { paidCount++; collected += bill.total; }
    else { pendingCount++; pending += bill.total; }
  }
  res.json({
    period, periodLabel: periodLabel(period), property: PROPERTY,
    totalRooms: rooms.length, occupied, vacant: rooms.length - occupied,
    paidCount, collected, pendingCount, pending,
  });
}));

app.get('/api/admin/rooms', auth('admin'), wrap((req, res) => {
  const period = currentPeriod();
  const rooms = db.prepare('SELECT * FROM rooms ORDER BY number').all();
  res.json({
    rooms: rooms.map((r) => ({
      id: r.id,
      number: r.number,
      tenantName: r.tenant_name,
      status: roomStatus(r, period),
    })),
  });
}));

app.get('/api/admin/rooms/:id', auth('admin'), wrap((req, res) => {
  const room = roomOr404(req.params.id);
  const period = currentPeriod();
  const occupied = Boolean(room.tenant_name);
  if (occupied) ensureBill(room.id, period);
  res.json({
    room: {
      id: room.id, number: room.number, tenantName: room.tenant_name, phone: room.phone,
      rent: room.rent, suspended: Boolean(room.suspended), status: roomStatus(room, period),
    },
    period,
    periodLabel: periodLabel(period),
    bill: occupied ? billFor(room.id, period) : null,
  });
}));

function assertUnpaid(roomId, period) {
  const bill = db.prepare('SELECT status, published FROM bills WHERE room_id=? AND period=?').get(roomId, period);
  if (bill?.published) {
    throw new HttpError(409, 'This month has been submitted to the tenant. Changes are locked.');
  }
  if (bill && ['paid', 'awaiting_confirmation'].includes(bill.status)) {
    throw new HttpError(409, 'This month is already paid. Changes are locked.');
  }
}

app.put('/api/admin/rooms/:id/rent', auth('admin'), wrap((req, res) => {
  const room = roomOr404(req.params.id);
  const rent = Number(req.body?.rent);
  if (!Number.isInteger(rent) || rent < 0 || rent > 10000000) throw new HttpError(400, 'Enter a valid rent amount.');
  const period = currentPeriod();
  ensureBill(room.id, period);
  assertUnpaid(room.id, period);
  db.prepare('UPDATE rooms SET rent=? WHERE id=?').run(rent, room.id);
  log('log', `Updated Room ${room.number} rent to ${money(rent)}`);
  res.json({ ok: true });
}));

app.post('/api/admin/rooms/:id/publish', auth('admin'), wrap((req, res) => {
  const room = roomOr404(req.params.id);
  if (!room.tenant_name) throw new HttpError(400, 'This room has no tenant.');
  const period = currentPeriod();
  ensureBill(room.id, period);
  const bill = db.prepare('SELECT status FROM bills WHERE room_id=? AND period=?').get(room.id, period);
  if (['paid', 'awaiting_confirmation'].includes(bill.status)) {
    throw new HttpError(409, 'This month is already submitted or paid.');
  }
  const charges = db.prepare('SELECT id, label, amount FROM charges WHERE room_id=? AND period=? ORDER BY id')
    .all(room.id, period);
  const total = room.rent + charges.reduce((sum, charge) => sum + charge.amount, 0);
  db.prepare(`UPDATE bills SET status='due', published=1, published_rent=?, published_total=?, published_charges=?, published_at=? WHERE room_id=? AND period=?`)
    .run(room.rent, total, JSON.stringify(charges), new Date().toISOString(), room.id, period);
  log('log', `Published ${periodLabel(period)} rent for Room ${room.number}`, money(total));
  res.json({ ok: true, period, total });
}));

app.post('/api/admin/rooms/:id/charges', auth('admin'), wrap((req, res) => {
  const room = roomOr404(req.params.id);
  const period = currentPeriod();
  const label = String(req.body?.label ?? '').trim();
  const amount = Number(req.body?.amount);
  if (!label || label.length > 60) throw new HttpError(400, 'Enter a charge name.');
  if (!Number.isInteger(amount) || amount <= 0) throw new HttpError(400, 'Enter a valid amount.');
  assertUnpaid(room.id, period);
  ensureBill(room.id, period);
  db.prepare('INSERT INTO charges (room_id, period, label, amount) VALUES (?,?,?,?)').run(room.id, period, label, amount);
  log('log', `Added ${label} ${money(amount)} to Room ${room.number}`);
  res.status(201).json({ ok: true });
}));

app.delete('/api/admin/charges/:chargeId', auth('admin'), wrap((req, res) => {
  const charge = db.prepare('SELECT * FROM charges WHERE id=?').get(Number(req.params.chargeId));
  if (!charge) throw new HttpError(404, 'Charge not found.');
  assertUnpaid(charge.room_id, charge.period);
  db.prepare('DELETE FROM charges WHERE id=?').run(charge.id);
  const room = roomOr404(charge.room_id);
  log('log', `Removed ${charge.label} from Room ${room.number}`);
  res.json({ ok: true });
}));

app.post('/api/admin/rooms/:id/mark-paid', auth('admin'), wrap((req, res) => {
  const room = roomOr404(req.params.id);
  const period = currentPeriod();
  if (!room.tenant_name) throw new HttpError(400, 'This room has no tenant.');
  ensureBill(room.id, period);
  const bill = billFor(room.id, period);
  const previous = db.prepare("SELECT period FROM bills WHERE room_id=? AND period<? AND status!='paid' ORDER BY period").all(room.id, period);
  const previousDue = previous.reduce((sum, row) => sum + billFor(room.id, row.period).total, 0);
  const total = bill.total + previousDue;
  db.transaction(() => {
    const paidOn = new Date().toISOString().slice(0, 10);
    for (const row of previous) {
      db.prepare("UPDATE bills SET status='paid', method='owner', amount=?, paid_on=? WHERE room_id=? AND period=?")
        .run(billFor(room.id, row.period).total, paidOn, room.id, row.period);
    }
    db.prepare("UPDATE bills SET status='paid', method='owner', amount=?, paid_on=? WHERE room_id=? AND period=?")
      .run(total, paidOn, room.id, period);
  })();
  log('log', `Marked Room ${room.number} rent as Paid (${money(total)})`);
  res.json({ ok: true });
}));

app.post('/api/admin/rooms/:id/flag-overdue', auth('admin'), wrap((req, res) => {
  const room = roomOr404(req.params.id);
  const period = currentPeriod();
  if (!room.tenant_name) throw new HttpError(400, 'This room has no tenant.');
  ensureBill(room.id, period);
  const bill = db.prepare('SELECT status FROM bills WHERE room_id=? AND period=?').get(room.id, period);
  if (['paid', 'awaiting_confirmation'].includes(bill.status)) {
    throw new HttpError(409, 'Cannot flag a bill while payment is awaiting confirmation or already paid.');
  }
  if (bill.status === 'overdue') {
    db.prepare("UPDATE bills SET status='due' WHERE room_id=? AND period=?").run(room.id, period);
    log('log', `Removed overdue flag from Room ${room.number}`, room.tenant_name);
  } else {
    db.prepare("UPDATE bills SET status='overdue' WHERE room_id=? AND period=?").run(room.id, period);
    log('flag', `Flagged Room ${room.number} as overdue`, room.tenant_name);
  }
  res.json({ overdue: bill.status !== 'overdue' });
}));

app.post('/api/admin/rooms/:id/suspend', auth('admin'), wrap((req, res) => {
  const room = roomOr404(req.params.id);
  if (!room.tenant_name) throw new HttpError(400, 'This room has no tenant.');
  const suspended = room.suspended ? 0 : 1;
  db.prepare('UPDATE rooms SET suspended=? WHERE id=?').run(suspended, room.id);
  if (suspended) db.prepare('DELETE FROM sessions WHERE room_id=?').run(room.id);
  log('log', `${suspended ? 'Suspended' : 'Restored'} login for Room ${room.number}`);
  res.json({ suspended: Boolean(suspended) });
}));

app.post('/api/admin/rooms/:id/remove-tenant', auth('admin'), wrap((req, res) => {
  const room = roomOr404(req.params.id);
  db.transaction(() => {
    db.prepare('UPDATE rooms SET tenant_name=NULL, phone=NULL, pin_hash=NULL, suspended=0, failed_attempts=0 WHERE id=?')
      .run(room.id);
    db.prepare('DELETE FROM sessions WHERE room_id=?').run(room.id);
    db.prepare('UPDATE invite_codes SET used=1 WHERE room_id=? AND used=0').run(room.id);
  })();
  log('log', `Removed tenant from Room ${room.number}`);
  res.json({ ok: true });
}));

// Create a single-use invite code for a vacant room (valid 48 hours).
app.post('/api/admin/rooms/:id/invite', auth('admin'), wrap((req, res) => {
  const room = roomOr404(req.params.id);
  if (room.tenant_name) throw new HttpError(409, 'This room already has a tenant.');
  const name = String(req.body?.name ?? '').trim();
  const phone = normPhone(req.body?.phone);
  if (!name || name.length > 80) throw new HttpError(400, 'Enter the tenant’s full name.');
  if (!phone) throw new HttpError(400, 'Enter a valid phone number.');

  let code;
  do {
    code = String(crypto.randomInt(0, 1000000)).padStart(6, '0');
  } while (db.prepare('SELECT 1 FROM invite_codes WHERE code=? AND used=0').get(code));

  const expiresAt = new Date(Date.now() + 48 * 3600e3).toISOString();
  db.transaction(() => {
    db.prepare('UPDATE invite_codes SET used=1 WHERE room_id=? AND used=0').run(room.id);
    db.prepare('INSERT INTO invite_codes (code, room_id, phone, tenant_name, expires_at, used) VALUES (?,?,?,?,?,0)')
      .run(code, room.id, phone, name, expiresAt);
  })();
  log('log', `Created invite code for Room ${room.number}`, name);
  res.status(201).json({ code, expiresAt, roomNumber: room.number, tenantName: name });
}));

function unpaidPreviousDue(roomId, currentPeriodValue) {
  const rows = db.prepare("SELECT period FROM bills WHERE room_id=? AND period<? AND status!='paid' ORDER BY period").all(roomId, currentPeriodValue);
  return rows.reduce((sum, row) => sum + billFor(roomId, row.period).total, 0);
}

// Billing: pending vs paid for the current period
app.get('/api/admin/billing', auth('admin'), wrap((req, res) => {
  const period = currentPeriod();
  const rooms = db.prepare('SELECT * FROM rooms WHERE tenant_name IS NOT NULL ORDER BY number').all();
  const pending = [];
  const paid = [];
  for (const room of rooms) {
    ensureBill(room.id, period);
    const bill = billFor(room.id, period);
    const previousDue = unpaidPreviousDue(room.id, period);
    const row = {
      roomId: room.id,
      number: room.number,
      tenantName: room.tenant_name,
      status: bill.status,
      rent: bill.rent,
      charges: bill.charges,
      previousDue,
      total: bill.total + previousDue,
      method: bill.method,
      paidOn: bill.paidOn,
    };
    (bill.status === 'paid' ? paid : pending).push(row);
  }
  res.json({
    period,
    periodLabel: periodLabel(period),
    rooms: rooms.map((room) => ({ id: room.id, number: room.number, tenantName: room.tenant_name })),
    pending,
    paid,
  });
}));

app.post('/api/admin/billing/adjustment', auth('admin'), wrap((req, res) => {
  const roomId = Number(req.body?.roomId);
  const mode = String(req.body?.mode ?? '').trim();
  const amount = Number(req.body?.amount);
  const note = String(req.body?.note ?? '').trim();
  const room = roomOr404(roomId);
  if (!room.tenant_name) throw new HttpError(400, 'This room has no tenant.');
  if (!['add', 'subtract'].includes(mode)) throw new HttpError(400, 'Choose add or subtract.');
  if (!Number.isInteger(amount) || amount <= 0) throw new HttpError(400, 'Enter a valid amount.');

  const period = currentPeriod();
  ensureBill(room.id, period);
  const previousDue = unpaidPreviousDue(room.id, period);
  const currentBill = billFor(room.id, period);
  const totalDue = currentBill.total + previousDue;
  if (mode === 'subtract' && amount > totalDue) {
    throw new HttpError(400, `Amount cannot exceed the remaining due of ${money(totalDue)}.`);
  }

  const label = note || (mode === 'subtract' ? 'Installment paid' : 'Due added');
  db.transaction(() => {
    if (mode === 'add') {
      db.prepare('INSERT INTO charges (room_id, period, label, amount) VALUES (?,?,?,?)')
        .run(room.id, period, label, amount);
    } else {
      let remaining = amount;
      const periods = db.prepare("SELECT period FROM bills WHERE room_id=? AND period<=? AND status!='paid' ORDER BY period")
        .all(room.id, period);
      for (const row of periods) {
        if (remaining <= 0) break;
        const due = billFor(room.id, row.period).total;
        if (due <= 0) continue;
        const reduction = Math.min(due, remaining);
        db.prepare('INSERT INTO charges (room_id, period, label, amount) VALUES (?,?,?,?)')
          .run(room.id, row.period, label, -reduction);
        remaining -= reduction;
        if (billFor(room.id, row.period).total <= 0) {
          db.prepare("UPDATE bills SET status='paid', method='owner', amount=0, paid_on=? WHERE room_id=? AND period=?")
            .run(new Date().toISOString().slice(0, 10), room.id, row.period);
        }
      }
    }
  })();
  log('log', `${mode === 'subtract' ? 'Reduced' : 'Added'} dues for Room ${room.number} by ${money(amount)}`, note || null);
  res.status(201).json({ ok: true });
}));

app.post('/api/admin/billing/charges', auth('admin'), wrap((req, res) => {
  const roomId = Number(req.body?.roomId);
  const rows = Array.isArray(req.body?.charges) ? req.body.charges : [];
  if (rows.length === 0) throw new HttpError(400, 'No charges found.');

  const period = currentPeriod();
  ensureBill(roomId, period);
  const previousDue = unpaidPreviousDue(roomId, period);
  const currentBill = billFor(roomId, period);
  const totalDue = currentBill.total + previousDue;
  const adjustments = [];
  for (const row of rows) {
    const label = String(row.label ?? '').trim();
    const amount = Number(row.amount);
    if (!label || label.length > 60) throw new HttpError(400, 'Enter a charge name.');
    if (!Number.isInteger(amount) || amount <= 0) throw new HttpError(400, 'Enter a valid amount.');
    adjustments.push({ label, amount });
  }

  db.transaction(() => {
    for (const { label, amount } of adjustments) {
      db.prepare('INSERT INTO charges (room_id, period, label, amount) VALUES (?,?,?,?)')
        .run(roomId, period, label, amount);
    }
  })();
  log('log', `Added ${adjustments.length} charges to Room ${roomId}`, adjustments.map((a) => a.label).join(', '));
  res.status(201).json({ ok: true });
}));

app.post('/api/admin/billing/publish', auth('admin'), wrap((req, res) => {
  const period = currentPeriod();
  const rooms = db.prepare('SELECT * FROM rooms WHERE tenant_name IS NOT NULL ORDER BY number').all();
  for (const room of rooms) {
    ensureBill(room.id, period);
    const bill = billFor(room.id, period);
    const previousDue = unpaidPreviousDue(room.id, period);
    const total = bill.total + previousDue;
    db.prepare("UPDATE bills SET status='pending', amount=? WHERE room_id=? AND period=?")
      .run(total, room.id, period);
  }
  log('log', `Published bills for ${rooms.length} rooms`);
  res.json({ ok: true });
}));

app.post('/api/admin/billing/send-reminder', auth('admin'), wrap((req, res) => {
  const period = currentPeriod();
  const rooms = db.prepare("SELECT r.*, b.status, b.amount, b.paid_on FROM rooms r JOIN bills b ON r.id=b.room_id WHERE b.period=? AND b.status!='paid' ORDER BY r.number")
    .all(period);
  for (const room of rooms) {
    const message = `Reminder: Rent is due for Room ${room.number}. Amount: ${money(room.amount)}.`;
    log('sms', `Sending to ${room.phone}: ${message}`);
  }
  res.json({ ok: true });
}));

app.post('/api/admin/billing/settle', auth('admin'), wrap((req, res) => {
  const period = currentPeriod();
  const rooms = db.prepare('SELECT * FROM rooms WHERE tenant_name IS NOT NULL ORDER BY number').all();
  for (const room of rooms) {
    ensureBill(room.id, period);
    const bill = billFor(room.id, period);
    const previousDue = unpaidPreviousDue(room.id, period);
    const total = bill.total + previousDue;
    db.prepare("UPDATE bills SET status='paid', amount=?, paid_on=? WHERE room_id=? AND period=?")
      .run(total, new Date().toISOString().slice(0, 10), room.id, period);
  }
  log('log', `Settled bills for ${rooms.length} rooms`);
  res.json({ ok: true });
}));

app.post('/api/admin/billing/:roomId/payment-response', auth('admin'), wrap((req, res) => {
  const room = roomOr404(req.params.roomId);
  const period = currentPeriod();
  ensureBill(room.id, period);
  const response = String(req.body?.response ?? '').trim();
  const bill = db.prepare('SELECT status, amount FROM bills WHERE room_id=? AND period=?').get(room.id, period);
  if (bill.status !== 'awaiting_confirmation') {
    throw new HttpError(409, 'This room is not awaiting payment confirmation.');
  }

  if (response === 'received') {
    db.prepare("UPDATE bills SET status='paid', paid_on=? WHERE room_id=? AND period=?")
      .run(new Date().toISOString().slice(0, 10), room.id, period);
    log('log', `Admin received payment from Room ${room.number}`, money(bill.amount));
  } else if (response === 'not_received') {
    db.prepare("UPDATE bills SET status='due', method=NULL, amount=NULL, paid_on=NULL WHERE room_id=? AND period=?")
      .run(room.id, period);
    log('log', `Admin marked payment not received for Room ${room.number}`);
  } else {
    throw new HttpError(400, 'Choose received or not received.');
  }

  res.json({ ok: true });
}));

// ---------- static frontend (production) ----------

const distDir = path.join(here, '..', 'dist');
if (fs.existsSync(distDir)) {
  app.use(express.static(distDir));
  app.get(/^\/(?!api\/).*/, (req, res) => res.sendFile(path.join(distDir, 'index.html')));
}

app.use((req, res) => res.status(404).json({ error: 'Not found' }));

const PORT = Number(process.env.PORT) || 3001;
app.listen(PORT, () => console.log(`Home Rentals API on http://localhost:${PORT}`));
