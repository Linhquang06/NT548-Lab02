const express = require('express');

const app = express();
app.use(express.json());
app.disable('x-powered-by');

// Kho dữ liệu in-memory (đủ cho mục đích demo)
let users = [
  { id: 1, name: 'Nguyen Van A', email: 'a@example.com' },
  { id: 2, name: 'Tran Thi B', email: 'b@example.com' },
];
let nextId = 3;

// Kiểm tra email đơn giản, không dùng regex backtracking (tránh ReDoS)
const isValidEmail = (email) => {
  if (typeof email !== 'string' || email.length > 254 || /\s/.test(email)) return false;
  const at = email.indexOf('@');
  if (at < 1 || at !== email.lastIndexOf('@')) return false;
  const domain = email.slice(at + 1);
  const dot = domain.lastIndexOf('.');
  return dot > 0 && dot < domain.length - 1;
};

app.get('/health', (req, res) => {
  res.json({ status: 'UP', service: 'user-service', version: process.env.APP_VERSION || 'dev' });
});

app.get('/api/users', (req, res) => {
  res.json(users);
});

app.get('/api/users/:id', (req, res) => {
  const user = users.find((u) => u.id === Number(req.params.id));
  if (!user) return res.status(404).json({ error: 'User not found' });
  return res.json(user);
});

app.post('/api/users', (req, res) => {
  const { name, email } = req.body || {};
  if (!name || !isValidEmail(email)) {
    return res.status(400).json({ error: 'name and a valid email are required' });
  }
  const user = { id: nextId++, name, email };
  users.push(user);
  return res.status(201).json(user);
});

app.delete('/api/users/:id', (req, res) => {
  const before = users.length;
  users = users.filter((u) => u.id !== Number(req.params.id));
  if (users.length === before) return res.status(404).json({ error: 'User not found' });
  return res.status(204).send();
});

module.exports = { app, isValidEmail };
