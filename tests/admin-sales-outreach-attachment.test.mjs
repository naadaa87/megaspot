import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';
import test from 'node:test';
import { fixture } from './helpers/admin-fixture.mjs';
import { assets, mimePart, SEND_URL, UPLOAD_URL, sentMail } from './helpers/outreach-mail.mjs';
import { runSalesOutreach } from '../functions/api/_sales_outreach.js';
import { buildMime, htmlBody } from '../functions/api/_sales_outreach_gmail.js';
import { PROPOSAL } from '../functions/api/_sales_outreach_proposal.js';

const root = 'sales-crm/outreach';
const from = 'sender@example.test';
const target = 'team@example.test';
const scopes = 'openid email https://www.googleapis.com/auth/gmail.send https://www.googleapis.com/auth/gmail.readonly';
const updatedAt = '2026-12-12T00:00:00.000Z';
const summaryFile = new URL('../proposal/megaspot-space-proposal-summary.pdf', import.meta.url);

// Splits a multipart/mixed message into its parts, checking the boundary lines on the way.
function parts(mime) {
  const boundary = mime.match(/^Content-Type: multipart\/mixed; boundary="([^"]+)"\r$/m)?.[1];
  assert.ok(boundary, 'multipart/mixed with a quoted boundary');
  const [, ...rest] = mime.split(`\r\n--${boundary}\r\n`);
  const last = rest.pop().split(`\r\n--${boundary}--\r\n`);
  assert.equal(last.length, 2, 'closing boundary is present');
  assert.equal(last[1], '');
  return [...rest, last[0]].map(part => {
    const [head, ...body] = part.split('\r\n\r\n');
    return { head, body: body.join('\r\n\r\n') };
  });
}

function base64Body(text) {
  const lines = text.split('\r\n');
  assert.ok(lines.every(line => line.length <= 76 && /^[A-Za-z0-9+/=]*$/.test(line)), 'base64 lines of at most 76 characters');
  assert.ok(lines.slice(0, -1).every(line => line.length === 76));
  return Buffer.from(lines.join(''), 'base64');
}

test('the proposal files are committed, unchanged and within the Pages file limit', () => {
  for (const file of [PROPOSAL.summary, PROPOSAL.detail]) {
    const size = statSync(new URL(`..${file.path}`, import.meta.url)).size;
    assert.equal(size, file.bytes);
    assert.ok(size < 25 * 1024 * 1024);
  }
  assert.equal(readFileSync(summaryFile).subarray(0, 5).toString(), '%PDF-');
});

test('an attachment is encoded as a multipart/mixed message with a base64 PDF part', () => {
  const pdf = new Uint8Array(readFileSync(summaryFile));
  const mime = buildMime(from, { to: target, subjectText: '(광고) 제안', messageBody: '본문\r\n링크', id: 'outreach-1@megaspot.kr',
    inReplyTo: '', references: [], attachment: { filename: PROPOSAL.summary.filename, contentType: 'application/pdf', bytes: pdf } });
  assert.ok(!/(?<!\r)\n/.test(mime), 'every line ends with CRLF');
  assert.match(mime, /^MIME-Version: 1\.0\r$/m);
  const [text, file] = parts(mime);
  assert.match(text.head, /^Content-Type: multipart\/alternative; boundary="[^"]+"$/);
  assert.equal(mimePart(mime), '본문\r\n링크');
  assert.match(mimePart(mime, 'text/html'), /본문<br>\r\n링크/);
  assert.match(file.head, /^Content-Type: application\/pdf; name="=\?UTF-8\?B\?[A-Za-z0-9+/=]+\?="/);
  assert.match(file.head, /\r\nContent-Disposition: attachment; filename="=\?UTF-8\?B\?[A-Za-z0-9+/=]+\?=";\r\n filename\*=UTF-8''%EB%A9%94%EA%B0%80%EC%8A%A4%ED%8C%9F_/);
  assert.match(file.head, /Content-Transfer-Encoding: base64$/);
  const encodedName = file.head.match(/filename="=\?UTF-8\?B\?([^?]+)\?="/)[1];
  assert.equal(Buffer.from(encodedName, 'base64').toString('utf8'), '메가스팟_공간제안서_요약본.pdf');
  assert.deepEqual(base64Body(file.body), Buffer.from(pdf));
});

