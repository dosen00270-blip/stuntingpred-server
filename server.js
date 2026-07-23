require('dotenv').config();
const express = require('express');
const cors = require('cors');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { Pool } = require('pg');
const path = require('path');

const app = express();
app.use(cors());
app.use(express.json());

const JWT_SECRET = process.env.JWT_SECRET || 'change-this-secret-in-production';
const PORT = process.env.PORT || 3000;

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.DATABASE_URL && process.env.DATABASE_URL.includes('supabase')
    ? { rejectUnauthorized: false }
    : false
});

// ───────────────────────────────────────────────
// Helpers
// ───────────────────────────────────────────────
function ok(data) { return { success: true, data }; }
function fail(error) { return { success: false, error }; }
function stripPwd(u) { if (!u) return u; const { password, ...rest } = u; return rest; }

function authMiddleware(req, res, next) {
  const h = req.headers['authorization'] || '';
  const token = h.startsWith('Bearer ') ? h.slice(7) : null;
  if (!token) return res.json(fail('Belum login'));
  try {
    const payload = jwt.verify(token, JWT_SECRET);
    req.userId = payload.uid;
    next();
  } catch (e) {
    return res.json(fail('Sesi berakhir, silakan login lagi'));
  }
}

async function currentUser(req) {
  const r = await pool.query('SELECT * FROM users WHERE id=$1', [req.userId]);
  return r.rows[0] || null;
}

async function lastMeasurement(toddlerId) {
  const r = await pool.query(
    'SELECT * FROM measurements WHERE toddler_id=$1 ORDER BY measure_date DESC, id DESC LIMIT 1',
    [toddlerId]
  );
  return r.rows[0] || null;
}

// ───────────────────────────────────────────────
// SEED default users on first boot
// ───────────────────────────────────────────────
async function seed() {
  const { rows } = await pool.query('SELECT COUNT(*)::int AS n FROM users');
  if (rows[0].n > 0) return;
  const seeds = [
    { nik: 'superadmin', password: 'admin123', name: 'Administrator', role: 'admin', puskesmas: 'Dinas Kesehatan', zone: 'all' },
    { nik: 'kader001', password: 'kader123', name: 'Kader Posyandu', role: 'kader', puskesmas: 'Posyandu Melati', zone: 'all' },
    { nik: '1901234567890001', password: 'peneliti123', name: 'Peneliti', role: 'researcher', puskesmas: 'Universitas', zone: 'all' }
  ];
  for (const s of seeds) {
    const hash = await bcrypt.hash(s.password, 10);
    await pool.query(
      'INSERT INTO users (nik,password,name,role,puskesmas,zone,active) VALUES ($1,$2,$3,$4,$5,$6,1)',
      [s.nik, hash, s.name, s.role, s.puskesmas, s.zone]
    );
  }
  console.log('Seeded default users: superadmin/admin123, kader001/kader123, 1901234567890001/peneliti123');
}

// ───────────────────────────────────────────────
// AUTH
// ───────────────────────────────────────────────
app.post('/api/auth/login', async (req, res) => {
  const { nik, password } = req.body;
  if (!nik || !password) return res.json(fail('NIK dan password wajib diisi'));
  const r = await pool.query('SELECT * FROM users WHERE nik=$1', [nik]);
  const u = r.rows[0];
  if (!u || !u.active) return res.json(fail('NIK atau password salah'));
  const match = await bcrypt.compare(password, u.password);
  if (!match) return res.json(fail('NIK atau password salah'));
  const token = jwt.sign({ uid: u.id }, JWT_SECRET, { expiresIn: '30d' });
  res.json(ok({ token, user: stripPwd(u) }));
});

app.get('/api/auth/me', authMiddleware, async (req, res) => {
  const u = await currentUser(req);
  if (!u) return res.json(fail('User tidak ditemukan'));
  res.json(ok(stripPwd(u)));
});

app.post('/api/auth/change-password', authMiddleware, async (req, res) => {
  const u = await currentUser(req);
  if (!u) return res.json(fail('User tidak ditemukan'));
  const match = await bcrypt.compare(req.body.old_password || '', u.password);
  if (!match) return res.json(fail('Password lama salah'));
  const hash = await bcrypt.hash(req.body.new_password, 10);
  await pool.query('UPDATE users SET password=$1 WHERE id=$2', [hash, u.id]);
  res.json(ok(null));
});

