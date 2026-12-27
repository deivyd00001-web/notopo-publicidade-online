// No Topo da Publicidade — plataforma de anúncios (versão standalone p/ Render)
const express = require('express');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { DatabaseSync } = require('node:sqlite');

const PORT = process.env.PORT || 3000;
const OWNER_EMAIL = (process.env.OWNER_EMAIL || '').trim().toLowerCase();
const DATA_DIR = process.env.DATA_DIR || __dirname;
fs.mkdirSync(DATA_DIR, { recursive: true });
const db = new DatabaseSync(path.join(DATA_DIR, 'dados.db'));

db.exec(`
CREATE TABLE IF NOT EXISTS users(
  id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL,
  email TEXT UNIQUE NOT NULL, phone TEXT UNIQUE NOT NULL, city TEXT NOT NULL,
  pass_hash TEXT NOT NULL, is_owner INTEGER DEFAULT 0, created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS sessions(
  token TEXT PRIMARY KEY, user_id INTEGER NOT NULL, expires_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS listings(
  id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL,
  title TEXT NOT NULL, description TEXT DEFAULT '', category TEXT NOT NULL,
  condition TEXT NOT NULL, price REAL NOT NULL, city TEXT NOT NULL,
  photo TEXT DEFAULT '', sponsored_until INTEGER DEFAULT 0, plan TEXT DEFAULT '',
  created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS favorites(
  user_id INTEGER NOT NULL, listing_id INTEGER NOT NULL, PRIMARY KEY(user_id, listing_id));
CREATE TABLE IF NOT EXISTS boost_orders(
  id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, listing_id INTEGER NOT NULL,
  plan TEXT NOT NULL, days INTEGER NOT NULL, price REAL NOT NULL,
  status TEXT DEFAULT 'aguardando_pagamento', created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS settings(key TEXT PRIMARY KEY, value TEXT);
`);

const DEFAULT_SETTINGS = {
  payment_link: '', pix_key: '',
  price_basico: '4.90', price_prata: '9.90', price_ouro: '19.90', price_diamante: '29.90',
};
for (const [k, v] of Object.entries(DEFAULT_SETTINGS))
  db.prepare('INSERT OR IGNORE INTO settings(key,value) VALUES(?,?)').run(k, v);

const PLANS = [
  { id: 'basico', name: 'Básico', days: 1, key: 'price_basico', desc: 'Volta ao topo no momento da contratação.' },
  { id: 'prata', name: 'Prata', days: 7, key: 'price_prata', desc: 'Selo Patrocinado por 7 dias no topo.' },
  { id: 'ouro', name: 'Ouro', days: 15, key: 'price_ouro', desc: 'Selo Patrocinado por 15 dias no topo.' },
  { id: 'diamante', name: 'Diamante', days: 30, key: 'price_diamante', desc: 'Selo Patrocinado por 30 dias, destaque máximo.' },
];
const CATEGORIES = ['Carros','Motos','Eletrodomésticos','Roupas','Sapatos','Casas','Apartamentos','Celulares','Móveis','Outros'];

const app = express();
app.use(express.json({ limit: '3mb' }));
app.use(express.static(path.join(__dirname, 'public')));

const getSetting = k => (db.prepare('SELECT value FROM settings WHERE key=?').get(k) || {}).value || '';
const plansWithPrices = () => PLANS.map(p => ({ ...p, price: parseFloat(getSetting(p.key)) || 0 }));
const hashPass = (pass, salt = crypto.randomBytes(16).toString('hex')) =>
  salt + ':' + crypto.scryptSync(pass, salt, 64).toString('hex');
const checkPass = (pass, stored) => {
  const [salt, hash] = stored.split(':');
  return crypto.timingSafeEqual(Buffer.from(hash, 'hex'), crypto.scryptSync(pass, salt, 64));
};
const publicUser = u => u && ({ id: u.id, name: u.name, email: u.email, phone: u.phone, city: u.city, is_owner: !!u.is_owner });

function auth(req, res, next) {
  const m = (req.headers.cookie || '').match(/session=([a-f0-9]+)/);
  req.user = null;
  if (m) {
    const s = db.prepare('SELECT * FROM sessions WHERE token=? AND expires_at>?').get(m[1], Date.now());
    if (s) req.user = db.prepare('SELECT * FROM users WHERE id=?').get(s.user_id);
  }
  next();
}
app.use(auth);
const requireLogin = (req, res, next) => req.user ? next() : res.status(401).json({ error: 'Entre na sua conta para continuar.' });
const requireOwner = (req, res, next) => (req.user && req.user.is_owner) ? next() : res.status(403).json({ error: 'Área só do dono da plataforma.' });

function startSession(res, userId) {
  const token = crypto.randomBytes(32).toString('hex');
  db.prepare('INSERT INTO sessions(token,user_id,expires_at) VALUES(?,?,?)')
    .run(token, userId, Date.now() + 30 * 24 * 3600 * 1000);
  res.setHeader('Set-Cookie', `session=${token}; HttpOnly; Path=/; Max-Age=${30 * 24 * 3600}; SameSite=Lax`);
}

