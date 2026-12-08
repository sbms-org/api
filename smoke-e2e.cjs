/* Temporary end-to-end smoke test for SBMS revision 2. Not committed. */
require('dotenv').config();
const fs = require('fs');
const mysql = require('mysql2/promise');
const bcrypt = require('bcrypt');
const { v4: uuidv4 } = require('uuid');

const BASE = 'http://127.0.0.1:4242/api/v1';
const stamp = Date.now().toString(36);
const results = [];
let db;

function log(step, ok, detail) {
  results.push({ step, ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${step}${detail ? '  — ' + detail : ''}`);
}

async function api(path, { method = 'GET', body, token, headers = {} } = {}) {
  const res = await fetch(BASE + path, {
    method,
    headers: {
      'Content-Type': 'application/json',
      'X-Client-Platform': 'api',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...headers,
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  let json;
  try { json = text ? JSON.parse(text) : null; } catch { json = { raw: text }; }
  return { status: res.status, json };
}

async function register(accountType, name, email, extra = {}) {
  const r = await api('/auth/register', {
    method: 'POST',
    headers: { 'X-Device-ID': `dev-${email}` },
    body: {
      account_type: accountType,
      full_name: name,
      email,
      password: 'SmokeTestPass123!',
      terms_accepted: true,
      locale: 'en',
      ...extra,
    },
  });
  if (![200, 201].includes(r.status) && r.json?.error?.code !== 'OTP_DELIVERY_FAILED') {
    throw new Error(`register ${email} failed: ${r.status} ${JSON.stringify(r.json)}`);
  }
  return r;
}

async function activate(email) {
  const [rows] = await db.query(
    "SELECT id FROM otp_codes WHERE destination = ? AND purpose = 'register' ORDER BY created_at DESC LIMIT 1",
    [email],
  );
  if (!rows.length) throw new Error(`no OTP challenge for ${email}`);
  const hash = await bcrypt.hash('123456', 10);
  await db.query(
    'UPDATE otp_codes SET code_hash = ?, consumed_at = NULL, attempts = 0, expires_at = DATE_ADD(NOW(3), INTERVAL 10 MINUTE) WHERE id = ?',
    [hash, rows[0].id],
  );
  const r = await api('/auth/otp/verify', {
    method: 'POST',
    headers: { 'X-Device-ID': `dev-${email}` },
    body: { challenge_id: rows[0].id, code: '123456' },
  });
  if (r.status !== 200) throw new Error(`verify ${email} failed: ${r.status} ${JSON.stringify(r.json)}`);
  return r.json.data;
}

async function login(email) {
  const r = await api('/auth/login', {
    method: 'POST',
    headers: { 'X-Device-ID': `dev-${email}`, 'X-Client-Platform': 'admin' },
    body: { identifier: email, password: 'SmokeTestPass123!', device_id: `dev-${email}` },
  });
  if (r.status !== 200) throw new Error(`login ${email} failed: ${r.status} ${JSON.stringify(r.json)}`);
  return r.json.data;
}

async function grantRole(userId, roleCode) {
  const [role] = await db.query('SELECT id FROM roles WHERE code = ?', [roleCode]);
  if (!role.length) throw new Error(`role ${roleCode} not found`);
  await db.query(
    `INSERT INTO user_roles (id, user_id, role_id, scope_key, granted_at, is_active)
     VALUES (?, ?, ?, '', NOW(3), 1)
     ON DUPLICATE KEY UPDATE is_active = 1`,
    [uuidv4(), userId, role[0].id],
  );
}

(async () => {
  db = await mysql.createConnection({
    host: process.env.DB_HOST,
    port: Number(process.env.DB_PORT),
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME,
    ssl: { ca: fs.readFileSync(process.env.DB_CA_PATH, 'utf8'), rejectUnauthorized: true },
  });

  const clientEmail = `smoke.client.${stamp}@example.com`;
  const providerEmail = `smoke.provider.${stamp}@example.com`;
  const adminEmail = `smoke.admin.${stamp}@example.com`;
  const supportEmail = `smoke.support.${stamp}@example.com`;

  // 1. Client registration and OTP
  await register('client', 'Smoke Client', clientEmail);
  const client = await activate(clientEmail);
  log('client register + OTP verify', !!client.access_token, client.user.roles.join(','));

  // 2. Provider registration and OTP
  await register('provider', 'Smoke Provider', providerEmail, { date_of_birth: '1990-01-01' });
  const provider = await activate(providerEmail);
  log('provider register + OTP verify', !!provider.access_token, provider.user.roles.join(','));

  // 3. Provider profile
  const profile = await api('/me/provider-profile', {
    method: 'PUT', token: provider.access_token,
    body: {
      display_name: 'Smoke Provider',
      bio: 'End-to-end smoke provider',
      service_radius_m: 10000,
      home_lat: 9.03,
      home_lng: 38.74,
      is_available: true,
      accepting_bookings: true,
      is_public: true,
    },
  });
  log('provider profile upsert', [200, 201].includes(profile.status), `status ${profile.status}`);

  // 4. Category + service
  const cats = await api('/categories');
  const categoryId = cats.json?.data?.[0]?.id;
  if (!categoryId) throw new Error('no category available');
  const service = await api('/services', {
    method: 'POST', token: provider.access_token,
    body: {
      category_id: categoryId,
      title: `Smoke Service ${stamp}`,
      description: 'Smoke test service',
      base_price_minor: 150000,
      duration_min: 60,
      pricing_model: 'fixed',
    },
  });
  const serviceId = service.json?.data?.id;
  log('service create', service.status === 201 && !!serviceId, `status ${service.status}`);

  // 5. Discovery
  const providers = await api('/providers?limit=10', { token: client.access_token });
  log('provider discovery', providers.status === 200 && (providers.json?.data?.length ?? 0) >= 1,
    `status ${providers.status}, count ${providers.json?.data?.length ?? 0}`);

  // 6. Booking
  const startsAt = new Date(Date.now() + 3 * 24 * 3600 * 1000);
  const booking = await api('/bookings', {
    method: 'POST', token: client.access_token,
    headers: { 'Idempotency-Key': uuidv4() },
    body: {
      service_id: serviceId,
      starts_at: startsAt.toISOString(),
      mode: 'provider_comes',
      note: 'Smoke booking',
    },
  });
  const bookingId = booking.json?.data?.id;
  log('booking create', booking.status === 201 && !!bookingId, `status ${booking.status}, ${booking.json?.error?.code ?? ''}`);

  // 7. Provider confirms
  const confirm = await api(`/bookings/${bookingId}/confirm`, {
    method: 'POST', token: provider.access_token, body: {},
  });
  log('provider confirm', confirm.status === 200, `status ${confirm.status}, ${confirm.json?.data?.status ?? confirm.json?.error?.code ?? ''}`);

  // 8. Arrival check-in code + client check-in
  const arriveCode = await api(`/bookings/${bookingId}/check-in-codes`, {
    method: 'POST', token: provider.access_token, body: { type: 'arrive' },
  });
  const arrive = arriveCode.json?.data?.code;
  const arriveCheck = await api(`/bookings/${bookingId}/check-ins`, {
    method: 'POST', token: client.access_token,
    body: { type: 'arrive', code: arrive },
  });
  log('arrival check-in', arriveCode.status === 201 && [200, 201].includes(arriveCheck.status),
    `code ${arrive ? 'issued' : 'missing'}, check ${arriveCheck.status}`);

  // 9. Finish check-in code + client check-in
  const finishCode = await api(`/bookings/${bookingId}/check-in-codes`, {
    method: 'POST', token: provider.access_token, body: { type: 'finish' },
  });
  const finishCheck = await api(`/bookings/${bookingId}/check-ins`, {
    method: 'POST', token: client.access_token,
    body: { type: 'finish', code: finishCode.json?.data?.code },
  });
  const after = await api(`/bookings/${bookingId}`, { token: client.access_token });
  log('completion check-in', [200, 201].includes(finishCheck.status) && after.json?.data?.status === 'completed',
    `check ${finishCheck.status}, booking ${after.json?.data?.status}`);

  // 10. Review
  const review = await api(`/bookings/${bookingId}/reviews`, {
    method: 'POST', token: client.access_token, body: { rating: 5, comment: 'Smoke review' },
  });
  log('review create', review.status === 201, `status ${review.status}, ${review.json?.error?.code ?? ''}`);

  // 11. Issue
  const issue = await api('/issues', {
    method: 'POST', token: client.access_token,
    body: {
      booking_id: bookingId,
      title: `Smoke issue ${stamp}`,
      description: 'Something went wrong during the smoke test.',
      priority: 'normal',
    },
  });
  const issueId = issue.json?.data?.id;
  log('issue create', issue.status === 201 && !!issueId, `status ${issue.status}`);

  // 12. Provider verification submission
  const verification = await api('/verifications', {
    method: 'POST', token: provider.access_token,
    body: { type: 'identity', level_requested: 1, document_url: 'https://example.com/smoke-doc.pdf' },
  });
  const verificationId = verification.json?.data?.id;
  log('verification submit', verification.status === 201 && !!verificationId, `status ${verification.status}`);

  // 13. Administrator account
  await register('client', 'Smoke Admin', adminEmail);
  const adminBase = await activate(adminEmail);
  await grantRole(adminBase.user.id, 'administrator');
  const admin = await login(adminEmail);
  log('administrator role + login', admin.user.roles.includes('administrator'), admin.user.roles.join(','));

  // 14. Admin verification decision
  const approve = await api(`/admin/verifications/${verificationId}/approve`, {
    method: 'POST', token: admin.access_token, body: { level_granted: 1 },
  });
  log('admin verification approve', approve.status === 200, `status ${approve.status}, ${approve.json?.error?.code ?? ''}`);

  // 15. Admin issue decision
  const resolve = await api(`/issues/${issueId}/resolve`, {
    method: 'POST', token: admin.access_token, body: { outcome: 'resolved' },
  });
  log('admin issue resolve', resolve.status === 200, `status ${resolve.status}, ${resolve.json?.error?.code ?? ''}`);

  // 16. Support account + limited scope
  await register('client', 'Smoke Support', supportEmail);
  const supportBase = await activate(supportEmail);
  await grantRole(supportBase.user.id, 'support_agent');
  const support = await login(supportEmail);

  const supportQueue = await api('/admin/verifications', { token: support.access_token });
  log('support reads verification queue', supportQueue.status === 200, `status ${supportQueue.status}`);

  const supportApprove = await api(`/admin/verifications/${verificationId}/approve`, {
    method: 'POST', token: support.access_token, body: { level_granted: 1 },
  });
  log('support cannot approve verification', supportApprove.status === 403, `status ${supportApprove.status}`);

  const supportExport = await api('/reports/insights/export', {
    method: 'POST', token: support.access_token,
    headers: { 'Idempotency-Key': uuidv4() }, body: { format: 'csv' },
  });
  log('support cannot export reports', supportExport.status === 403, `status ${supportExport.status}`);

  const events = await api('/admin/activity-events?limit=100', { token: support.access_token });
  const allowed = new Set(['issue', 'report', 'moderation']);
  const types = [...new Set((events.json?.data ?? []).map((e) => e.entity_type).filter(Boolean))];
  const outOfScope = types.filter((t) => !allowed.has(t));
  log('support activity log scoped', events.status === 200 && outOfScope.length === 0,
    `status ${events.status}, types ${types.join(',') || 'none'}`);

  // 17. Admin sees full activity
  const adminEvents = await api('/admin/activity-events?limit=100', { token: admin.access_token });
  log('admin activity log full', adminEvents.status === 200, `status ${adminEvents.status}, count ${adminEvents.json?.data?.length ?? 0}`);

  await db.end();
  const failed = results.filter((r) => !r.ok);
  console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
  if (failed.length) {
    console.log('FAILED: ' + failed.map((f) => f.step).join(' | '));
    process.exit(1);
  }
})().catch(async (err) => {
  console.error('SMOKE ABORTED:', err.message);
  if (db) await db.end().catch(() => {});
  process.exit(1);
});
