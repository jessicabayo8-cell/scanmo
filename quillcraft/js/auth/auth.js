const USERS_KEY = 'quillcraft_users_v1';
const SESSION_KEY = 'quillcraft_session_v1';
const RESET_KEY = 'quillcraft_reset_v1';

async function hashPassword(password, salt) {
  const text = `${salt}:${password}`;
  if (window.crypto && window.crypto.subtle) {
    const data = new TextEncoder().encode(text);
    const buf = await window.crypto.subtle.digest('SHA-256', data);
    return Array.from(new Uint8Array(buf))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  // Deterministic fallback if crypto.subtle is unavailable
  let hash = 2166136261;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(16);
}

function generateSalt() {
  if (window.crypto && window.crypto.getRandomValues) {
    const arr = new Uint8Array(12);
    window.crypto.getRandomValues(arr);
    return Array.from(arr, (b) => b.toString(16).padStart(2, '0')).join('');
  }
  return Math.random().toString(36).slice(2, 14);
}

function getUsers() {
  try {
    return JSON.parse(localStorage.getItem(USERS_KEY) || '[]');
  } catch {
    return [];
  }
}

function saveUsers(users) {
  localStorage.setItem(USERS_KEY, JSON.stringify(users));
}

export function getCurrentSession() {
  try {
    return JSON.parse(localStorage.getItem(SESSION_KEY) || 'null');
  } catch {
    return null;
  }
}

export function signOutUser() {
  localStorage.removeItem(SESSION_KEY);
}

export async function registerUser({ name, email, password }) {
  const cleanName = (name || '').trim();
  const cleanEmail = (email || '').trim().toLowerCase();

  if (!cleanName) throw new Error('Please enter your full name.');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    throw new Error('Please enter a valid email address.');
  }
  if (!password || password.length < 6) {
    throw new Error('Password must be at least 6 characters.');
  }

  const users = getUsers();
  if (users.some((u) => u.email === cleanEmail)) {
    throw new Error('An account with this email already exists. Please sign in.');
  }

  const salt = generateSalt();
  const passwordHash = await hashPassword(password, salt);

  users.push({
    id: `u_${Date.now()}`,
    name: cleanName,
    email: cleanEmail,
    salt,
    passwordHash,
    createdAt: new Date().toISOString()
  });
  saveUsers(users);

  // Intentionally do NOT auto-sign-in; user must sign in after signing up
  return { name: cleanName, email: cleanEmail };
}

export async function signInUser({ email, password }) {
  const cleanEmail = (email || '').trim().toLowerCase();
  if (!cleanEmail || !password) {
    throw new Error('Please enter both your email and password.');
  }

  const users = getUsers();
  const user = users.find((u) => u.email === cleanEmail);
  if (!user) {
    throw new Error('No account found with that email. Please sign up first.');
  }

  const attemptHash = await hashPassword(password, user.salt);
  if (attemptHash !== user.passwordHash) {
    throw new Error('Incorrect password. Please try again or use Forgot Password.');
  }

  const session = {
    id: user.id,
    name: user.name,
    email: user.email,
    signedInAt: new Date().toISOString()
  };
  localStorage.setItem(SESSION_KEY, JSON.stringify(session));
  return session;
}

export function requestPasswordReset(email) {
  const cleanEmail = (email || '').trim().toLowerCase();
  if (!cleanEmail) throw new Error('Please enter your registered email address.');

  const users = getUsers();
  const user = users.find((u) => u.email === cleanEmail);
  if (!user) {
    throw new Error('No account found for this email address.');
  }

  const code = String(Math.floor(100000 + Math.random() * 900000));
  const payload = {
    email: cleanEmail,
    code,
    expiresAt: Date.now() + 10 * 60 * 1000 // 10 minutes
  };
  localStorage.setItem(RESET_KEY, JSON.stringify(payload));
  return { email: cleanEmail, code };
}

export async function resetPassword({ email, code, newPassword }) {
  const cleanEmail = (email || '').trim().toLowerCase();
  const cleanCode = (code || '').trim();

  if (!newPassword || newPassword.length < 6) {
    throw new Error('New password must be at least 6 characters.');
  }

  let stored = null;
  try {
    stored = JSON.parse(localStorage.getItem(RESET_KEY) || 'null');
  } catch {
    stored = null;
  }

  if (!stored || stored.email !== cleanEmail || stored.code !== cleanCode) {
    throw new Error('Invalid verification code. Please check and try again.');
  }
  if (Date.now() > stored.expiresAt) {
    throw new Error('Reset code expired. Please request a new one.');
  }

  const users = getUsers();
  const idx = users.findIndex((u) => u.email === cleanEmail);
  if (idx === -1) throw new Error('Account no longer exists.');

  const salt = generateSalt();
  users[idx].salt = salt;
  users[idx].passwordHash = await hashPassword(newPassword, salt);
  saveUsers(users);
  localStorage.removeItem(RESET_KEY);

  return { email: cleanEmail };
}