function setup(t) {
  const f = fixture();
  t.after(() => f.db.close());
  Object.assign(f.env, {
    SALES_OUTREACH_GMAIL_CLIENT_ID: 'mock-client.apps.googleusercontent.com',
    SALES_OUTREACH_GMAIL_CLIENT_SECRET: 'mock-secret',
    SALES_OUTREACH_TOKEN_KEY: Buffer.alloc(32, 48).toString('base64url'),
    SALES_OUTREACH_RUNNER_SECRET: 'mock-runner-secret-with-sufficient-length',
    SALES_OUTREACH_SENDER_NAME: '공간 영업팀',
    SALES_OUTREACH_SENDER_EMAIL: from,
    SALES_OUTREACH_SENDER_PHONE: '02-1234-5678',
    SALES_OUTREACH_SENDER_ADDRESS: '서울 테스트 주소',
    ASSETS: assets,
  });
  f.db.prepare(`INSERT INTO sales_customers(id,type,name,email,created_at,updated_at)
    VALUES ('customer','direct','테스트 고객',?,?,?)`).run(target, updatedAt, updatedAt);
  const addDraft = f.db.prepare(`INSERT INTO sales_opportunities(id,customer_id,title,subject,body,created_at,updated_at)
    VALUES (?,'customer',?,'공간 제안','첫 메일 본문',?,?)`);
  addDraft.run('first', '워크숍', updatedAt, updatedAt);
  addDraft.run('second', '송년회', updatedAt, updatedAt);
  const sent = [];
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    if (url === 'https://oauth2.googleapis.com/token') return Response.json({ access_token: 'access', refresh_token: 'refresh', scope: scopes });
    if (url === 'https://openidconnect.googleapis.com/v1/userinfo') return Response.json({ email: from, email_verified: true });
    if (url === SEND_URL || url === UPLOAD_URL) {
      sent.push(sentMail(url, init));
      return Response.json({ id: `message-${sent.length}`, threadId: `thread-${sent.length}` });
    }
    assert.fail(`Unexpected request ${url}`);
  });
  const post = (path, data, status) => f.api(`${root}/${path}`, 'POST', data, status);
  async function connect() {
    const response = await f.handle(new Request(`https://local.test/api/admin/${root}/connect`, {
      method: 'POST', headers: { 'x-admin-key': f.env.ADMIN_KEY, origin: 'https://local.test', 'content-type': 'application/json' },
      body: JSON.stringify({ mode: 'send' }),
    }));
    const { authorizeUrl } = await response.json();
    const state = new URL(authorizeUrl).searchParams.get('state');
    await f.handle(new Request(`https://local.test/api/admin/${root}/oauth/callback?code=mock&state=${state}`,
      { headers: { cookie: response.headers.get('set-cookie').split(';')[0] } }));
    await post('permission', { customerId: 'customer', email: target, status: 'allowed', reason: '공개 업무 이메일', proof: 'https://example.test' });
    return (await f.api(root)).accounts[0].id;
  }
  const approve = async (accountId, opportunityId, status = 201) => {
    const draft = (await f.api(root)).drafts.find(item => item.opportunityId === opportunityId);
    return post('approve', { batchId: crypto.randomUUID(), accountId, scheduledAt: new Date().toISOString(),
      items: [{ opportunityId, email: target, expectedUpdatedAt: draft.updatedAt }] }, status);
  };
  return { ...f, sent, post, connect, approve };
}

test('the first mail links the summary and the detailed proposal and attaches no file', async t => {
  const f = setup(t);
  const accountId = await f.connect();
  const overview = await f.api(root);
  assert.deepEqual(overview.configuration.proposal, {
    summaryUrl: 'https://megaspot.kr/proposal/megaspot-space-proposal-summary.pdf', summarySize: '3.2MB',
    detailUrl: 'https://megaspot.kr/proposal/megaspot-space-proposal-detail.pdf', detailSize: '13.7MB',
  });
  assert.equal(overview.drafts[0].attachProposal, true, 'the proposal links are on by default');
  await f.approve(accountId, 'first');
  const job = f.db.prepare('SELECT * FROM sales_outreach_jobs').get();
  assert.equal(job.attachment, '', 'the summary is linked, not attached');
  assert.equal((await runSalesOutreach(f.env)).sent, 1);
  const [mail] = f.sent;
  assert.equal(mail.upload, false);
  assert.doesNotMatch(mail.mime, /multipart\/mixed|Content-Disposition/);
  const body = mimePart(mail.mime);
  const html = mimePart(mail.mime, 'text/html');
  for (const url of ['https://megaspot.kr/proposal/megaspot-space-proposal-summary.pdf', 'https://megaspot.kr/proposal/megaspot-space-proposal-detail.pdf']) {
    assert.ok(html.includes(`<a href="${url}" target="_blank">${url}</a>`), `the HTML part links ${url}`);
  }
  assert.match(html, /<a href="https:\/\/megaspot\.kr\/(?:u\/|api\/sales-outreach-unsubscribe\?t=)[^"]+" target="_blank">/);
  assert.match(body, /^첫 메일 본문\r\n\r\n공간 소개 자료\r\n요약본 \(PDF 3\.2MB\): https:\/\/megaspot\.kr\/proposal\/megaspot-space-proposal-summary\.pdf\r\n상세본 \(PDF 13\.7MB\): https:\/\/megaspot\.kr\/proposal\/megaspot-space-proposal-detail\.pdf\r\n\r\n\r\n공간 영업팀\r\n이메일 sender@example\.test/);
  assert.match(body, /\r\n\r\n무료 수신거부 및 수신동의 철회\r\nhttps:\/\/megaspot\.kr\/(?:u\/[A-Za-z0-9_-]{44}|api\/sales-outreach-unsubscribe\?t=\S+)$/);
  assert.match(mail.mime, /^Subject: =\?UTF-8\?B\?/m);
  assert.equal(f.db.prepare('SELECT status FROM sales_outreach_jobs').get().status, 'sent');
});