// ---------- Conta ----------
app.post('/api/register', (req, res) => {
  const { name, email, phone, city, password } = req.body || {};
  if (!name || !email || !phone || !city || !password)
    return res.status(400).json({ error: 'Preencha nome, e-mail, telefone/WhatsApp, cidade e senha.' });
  if (password.length < 6) return res.status(400).json({ error: 'A senha precisa ter pelo menos 6 caracteres.' });
  const em = email.trim().toLowerCase(), ph = phone.replace(/\D/g, '');
  if (db.prepare('SELECT id FROM users WHERE email=? OR phone=?').get(em, ph))
    return res.status(409).json({ error: 'Já existe conta com esse e-mail ou telefone. Tente entrar.' });
  const isOwner = OWNER_EMAIL && em === OWNER_EMAIL ? 1 : 0;
  const r = db.prepare('INSERT INTO users(name,email,phone,city,pass_hash,is_owner) VALUES(?,?,?,?,?,?)')
    .run(name.trim(), em, ph, city.trim(), hashPass(password), isOwner);
  startSession(res, r.lastInsertRowid);
  res.json({ user: publicUser(db.prepare('SELECT * FROM users WHERE id=?').get(r.lastInsertRowid)) });
});

app.post('/api/login', (req, res) => {
  const { login, password } = req.body || {};
  if (!login || !password) return res.status(400).json({ error: 'Informe e-mail ou telefone e a senha.' });
  const u = db.prepare('SELECT * FROM users WHERE email=? OR phone=?')
    .get(login.trim().toLowerCase(), login.replace(/\D/g, ''));
  if (!u || !checkPass(password, u.pass_hash))
    return res.status(401).json({ error: 'E-mail/telefone ou senha incorretos.' });
  if (OWNER_EMAIL && u.email === OWNER_EMAIL && !u.is_owner) {
    db.prepare('UPDATE users SET is_owner=1 WHERE id=?').run(u.id); u.is_owner = 1;
  }
  startSession(res, u.id);
  res.json({ user: publicUser(u) });
});

app.post('/api/logout', (req, res) => {
  const m = (req.headers.cookie || '').match(/session=([a-f0-9]+)/);
  if (m) db.prepare('DELETE FROM sessions WHERE token=?').run(m[1]);
  res.setHeader('Set-Cookie', 'session=; HttpOnly; Path=/; Max-Age=0');
  res.json({ ok: true });
});
app.get('/api/me', (req, res) => res.json({ user: publicUser(req.user) }));

// ---------- Anúncios ----------
const listingRow = (l, userId) => ({
  ...l, sponsored: l.sponsored_until > Date.now(),
  favorite: userId ? !!db.prepare('SELECT 1 FROM favorites WHERE user_id=? AND listing_id=?').get(userId, l.id) : false,
});

app.get('/api/listings', (req, res) => {
  const { q = '', category = '', city = '', condition = '', min = '', max = '' } = req.query;
  let rows = db.prepare(`SELECT l.*, u.name AS seller_name, u.phone AS seller_phone
    FROM listings l JOIN users u ON u.id=l.user_id ORDER BY (l.sponsored_until>?) DESC, l.id DESC`)
    .all(Date.now());
  rows = rows.filter(l =>
    (!q || (l.title + ' ' + l.description).toLowerCase().includes(q.toLowerCase())) &&
    (!category || l.category === category) &&
    (!city || l.city.toLowerCase().includes(city.toLowerCase())) &&
    (!condition || l.condition === condition) &&
    (!min || l.price >= parseFloat(min)) && (!max || l.price <= parseFloat(max)));
  res.json({ listings: rows.map(l => listingRow(l, req.user && req.user.id)), categories: CATEGORIES });
});

app.post('/api/listings', requireLogin, (req, res) => {
  const { title, description, category, condition, price, city, photo } = req.body || {};
  if (!title || !category || !condition || !city)
    return res.status(400).json({ error: 'Preencha título, categoria, estado (novo/usado) e cidade.' });
  if (!CATEGORIES.includes(category)) return res.status(400).json({ error: 'Categoria inválida.' });
  if (!['Novo', 'Usado'].includes(condition)) return res.status(400).json({ error: 'Informe se é novo ou usado.' });
  const p = parseFloat(String(price).replace(',', '.'));
  if (!p || p <= 0) return res.status(400).json({ error: 'O preço do produto é obrigatório e precisa ser maior que zero.' });
  if (photo && photo.length > 2_000_000) return res.status(400).json({ error: 'Foto muito grande. Use uma foto menor.' });
  const r = db.prepare(`INSERT INTO listings(user_id,title,description,category,condition,price,city,photo)
    VALUES(?,?,?,?,?,?,?,?)`).run(req.user.id, title.trim(), (description || '').trim(), category, condition, p, city.trim(), photo || '');
  res.json({ id: r.lastInsertRowid });
});

app.get('/api/my-listings', requireLogin, (req, res) => {
  const rows = db.prepare('SELECT * FROM listings WHERE user_id=? ORDER BY id DESC').all(req.user.id);
  res.json({ listings: rows.map(l => listingRow(l, req.user.id)) });
});

