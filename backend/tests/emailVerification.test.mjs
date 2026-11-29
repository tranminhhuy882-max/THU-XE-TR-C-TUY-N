import test, { before, beforeEach, after, mock } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import mongoose from 'mongoose';
import nodemailer from 'nodemailer';
import app from '../app.js';
import User from '../models/User.js';
import PendingRegistration from '../models/PendingRegistration.js';
import { hashPassword, verifyPassword, hashToken } from '../services/password.js';

const database = `recars_test_email_${randomUUID().replaceAll('-', '')}`;
const smtp = {
  SMTP_HOST: 'smtp.test.invalid', SMTP_USER: 'test', SMTP_PASSWORD: 'test',
  MAIL_FROM: 'ReCars <test@example.com>',
};
const form = { name: 'Khách kiểm thử', email: 'verify@example.com', phone: '0901234567', password: 'Test-password-2026', confirm: 'Test-password-2026' };
let server, origin, mailFailure = false;
let outbox = [];

function assertTestDatabase() {
  assert.equal(mongoose.connection.name, database);
  assert.match(database, /^recars_test_email_[a-f0-9]{32}$/);
}

before(async () => {
  Object.assign(process.env, smtp);
  mock.method(nodemailer, 'createTransport', () => ({
    sendMail: async (message) => {
      if (mailFailure) throw new Error('Simulated SMTP failure');
      outbox.push(message);
      return { accepted: [message.to] };
    },
  }));
  await mongoose.connect(process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017', {
    dbName: database, serverSelectionTimeoutMS: 5000,
  });
  assertTestDatabase();
  await Promise.all([User.init(), PendingRegistration.init()]);
  server = await new Promise((resolve) => {
    const instance = app.listen(0, '127.0.0.1', () => resolve(instance));
  });
  origin = `http://127.0.0.1:${server.address().port}/api`;
});

beforeEach(async () => {
  assertTestDatabase();
  await Promise.all([User.deleteMany({}), PendingRegistration.deleteMany({})]);
  Object.assign(process.env, smtp);
  outbox = []; mailFailure = false;
});

after(async () => {
  mock.restoreAll();
  if (server) {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  }
  if (mongoose.connection.readyState === 1) {
    assertTestDatabase();
    await mongoose.connection.dropDatabase();
  }
  await mongoose.disconnect();
});

