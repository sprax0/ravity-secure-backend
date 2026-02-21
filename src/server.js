import bcrypt from 'bcryptjs';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import dotenv from 'dotenv';
import { pool } from './db.js';
import { createToken, requireAuth, requireSpecialRole, optionalAuth, hasSpecialAccess } from './auth.js';
import { calculateBeltTotal, calculateMaterialOnly, parsePositiveNumber } from './calc.js';

dotenv.config();

const app = express();
const port = Number(process.env.PORT || 8080);
const corsOrigin = process.env.CORS_ORIGIN || '*';

if (!process.env.JWT_SECRET) {
  throw new Error('JWT_SECRET is required');
}

app.use(helmet());
app.use(cors({ origin: corsOrigin }));
app.use(express.json({ limit: '200kb' }));

function sanitizeInput(body) {
  return {
    produttore: String(body.produttore || '').trim(),
    materiale: String(body.materiale || '').trim(),
    grana: String(body.grana || '').trim(),
    altezza: parsePositiveNumber(body.altezza),
    lunghezza: parsePositiveNumber(body.lunghezza)
  };
}

function sanitizeFlapwheelInput(body) {
  return {
    materiale: String(body.materiale || '').trim(),
    diametro: String(body.diametro || '').trim(),
    altezza: String(body.altezza || '').trim(),
    grana: String(body.grana || '').trim()
  };
}

function sanitizeSpiralbandInput(body) {
  return {
    materiale: String(body.materiale || '').trim(),
    grana: String(body.grana || '').trim(),
    misura: String(body.misura || '').trim()
  };
}

async function getStandardPrice(produttore, materiale, grana) {
  const q = `SELECT prezzo_mq FROM prices WHERE produttore=$1 AND materiale=$2 AND grana=$3 LIMIT 1`;
  const { rows } = await pool.query(q, [produttore, materiale, grana]);
  return rows[0] ? Number(rows[0].prezzo_mq) : null;
}

async function getSpecialPrice(produttore, materiale, grana) {
  const q = `SELECT prezzo_mq FROM special_prices WHERE produttore=$1 AND materiale=$2 AND grana=$3 LIMIT 1`;
  const { rows } = await pool.query(q, [produttore, materiale, grana]);
  return rows[0] ? Number(rows[0].prezzo_mq) : null;
}

app.get('/health', (_req, res) => {
  res.json({ ok: true, service: 'gravity-secure-mvp' });
});

app.post('/auth/login', async (req, res) => {
  const username = String(req.body?.username || '').trim();
  const password = String(req.body?.password || '');
  if (!username || !password) {
    return res.status(400).json({ error: 'Missing credentials' });
  }

  const q = `SELECT id, username, password_hash, role FROM users WHERE username=$1 LIMIT 1`;
  const { rows } = await pool.query(q, [username]);
  const user = rows[0];
  if (!user) return res.status(401).json({ error: 'Invalid credentials' });

  const ok = await bcrypt.compare(password, user.password_hash);
  if (!ok) return res.status(401).json({ error: 'Invalid credentials' });

  const token = createToken(user);
  return res.json({ token, role: user.role });
});

app.get('/meta/nastri', async (_req, res) => {
  const q = `
    SELECT p.produttore, p.materiale, p.grana,
           EXISTS(
             SELECT 1 FROM special_prices s
             WHERE s.produttore = p.produttore
               AND s.materiale = p.materiale
               AND s.grana = p.grana
           ) AS has_special
    FROM prices p
    ORDER BY p.produttore, p.materiale, p.grana;
  `;

  const { rows } = await pool.query(q);
  const meta = {};
  for (const r of rows) {
    const prod = r.produttore;
    const mat = r.materiale;
    const gr = String(r.grana);
    if (!meta[prod]) meta[prod] = {};
    if (!meta[prod][mat]) meta[prod][mat] = { grits: [], specialGrits: [] };
    meta[prod][mat].grits.push(gr);
    if (r.has_special) meta[prod][mat].specialGrits.push(gr);
  }
  res.json({ meta });
});

