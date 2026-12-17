const request = require('supertest');
const { app, isValidEmail } = require('../src/app');

describe('user-service', () => {
  test('GET /health returns UP', async () => {
    const res = await request(app).get('/health');
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('UP');
  });

  test('GET /api/users returns list', async () => {
    const res = await request(app).get('/api/users');
    expect(res.status).toBe(200);
    expect(Array.isArray(res.body)).toBe(true);
    expect(res.body.length).toBeGreaterThan(0);
  });

  test('GET /api/users/:id returns a user', async () => {
    const res = await request(app).get('/api/users/1');
    expect(res.status).toBe(200);
    expect(res.body.id).toBe(1);
  });

  test('GET /api/users/:id returns 404 for unknown id', async () => {
    const res = await request(app).get('/api/users/999');
    expect(res.status).toBe(404);
  });

  test('POST /api/users creates a user', async () => {
    const res = await request(app).post('/api/users').send({ name: 'Le Van C', email: 'c@example.com' });
    expect(res.status).toBe(201);
    expect(res.body.name).toBe('Le Van C');
  });

  test('POST /api/users rejects invalid payload', async () => {
    const res = await request(app).post('/api/users').send({ name: 'X', email: 'not-an-email' });
    expect(res.status).toBe(400);
  });

  test('DELETE /api/users/:id deletes then 404', async () => {
    expect((await request(app).delete('/api/users/2')).status).toBe(204);
    expect((await request(app).delete('/api/users/2')).status).toBe(404);
  });

  test('isValidEmail', () => {
    expect(isValidEmail('a@b.co')).toBe(true);
    expect(isValidEmail('abc')).toBe(false);
    expect(isValidEmail(undefined)).toBe(false);
  });
});