test('turning the proposal off sends a plain text mail with the unsubscribe link and no proposal', async t => {
  const f = setup(t);
  const accountId = await f.connect();
  const draft = (await f.api(root)).drafts.find(item => item.opportunityId === 'second');
  assert.equal((await f.post('attachment', { opportunityId: 'second', attach: false, expectedUpdatedAt: 'stale' }, 409)).code, 'OUTREACH_DRAFT_CHANGED');
  const toggled = await f.post('attachment', { opportunityId: 'second', attach: false, expectedUpdatedAt: draft.updatedAt });
  assert.equal(toggled.attachProposal, false);
  await f.approve(accountId, 'second');
  assert.equal(f.db.prepare('SELECT attachment FROM sales_outreach_jobs').get().attachment, '');
  await runSalesOutreach(f.env);
  const [mail] = f.sent;
  assert.equal(mail.upload, false);
  assert.doesNotMatch(mail.mime, /multipart\/mixed|Content-Disposition/);
  assert.match(mail.mime, /^Content-Type: text\/plain; charset=UTF-8\r$/m);
  const body = mimePart(mail.mime);
  assert.doesNotMatch(body, /상세 제안서/);
  assert.match(body, /수신거부 및 수신동의 철회\r\nhttps:\/\/megaspot\.kr\/(?:u\/|api\/sales-outreach-unsubscribe\?t=)/);
  assert.equal((await f.post('attachment', { opportunityId: 'second', attach: true, expectedUpdatedAt: toggled.updatedAt }, 409)).code,
    'OUTREACH_DRAFT_CHANGED', 'an approved draft keeps the reviewed attachment setting');
});

test('a job approved with the old summary attachment fails if the file is missing or changed', async t => {
  const f = setup(t);
  const accountId = await f.connect();
  await f.approve(accountId, 'first');
  f.db.prepare("UPDATE sales_outreach_jobs SET attachment='proposal-summary'").run();
  f.env.ASSETS = { fetch: async () => new Response(new Uint8Array([37, 80, 68, 70, 45]), { status: 200 }) };
  assert.equal((await runSalesOutreach(f.env)).sent, 0);
  assert.deepEqual({ ...f.db.prepare('SELECT status,error_code FROM sales_outreach_jobs').get() }, { status: 'failed', error_code: 'ATTACHMENT_UNAVAILABLE' });
  assert.equal(f.sent.length, 0);
});

test('templates carry the proposal setting to the drafts they are applied to', async t => {
  const f = setup(t);
  const created = await f.post('templates/save', { name: '첨부 없음', subject: '{업체명} 제안', body: '{행사명} 안내', attachProposal: false }, 201);
  assert.equal((await f.api(root)).templates[0].attachProposal, false);
  const preview = await f.post('drafts/preview', { mode: 'template', templateId: created.id, opportunityIds: ['first'] });
  assert.equal(preview.items[0].after.attachProposal, false);
  await f.post('drafts/apply', { mode: 'template', templateId: created.id, opportunityIds: ['first'],
    items: [{ opportunityId: 'first', hash: preview.items[0].hash }] });
  assert.equal(f.db.prepare("SELECT attach_proposal FROM sales_opportunities WHERE id='first'").get().attach_proposal, 0);
});

test('the HTML part keeps the text line for line, escapes it and links only the address', () => {
  const html = htmlBody('<b>안내</b> & 자료\n요약본: https://megaspot.kr/proposal/a.pdf?x=1&y=2.\n(https://megaspot.kr/visit/)');
  assert.match(html, /&lt;b&gt;안내&lt;\/b&gt; &amp; 자료<br>\r\n/);
  assert.match(html, /<a href="https:\/\/megaspot\.kr\/proposal\/a\.pdf\?x=1&amp;y=2" target="_blank">https:\/\/megaspot\.kr\/proposal\/a\.pdf\?x=1&amp;y=2<\/a>\.<br>/);
  assert.match(html, /\(<a href="https:\/\/megaspot\.kr\/visit\/" target="_blank">https:\/\/megaspot\.kr\/visit\/<\/a>\)/);
  assert.doesNotMatch(html, /<b>/);
});