async function request(path, body, method = 'POST', cookie) {
  const response = await fetch(origin + path, {
    method,
    headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(cookie ? { Cookie: cookie } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: response.status, cookie: response.headers.get('set-cookie'), result: await response.json() };
}

async function register(extra = {}) {
  const response = await request('/auth/register', { ...form, ...extra });
  assert.equal(response.status, 202, JSON.stringify(response.result));
  return { ...response.result.data, code: outbox.at(-1).text.match(/\b\d{6}\b/)[0] };
}

const verify = (pending, code = pending.code) => request('/auth/verify-email', { verificationId: pending.verificationId, code });
const resend = (pending) => request('/auth/resend-verification', { verificationId: pending.verificationId });
const allowResend = () => PendingRegistration.updateMany({}, { nextSendAt: new Date(Date.now() - 1000) });

test('Đăng ký chưa cấp cookie/User; mã chỉ nằm trong email, dữ liệu nhạy cảm không trả JSON', async () => {
  const pending = await register({ role: 'admin', emailVerified: true });
  assert.equal(await User.countDocuments(), 0);
  const stored = await PendingRegistration.findOne().select('+codeHash +passwordHash');
  assert.notEqual(stored.codeHash, pending.code);
  assert.equal(await verifyPassword(`email:${pending.verificationId}:${pending.code}`, stored.codeHash), true);
  assert.equal(await verifyPassword(form.password, stored.passwordHash), true);
  const json = stored.toJSON();
  for (const key of ['codeHash', 'passwordHash', 'verificationId']) assert.equal(json[key], undefined);
  assert.equal(pending.passwordHash, undefined);
  assert.equal(pending.codeHash, undefined);
  assert.equal(outbox[0].to, form.email);
  assert.match(outbox[0].subject, /ReCars/);
  const login = await request('/auth/login', { email: form.email, password: form.password });
  assert.equal(login.status, 403);
  assert.equal(login.cookie, null);
});

test('Mã đúng tạo Customer đã xác minh; dùng lại mã bị từ chối; đăng nhập được', async () => {
  const pending = await register({ role: 'admin' });
  const confirmed = await verify(pending);
  assert.equal(confirmed.status, 200);
  assert.equal(confirmed.cookie, null);
  const user = await User.findOne();
  assert.equal(user.role, 'customer');
  assert.equal(user.emailVerified, true);
  assert.equal(await PendingRegistration.countDocuments(), 0);
  assert.equal((await verify(pending)).status, 400);
  const login = await request('/auth/login', { email: form.email, password: form.password });
  assert.equal(login.status, 200);
  assert.match(login.cookie, /recars_session=/);
});

test('Nhập sai tối đa 5 lần; mã đúng sau đó cũng bị khóa cho đến khi gửi lại', async () => {
  const pending = await register();
  const wrong = pending.code === '000000' ? '111111' : '000000';
  for (let i = 0; i < 5; i++) assert.equal((await verify(pending, wrong)).status, 400);
  assert.equal((await verify(pending)).status, 400);
  assert.equal(await User.countDocuments(), 0);
});

test('Mã hết hạn không tạo User, kể cả document chưa bị TTL dọn', async () => {
  const pending = await register();
  await PendingRegistration.updateMany({}, { codeExpiresAt: new Date(Date.now() - 1000) });
  assert.equal((await verify(pending)).status, 400);
  assert.equal(await User.countDocuments(), 0);
});

test('Gửi lại chờ 60 giây; mã cũ mất hiệu lực, mã mới xác minh được', async () => {
  const pending = await register();
  assert.equal((await resend(pending)).status, 429);
  await allowResend();
  assert.equal((await resend(pending)).status, 200);
  let newCode = outbox.at(-1).text.match(/\b\d{6}\b/)[0];
  // Nếu ngẫu nhiên sinh trùng mã cũ, không kết luận mã cũ chắc chắn khác.
  if (newCode !== pending.code) assert.equal((await verify(pending)).status, 400);
  assert.equal((await verify(pending, newCode)).status, 200);
});

test('Hai request gửi lại đồng thời chỉ gửi một email mới', async () => {
  const pending = await register();
  await allowResend();
  const results = await Promise.all([resend(pending), resend(pending)]);
  assert.deepEqual(results.map((r) => r.status).sort(), [200, 429]);
  assert.equal(outbox.length, 2);
});

test('Xác minh đồng thời chỉ tạo một tài khoản', async () => {
  const pending = await register();
  const results = await Promise.all([verify(pending), verify(pending)]);
  assert.ok(results.some((r) => r.status === 200));
  assert.equal(await User.countDocuments(), 1);
});

test('Đăng ký lại không thể né thời gian chờ; yêu cầu mới vô hiệu hóa yêu cầu cũ', async () => {
  const original = await register();
  assert.equal((await request('/auth/register', form)).status, 429);
  await allowResend();
  const latest = await register({ password: 'Another-password-2026', confirm: 'Another-password-2026' });
  assert.notEqual(latest.verificationId, original.verificationId);
  assert.equal((await verify(original)).status, 400);
  assert.equal((await verify(latest)).status, 200);
  const stored = await User.findOne().select('+passwordHash');
  assert.equal(await verifyPassword('Another-password-2026', stored.passwordHash), true);
});

test('SMTP lỗi không tạo User hoặc mã có thể dùng; người dùng thử lại được sau thời gian chờ', async () => {
  mailFailure = true;
  const response = await request('/auth/register', form);
  assert.equal(response.status, 503);
  assert.equal(response.cookie, null);
  assert.equal(await User.countDocuments(), 0);
  assert.equal((await PendingRegistration.findOne()).deliveryState, 'failed');
  mailFailure = false;
  await allowResend();
  assert.equal((await verify(await register())).status, 200);
});

test('Thiếu cấu hình SMTP báo 503, không lưu đăng ký hoặc cấp cookie', async () => {
  delete process.env.SMTP_HOST;
  const response = await request('/auth/register', form);
  assert.equal(response.status, 503);
  assert.equal(response.cookie, null);
  assert.equal(await PendingRegistration.countDocuments(), 0);
});

test('Email/điện thoại/mật khẩu xác nhận không hợp lệ không gửi thư', async () => {
  for (const extra of [{ email: 'not-an-email' }, { phone: '123' }, { confirm: 'different' }]) {
    assert.equal((await request('/auth/register', { ...form, ...extra })).status, 400);
  }
  assert.equal(outbox.length, 0);
});

test('Tài khoản cũ không bị khóa; emailVerified=false không được đăng nhập hoặc dùng phiên', async () => {
  const token = 'a'.repeat(64);
  const user = await User.create({
    name: form.name, email: form.email, phone: form.phone, role: 'admin',
    passwordHash: await hashPassword(form.password),
  });
  assert.equal((await request('/auth/login', { email: form.email, password: form.password })).status, 200);
  await User.updateOne({ _id: user.id }, { emailVerified: false, sessionHash: hashToken(token), sessionExpires: new Date(Date.now() + 60000) });
  assert.equal((await request('/auth/login', { email: form.email, password: form.password })).status, 403);
  const me = await request('/auth/me', undefined, 'GET', `recars_session=${token}`);
  assert.equal(me.result.data, null);
});