app.delete('/api/listings/:id', requireLogin, (req, res) => {
  const l = db.prepare('SELECT * FROM listings WHERE id=?').get(req.params.id);
  if (!l || (l.user_id !== req.user.id && !req.user.is_owner))
    return res.status(404).json({ error: 'Anúncio não encontrado.' });
  db.prepare('DELETE FROM listings WHERE id=?').run(l.id);
  res.json({ ok: true });
});

app.post('/api/favorites/:id', requireLogin, (req, res) => {
  const id = Number(req.params.id);
  const has = db.prepare('SELECT 1 FROM favorites WHERE user_id=? AND listing_id=?').get(req.user.id, id);
  if (has) db.prepare('DELETE FROM favorites WHERE user_id=? AND listing_id=?').run(req.user.id, id);
  else db.prepare('INSERT OR IGNORE INTO favorites(user_id,listing_id) VALUES(?,?)').run(req.user.id, id);
  res.json({ favorite: !has });
});
app.get('/api/favorites', requireLogin, (req, res) => {
  const rows = db.prepare(`SELECT l.*, u.name AS seller_name, u.phone AS seller_phone FROM favorites f
    JOIN listings l ON l.id=f.listing_id JOIN users u ON u.id=l.user_id WHERE f.user_id=? ORDER BY l.id DESC`).all(req.user.id);
  res.json({ listings: rows.map(l => listingRow(l, req.user.id)) });
});

// ---------- Destaque / pagamento ----------
app.get('/api/plans', (req, res) => res.json({
  plans: plansWithPrices(),
  payment_link: getSetting('payment_link'), pix_key: getSetting('pix_key'),
}));

app.post('/api/boost', requireLogin, (req, res) => {
  const { listing_id, plan } = req.body || {};
  const l = db.prepare('SELECT * FROM listings WHERE id=? AND user_id=?').get(listing_id, req.user.id);
  if (!l) return res.status(404).json({ error: 'Anúncio não encontrado na sua conta.' });
  const p = plansWithPrices().find(x => x.id === plan);
  if (!p) return res.status(400).json({ error: 'Plano inválido.' });
  const r = db.prepare('INSERT INTO boost_orders(user_id,listing_id,plan,days,price) VALUES(?,?,?,?,?)')
    .run(req.user.id, l.id, p.name, p.days, p.price);
  res.json({ order_id: r.lastInsertRowid, plan: p, payment_link: getSetting('payment_link'), pix_key: getSetting('pix_key') });
});

app.post('/api/boost/:id/paid', requireLogin, (req, res) => {
  const o = db.prepare('SELECT * FROM boost_orders WHERE id=? AND user_id=?').get(req.params.id, req.user.id);
  if (!o) return res.status(404).json({ error: 'Pedido não encontrado.' });
  db.prepare("UPDATE boost_orders SET status='aguardando_conferencia' WHERE id=?").run(o.id);
  res.json({ ok: true, message: 'Recebido! Assim que o pagamento for conferido, seu anúncio entra no topo como Patrocinado.' });
});

// ---------- Painel do dono ----------
app.get('/api/owner', requireOwner, (req, res) => {
  const orders = db.prepare(`SELECT o.*, u.name AS user_name, l.title AS listing_title
    FROM boost_orders o JOIN users u ON u.id=o.user_id JOIN listings l ON l.id=o.listing_id
    ORDER BY o.id DESC LIMIT 100`).all();
  res.json({ orders, plans: plansWithPrices(), payment_link: getSetting('payment_link'), pix_key: getSetting('pix_key') });
});

app.post('/api/owner/settings', requireOwner, (req, res) => {
  const { payment_link, pix_key, prices } = req.body || {};
  const set = (k, v) => db.prepare('INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=?').run(k, v, v);
  if (payment_link !== undefined) set('payment_link', String(payment_link).trim());
  if (pix_key !== undefined) set('pix_key', String(pix_key).trim());
  if (prices) for (const p of PLANS)
    if (prices[p.id] !== undefined && parseFloat(prices[p.id]) > 0) set(p.key, String(parseFloat(prices[p.id])));
  res.json({ ok: true });
});

app.post('/api/owner/orders/:id/:action', requireOwner, (req, res) => {
  const o = db.prepare('SELECT * FROM boost_orders WHERE id=?').get(req.params.id);
  if (!o) return res.status(404).json({ error: 'Pedido não encontrado.' });
  if (req.params.action === 'approve') {
    const until = Date.now() + o.days * 24 * 3600 * 1000;
    db.prepare('UPDATE listings SET sponsored_until=?, plan=? WHERE id=?').run(until, o.plan, o.listing_id);
    db.prepare("UPDATE boost_orders SET status='ativo' WHERE id=?").run(o.id);
  } else if (req.params.action === 'reject') {
    db.prepare("UPDATE boost_orders SET status='recusado' WHERE id=?").run(o.id);
  } else return res.status(400).json({ error: 'Ação inválida.' });
  res.json({ ok: true });
});

app.get('/api/health', (req, res) => res.json({ ok: true }));
app.listen(PORT, () => console.log(`No Topo da Publicidade rodando na porta ${PORT}`));
