const crypto = require('crypto');
const { verifyPassword, hashPassword, now } = require('./db');
const { sanitizeUser } = require('./utils');

const SESSION_HOURS = Number(process.env.SIAC_SESSION_HOURS || 8);
const ROLE_LEVEL = { employee: 1, manager: 2, admin: 3 };

function tokenHash(token) {
  return crypto.createHash('sha256').update(token).digest('hex');
}

function createSession(db, user) {
  const token = crypto.randomBytes(32).toString('hex');
  const expiresAt = new Date(Date.now() + SESSION_HOURS * 60 * 60 * 1000).toISOString();
  const data = db.read();
  data.sessions = (data.sessions || []).filter(s => new Date(s.expiresAt).getTime() > Date.now());
  data.sessions.push({ tokenHash: tokenHash(token), userId: user.id, createdAt: now(), expiresAt });
  db.write(data);
  db.audit(user.id, 'auth.login', 'user', user.id, 'Sessão criada.');
  return { token, expiresAt, user: sanitizeUser(user) };
}

function getToken(req) {
  const header = req.headers.authorization || '';
  if (header.startsWith('Bearer ')) return header.slice(7);
  return header;
}

function currentUser(db, req) {
  const token = getToken(req);
  if (!token) return null;
  const data = db.read();
  const hash = tokenHash(token);
  const session = (data.sessions || []).find(s => s.tokenHash === hash);
  if (!session || new Date(session.expiresAt).getTime() <= Date.now()) return null;
  const user = data.users.find(u => u.id === session.userId && u.status === 'active');
  return user || null;
}

function canAccess(role, requiredRole) {
  return (ROLE_LEVEL[role] || 0) >= (ROLE_LEVEL[requiredRole] || 0);
}

function requireRole(db, req, role) {
  const user = currentUser(db, req);
  if (!user) return null;
  return canAccess(user.role, role) ? user : null;
}

function login(db, usernameOrEmail, password) {
  const data = db.read();
  const credential = String(usernameOrEmail || '').toLowerCase();
  const user = data.users.find(u => [u.username, u.email].map(v => String(v || '').toLowerCase()).includes(credential));
  if (!user || user.status !== 'active') return null;
  if (!verifyPassword(password, user.salt, user.passwordHash)) return null;
  return createSession(db, user);
}

function logout(db, req) {
  const token = getToken(req);
  if (!token) return false;
  const hash = tokenHash(token);
  const data = db.read();
  const before = (data.sessions || []).length;
  data.sessions = (data.sessions || []).filter(s => s.tokenHash !== hash);
  db.write(data);
  return before !== data.sessions.length;
}

function createPasswordRecord(password) {
  return hashPassword(password);
}

module.exports = { login, logout, currentUser, requireRole, canAccess, createPasswordRecord };