// ───────────────────────────────────────────────
// DASHBOARD
// ───────────────────────────────────────────────
app.get('/api/dashboard', authMiddleware, async (req, res) => {
  const tods = (await pool.query('SELECT * FROM toddlers')).rows;
  const meas = (await pool.query('SELECT * FROM measurements')).rows;
  const byRisk = {}, byZone = {};
  for (const t of tods) {
    const ms = meas.filter(m => m.toddler_id === t.id)
      .sort((a, b) => String(a.measure_date).localeCompare(String(b.measure_date)) || a.id - b.id);
    const lm = ms[ms.length - 1] || null;
    const risk = lm ? (lm.risk_level || 'Rendah') : 'Rendah';
    byRisk[risk] = (byRisk[risk] || 0) + 1;
    const zone = t.zone || 'lowlands';
    if (!byZone[zone]) byZone[zone] = { zone, total: 0, stunted: 0 };
    byZone[zone].total++;
    if (lm && (lm.stunting_status === 'Stunted' || lm.stunting_status === 'Severely Stunted')) byZone[zone].stunted++;
  }
  const recent = meas.slice()
    .sort((a, b) => String(b.measure_date).localeCompare(String(a.measure_date)) || b.id - a.id)
    .slice(0, 5)
    .map(m => ({ ...m, toddler_name: (tods.find(t => t.id === m.toddler_id) || {}).name || '—' }));
  res.json(ok({
    total: tods.length,
    by_risk: Object.keys(byRisk).map(k => ({ risk_level: k, n: byRisk[k] })),
    by_zone: Object.values(byZone),
    recent_measurements: recent
  }));
});

// ───────────────────────────────────────────────
// TODDLERS
// ───────────────────────────────────────────────
app.get('/api/toddlers', authMiddleware, async (req, res) => {
  let tods = (await pool.query('SELECT * FROM toddlers ORDER BY id DESC')).rows;
  const meas = (await pool.query('SELECT * FROM measurements')).rows;
  const { zone, search } = req.query;
  if (zone && zone !== 'all') tods = tods.filter(t => t.zone === zone);
  if (search) tods = tods.filter(t => (t.name || '').toLowerCase().includes(String(search).toLowerCase()));
  const out = tods.map(t => {
    const ms = meas.filter(m => m.toddler_id === t.id)
      .sort((a, b) => String(a.measure_date).localeCompare(String(b.measure_date)) || a.id - b.id);
    const lm = ms[ms.length - 1] || null;
    return {
      ...t,
      last_risk: lm ? lm.risk_level : null,
      last_height: lm ? lm.height_cm : null,
      last_status: lm ? lm.stunting_status : null,
      visit_count: ms.length
    };
  });
  res.json(ok(out));
});

app.get('/api/toddlers/:id', authMiddleware, async (req, res) => {
  const r = await pool.query('SELECT * FROM toddlers WHERE id=$1', [req.params.id]);
  if (!r.rows[0]) return res.json(fail('Balita tidak ditemukan'));
  res.json(ok(r.rows[0]));
});

app.post('/api/toddlers', authMiddleware, async (req, res) => {
  const d = req.body;
  const cols = ['nik_balita','name','birth_date','gender','birth_weight','birth_height','zone','village',
    'mother_name','mother_age','mother_height','mother_edu','mother_illness','mother_ctps','father_edu',
    'family_income','family_members','water_source','toilet_type','waste_mgmt','floor_type',
    'sanitation_score','excl_breastfeed','infection_hist'];
  const vals = cols.map(c => d[c] ?? null);
  const placeholders = cols.map((_, i) => `$${i + 1}`).join(',');
  const r = await pool.query(
    `INSERT INTO toddlers (${cols.join(',')}, created_by) VALUES (${placeholders}, $${cols.length + 1}) RETURNING *`,
    [...vals, req.userId]
  );
  res.json(ok(r.rows[0]));
});

app.put('/api/toddlers/:id', authMiddleware, async (req, res) => {
  const old = (await pool.query('SELECT * FROM toddlers WHERE id=$1', [req.params.id])).rows[0];
  if (!old) return res.json(fail('Balita tidak ditemukan'));
  const merged = { ...old, ...req.body };
  const cols = ['nik_balita','name','birth_date','gender','birth_weight','birth_height','zone','village',
    'mother_name','mother_age','mother_height','mother_edu','mother_illness','mother_ctps','father_edu',
    'family_income','family_members','water_source','toilet_type','waste_mgmt','floor_type',
    'sanitation_score','excl_breastfeed','infection_hist'];
  const sets = cols.map((c, i) => `${c}=$${i + 1}`).join(',');
  const vals = cols.map(c => merged[c] ?? null);
  const r = await pool.query(`UPDATE toddlers SET ${sets} WHERE id=$${cols.length + 1} RETURNING *`, [...vals, old.id]);
  res.json(ok(r.rows[0]));
});

app.delete('/api/toddlers/:id', authMiddleware, async (req, res) => {
  await pool.query('DELETE FROM toddlers WHERE id=$1', [req.params.id]);
  res.json(ok(null));
});