app.get('/meta/ruote', async (_req, res) => {
  const q = `SELECT materiale, diametro, altezza, grana FROM flapwheel_prices ORDER BY materiale, diametro, altezza, grana`;
  const { rows } = await pool.query(q);
  res.json({ rows });
});

app.get('/meta/spiralband', async (_req, res) => {
  const q = `SELECT materiale, grana, misura FROM spiralband_prices ORDER BY materiale, grana, misura`;
  const { rows } = await pool.query(q);
  res.json({ rows });
});

app.post('/calc-normal', optionalAuth, async (req, res) => {
  const data = sanitizeInput(req.body || {});
  if (!data.produttore || !data.materiale || !data.grana || !data.altezza || !data.lunghezza) {
    return res.status(400).json({ error: 'Invalid input' });
  }

  const prezzoMq = await getStandardPrice(data.produttore, data.materiale, data.grana);
  if (prezzoMq === null) return res.status(404).json({ error: 'Price not found' });

  const total = calculateBeltTotal(data.altezza, data.lunghezza, prezzoMq);
  const response = { ok: true, type: 'nastri', listino: 'standard', totalPrice: Number(total.toFixed(2)) };

  if (hasSpecialAccess(req.user)) {
    const materialCost = calculateMaterialOnly(data.altezza, data.lunghezza, prezzoMq, 3.3);
    response.materialCost = Number(materialCost.toFixed(2));
  }

  return res.json(response);
});

app.post('/calc-special', requireAuth, requireSpecialRole, async (req, res) => {
  const data = sanitizeInput(req.body || {});
  if (!data.produttore || !data.materiale || !data.grana || !data.altezza || !data.lunghezza) {
    return res.status(400).json({ error: 'Invalid input' });
  }

  const prezzoMq = await getSpecialPrice(data.produttore, data.materiale, data.grana);
  if (prezzoMq === null) {
    return res.status(404).json({ error: 'Special price not found for selected grit' });
  }

  const total = calculateBeltTotal(data.altezza, data.lunghezza, prezzoMq);
  const materialCost = calculateMaterialOnly(data.altezza, data.lunghezza, prezzoMq, 3.3);
  return res.json({
    ok: true,
    type: 'nastri',
    listino: 'speciale',
    totalPrice: Number(total.toFixed(2)),
    materialCost: Number(materialCost.toFixed(2))
  });
});

app.post('/calc-ruote', async (req, res) => {
  const data = sanitizeFlapwheelInput(req.body || {});
  if (!data.materiale || !data.diametro || !data.altezza || !data.grana) {
    return res.status(400).json({ error: 'Invalid input' });
  }
  const q = `
    SELECT prezzo_unit
    FROM flapwheel_prices
    WHERE materiale=$1 AND diametro=$2 AND altezza=$3 AND grana=$4
    LIMIT 1
  `;
  const { rows } = await pool.query(q, [data.materiale, data.diametro, data.altezza, data.grana]);
  if (!rows[0]) return res.status(404).json({ error: 'Price not found' });
  return res.json({ ok: true, type: 'ruote', totalPrice: Number(rows[0].prezzo_unit).toFixed(2) });
});

app.post('/calc-spiralband', async (req, res) => {
  const data = sanitizeSpiralbandInput(req.body || {});
  if (!data.materiale || !data.grana || !data.misura) {
    return res.status(400).json({ error: 'Invalid input' });
  }
  const q = `
    SELECT prezzo_unit
    FROM spiralband_prices
    WHERE materiale=$1 AND grana=$2 AND misura=$3
    LIMIT 1
  `;
  const { rows } = await pool.query(q, [data.materiale, data.grana, data.misura]);
  if (!rows[0]) return res.status(404).json({ error: 'Price not found' });
  return res.json({ ok: true, type: 'spiralband', totalPrice: Number(rows[0].prezzo_unit).toFixed(2) });
});

app.use((_req, res) => {
  res.status(404).json({ error: 'Not found' });
});

app.use((_err, _req, res, _next) => {
  res.status(500).json({ error: 'Internal error' });
});

app.listen(port, () => {
  process.stdout.write(`API running on :${port}\n`);
});