// ───────────────────────────────────────────────
// MEASUREMENTS
// ───────────────────────────────────────────────
app.get('/api/toddlers/:id/measurements', authMiddleware, async (req, res) => {
  const r = await pool.query(
    'SELECT * FROM measurements WHERE toddler_id=$1 ORDER BY measure_date ASC, id ASC',
    [req.params.id]
  );
  res.json(ok(r.rows));
});

app.post('/api/toddlers/:id/measurements', authMiddleware, async (req, res) => {
  const u = await currentUser(req);
  const d = req.body;
  const r = await pool.query(
    `INSERT INTO measurements
     (toddler_id, measure_date, age_months, height_cm, weight_kg, head_circ_cm, arm_circ_cm,
      z_score_hfa, stunting_status, risk_level, risk_prob, notes, intervention, measured_by, measured_by_name)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15) RETURNING *`,
    [req.params.id, d.measure_date, d.age_months, d.height_cm, d.weight_kg, d.head_circ_cm, d.arm_circ_cm,
     d.z_score_hfa, d.stunting_status, d.risk_level, d.risk_prob, d.notes, d.intervention, req.userId, u ? u.name : null]
  );
  res.json(ok(r.rows[0]));
});

// ───────────────────────────────────────────────
// QUALITATIVE
// ───────────────────────────────────────────────
app.post('/api/qualitative', authMiddleware, async (req, res) => {
  const d = req.body;
  const r = await pool.query(
    `INSERT INTO qualitative
     (toddler_id, respondent_code, interview_date, interview_type, sentiment, theme_codes, food_taboo,
      decision_maker, breastfeed_knowledge, stunting_knowledge, posyandu_freq, health_barriers,
      community_practices, cultural_beliefs, water_src_qual, toilet_usage, mpasi_practice, verbatim_notes, created_by)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19) RETURNING *`,
    [d.toddler_id || null, d.respondent_code, d.interview_date, d.interview_type, d.sentiment, d.theme_codes,
     d.food_taboo, d.decision_maker, !!d.breastfeed_knowledge, d.stunting_knowledge, d.posyandu_freq,
     d.health_barriers, d.community_practices, d.cultural_beliefs, d.water_src_qual, d.toilet_usage,
     d.mpasi_practice, d.verbatim_notes, req.userId]
  );
  res.json(ok(r.rows[0]));
});

// ───────────────────────────────────────────────
// USERS (admin)
// ───────────────────────────────────────────────
app.get('/api/users', authMiddleware, async (req, res) => {
  const r = await pool.query('SELECT * FROM users ORDER BY id ASC');
  res.json(ok(r.rows.map(stripPwd)));
});

app.post('/api/users', authMiddleware, async (req, res) => {
  const d = req.body;
  const exists = await pool.query('SELECT id FROM users WHERE nik=$1', [d.nik]);
  if (exists.rows.length) return res.json(fail('NIK/username sudah digunakan'));
  const hash = await bcrypt.hash(d.password, 10);
  const r = await pool.query(
    'INSERT INTO users (nik,password,name,role,puskesmas,zone,active) VALUES ($1,$2,$3,$4,$5,$6,1) RETURNING *',
    [d.nik, hash, d.name, d.role, d.puskesmas, d.zone]
  );
  res.json(ok(stripPwd(r.rows[0])));
});

app.put('/api/users/:id', authMiddleware, async (req, res) => {
  const d = req.body;
  const r = await pool.query(
    'UPDATE users SET name=$1, role=$2, puskesmas=$3, zone=$4, active=$5 WHERE id=$6 RETURNING *',
    [d.name, d.role, d.puskesmas, d.zone, d.active ? 1 : 0, req.params.id]
  );
  if (!r.rows[0]) return res.json(fail('Pengguna tidak ditemukan'));
  res.json(ok(stripPwd(r.rows[0])));
});

// ───────────────────────────────────────────────
// EXPORT
// ───────────────────────────────────────────────
app.get('/api/export', authMiddleware, async (req, res) => {
  const users = (await pool.query('SELECT * FROM users')).rows.map(stripPwd);
  const toddlers = (await pool.query('SELECT * FROM toddlers')).rows;
  const measurements = (await pool.query('SELECT * FROM measurements')).rows;
  const qualitative = (await pool.query('SELECT * FROM qualitative')).rows;
  res.json(ok({ users, toddlers, measurements, qualitative, exported_at: new Date().toISOString() }));
});

// ───────────────────────────────────────────────
// PING + static frontend
// ───────────────────────────────────────────────
app.get('/api/ping', (req, res) => res.json(ok({ mode: 'server', time: new Date().toISOString() })));

app.use(express.static(path.join(__dirname, 'public')));
app.use((req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

pool.connect()
  .then(() => seed())
  .then(() => {
    app.listen(PORT, () => console.log('StuntingPred server listening on port ' + PORT));
  })
  .catch(err => {
    console.error('Gagal konek database:', err.message);
    process.exit(1);
  });
