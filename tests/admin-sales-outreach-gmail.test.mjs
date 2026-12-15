import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { mimePart } from './helpers/outreach-mail.mjs';
import {
  disconnectGmail, finishGmailOAuth, gmailConfiguration, readGmailThread, sendGmail, startGmailOAuth
} from '../functions/api/_sales_outreach_gmail.js';

const SEND = 'https://www.googleapis.com/auth/gmail.send';
const READ = 'https://www.googleapis.com/auth/gmail.readonly';
const CALLBACK = 'https://megaspot.kr/api/admin/sales-crm/outreach/oauth/callback';
const accountEmail = 'team@example.test';

function setup(t) {
  const raw = new DatabaseSync(':memory:');
  t.after(() => raw.close());
  raw.exec(readFileSync(new URL('../migrations/20261212_sales_outreach.sql', import.meta.url), 'utf8'));
  const env = {
    SALES_OUTREACH_GMAIL_CLIENT_ID: 'fake-client.apps.googleusercontent.com',
    SALES_OUTREACH_GMAIL_CLIENT_SECRET: 'local-test-secret',
    SALES_OUTREACH_TOKEN_KEY: Buffer.alloc(32, 11).toString('base64url'),
    DB: {
      prepare(sql) {
        const statement = raw.prepare(sql);
        return { bind: (...args) => ({ first: async () => statement.get(...args), run: async () => statement.run(...args) }) };
      }
    }
  };
  const state = { scopes: `openid email ${SEND}`, email: accountEmail, requests: [], sendResult: 'ok', thread: [] };
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    // Cloudflare Workers accepts only 'follow' or 'manual' and throws for 'error'.
    if (init?.redirect !== undefined && !['follow', 'manual'].includes(init.redirect)) {
      throw new TypeError(`Invalid redirect value, must be one of "follow" or "manual" ("${init.redirect}")`);
    }
    state.requests.push({ url, init });
    if (url === 'https://oauth2.googleapis.com/token') {
      const params = init.body;
      if (params.get('grant_type') === 'authorization_code') {
        const challenge = Buffer.from(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(params.get('code_verifier')))).toString('base64url');
        assert.equal(challenge, state.challenge);
        assert.equal(params.get('redirect_uri'), CALLBACK);
      } else {
        assert.equal(params.get('grant_type'), 'refresh_token');
        assert.equal(params.get('refresh_token'), 'only-stored-in-ciphertext');
      }
      if (state.oauthError) return Response.json({ error: state.oauthError, error_description: 'private provider details' }, { status: 400 });
      return Response.json({ access_token: 'test-access-token', refresh_token: state.noRefresh ? undefined : 'only-stored-in-ciphertext', scope: state.scopes });
    }
    if (url === 'https://openidconnect.googleapis.com/v1/userinfo') {
      await state.beforeIdentity?.();
      return Response.json({ email: state.email, email_verified: true });
    }
    if (url === 'https://gmail.googleapis.com/gmail/v1/users/me/messages/send') {
      assert.equal(init.method, 'POST');
      assert.equal(init.headers.authorization, 'Bearer test-access-token');
      state.mime = Buffer.from(JSON.parse(init.body).raw, 'base64url').toString('utf8');
      if (state.sendResult === 'unavailable') throw new Error('provider network dropped');
      if (state.sendResult === 'rejected') return new Response('sensitive mock details', { status: 400 });
      if (state.sendResult === 'rate') return new Response('{}', { status: 429, headers: { 'retry-after': '120' } });
      if (state.sendResult === 'quota') return Response.json({ error: { code: 403, errors: [{ reason: 'dailyLimitExceeded' }] } }, { status: 403 });
      if (state.sendResult === 'unauthorized') return new Response('{}', { status: 401 });
      if (state.sendResult === 'server') return new Response('{}', { status: 503 });
      return Response.json({ id: 'test-message', threadId: 'test-thread' });
    }
    if (url === 'https://gmail.googleapis.com/gmail/v1/users/me/threads/test-thread?format=full') {
      return Response.json({ id: 'test-thread', messages: state.thread });
    }
    assert.fail(`Unexpected test URL: ${url}`);
  });
  return { env, raw, state };
}

async function begin({ env, state }, mode = 'send', accountId) {
  const start = await startGmailOAuth({ env, mode, accountId });
  const authorize = new URL(start.authorizeUrl);
  state.challenge = authorize.searchParams.get('code_challenge');
  const url = new URL(CALLBACK);
  url.searchParams.set('state', authorize.searchParams.get('state'));
  url.searchParams.set('code', 'mock-authorize-code');
  return { authorize, url, cookie: start.browserCookie.split(';')[0], setCookie: start.browserCookie };
}

function finish({ env }, flow, cookie = flow.cookie) {
  return finishGmailOAuth({ env, url: flow.url, request: new Request(flow.url, { headers: { cookie } }) });
}

function account({ raw }) {
  return raw.prepare('SELECT * FROM sales_outreach_accounts').get();
}

test('Gmail OAuth binds a short-lived browser proof and consumes state once', async t => {
  const f = setup(t);
  assert.deepEqual(gmailConfiguration({}), { configured: false, redirectUri: CALLBACK });
  assert.equal(gmailConfiguration(f.env).configured, true);
  assert.equal(gmailConfiguration({ ...f.env, SALES_OUTREACH_ORIGIN: 'http://example.test' }).configured, false);
  const flow = await begin(f);
  assert.equal(flow.authorize.origin, 'https://accounts.google.com');
  assert.equal(flow.authorize.searchParams.get('redirect_uri'), CALLBACK);
  assert.equal(flow.authorize.searchParams.get('code_challenge_method'), 'S256');
  assert.equal(flow.authorize.searchParams.get('scope'), `openid email ${SEND}`);
  assert.equal(flow.authorize.searchParams.has('include_granted_scopes'), false);
  assert.match(flow.setCookie, /HttpOnly; Secure; SameSite=Lax$/);
  assert.match((await finish(f, flow, 'ms_sales_gmail_oauth=' + 'A'.repeat(43))).headers.get('location'), /salesGmail=error/);
  assert.equal(f.state.requests.length, 0);
  f.state.scopes += ` ${READ}`;
  const success = await finish(f, flow);
  assert.equal(success.status, 303);
  assert.equal(success.headers.get('location'), 'https://megaspot.kr/admin/?salesGmail=connected#sales-crm');
  assert.match(success.headers.get('set-cookie'), /Max-Age=0/);
  assert.equal(account(f).email, accountEmail);
  assert.equal(account(f).status, 'connected');
  assert.equal(account(f).scopes, SEND);
  assert.match(account(f).refresh_cipher, /^v1\./);
  assert.doesNotMatch(account(f).refresh_cipher, /only-stored-in-ciphertext/);
  assert.equal(f.raw.prepare('SELECT COUNT(*) AS count FROM sales_outreach_oauth_states').get().count, 0);
  assert.match((await finish(f, flow)).headers.get('location'), /salesGmail=error/);
  assert.equal(f.state.requests.length, 2);
});

test('Gmail OAuth reports bounded failure reasons without publishing Google details', async t => {
  const f = setup(t);
  const outcome = async flow => new URL((await finish(f, flow)).headers.get('location')).searchParams.get('salesGmail');
  const denied = await begin(f);
  denied.url.searchParams.delete('code');
  denied.url.searchParams.set('error', 'access_denied');
  denied.url.searchParams.set('error_description', 'private provider details');
  assert.equal(await outcome(denied), 'error_declined');
  assert.equal(f.state.requests.length, 0);
  f.state.oauthError = 'invalid_client';
  assert.equal(await outcome(await begin(f)), 'error_configuration');
  f.state.oauthError = '';
  f.state.scopes = 'openid email';
  assert.equal(await outcome(await begin(f)), 'error_scope');
  f.state.scopes += ` ${SEND}`;
  f.state.noRefresh = true;
  assert.equal(await outcome(await begin(f)), 'error_refresh');
  assert.equal(account(f), undefined);
});

test('read authorization is incremental, upgrades the same verified account, and only decodes tracked plain text', async t => {
  const f = setup(t);
  await finish(f, await begin(f));
  const previous = account(f);
  await assert.rejects(readGmailThread(f.env, previous, 'test-thread'), { code: 'GMAIL_SCOPE_REQUIRED' });
  f.state.scopes += ` ${READ}`;
  f.state.email = 'another@example.test';
  const mismatch = await begin(f, 'read', previous.id);
  assert.equal(mismatch.authorize.searchParams.get('login_hint'), accountEmail);
  assert.equal(mismatch.authorize.searchParams.get('scope'), `openid email ${SEND} ${READ}`);
  assert.equal(mismatch.authorize.searchParams.get('include_granted_scopes'), 'true');
  assert.match((await finish(f, mismatch)).headers.get('location'), /salesGmail=error/);
  assert.deepEqual(account(f), previous);

  f.state.email = accountEmail;
  assert.match((await finish(f, await begin(f, 'read', previous.id))).headers.get('location'), /salesGmail=connected/);
  assert.equal(account(f).id, previous.id);
  const header = (name, value) => ({ name, value });
  f.state.thread = [{ id: 'msg-reply', threadId: 'test-thread', internalDate: '1786540800000', labelIds: ['INBOX'],
    payload: {
      mimeType: 'multipart/mixed',
      headers: [header('From', '담당자 <contact@example.test>'), header('Subject', '회신'), header('Message-ID', '<reply@example.test>'),
        header('In-Reply-To', '<sent@megaspot.kr>'), header('References', '<sent@megaspot.kr>'), header('Auto-Submitted', 'no')],
      parts: [{ mimeType: 'text/plain', filename: 'attachment.txt', body: { data: Buffer.from('미리보기에서 제외').toString('base64url') } },
        { mimeType: 'multipart/alternative', parts: [{ mimeType: 'text/html', body: { data: Buffer.from('<b>무시할 HTML</b>').toString('base64url') } },
          { mimeType: 'text/plain', body: { data: Buffer.from('안녕하세요, 공간 문의드립니다.').toString('base64url') } }] }]
    }
  }, { id: 'unrelated', threadId: 'other-thread' }];
  const replies = await readGmailThread(f.env, account(f), 'test-thread');
  assert.equal(replies.length, 1);
  assert.equal(replies[0].from, 'contact@example.test');
  assert.equal(replies[0].body, '안녕하세요, 공간 문의드립니다.');
  assert.equal(replies[0].inReplyTo, '<sent@megaspot.kr>');
  assert.equal(replies[0].rfcMessageId, '<reply@example.test>');
  assert.deepEqual(replies[0].labels, ['INBOX']);
});

test('an in-flight Google reconnect cannot overwrite a later disconnect', async t => {
  const f = setup(t);
  await finish(f, await begin(f));
  const { id } = account(f);
  const pending = await begin(f, 'send', id);
  f.state.beforeIdentity = () => disconnectGmail(f.env, id);
  assert.match((await finish(f, pending)).headers.get('location'), /salesGmail=error/);
  assert.equal(account(f).status, 'disconnected');
  assert.equal(account(f).refresh_cipher, '');
  f.state.beforeIdentity = null;
  assert.match((await finish(f, await begin(f, 'send', id))).headers.get('location'), /salesGmail=connected/);
  assert.equal(account(f).id, id);
  assert.equal(account(f).status, 'connected');
});

test('sending rejects injected headers, preserves UTF-8, and marks an ambiguous network failure', async t => {
  const f = setup(t);
  await finish(f, await begin(f));
  const saved = account(f);
  const draft = { recipient: accountEmail, subject: '대관 안내', body: '안녕하세요.\n메가스팟입니다.', rfcMessageId: '<outreach.123@megaspot.kr>' };
  await assert.rejects(sendGmail(f.env, saved, { ...draft, recipient: 'someone@example.test\r\nBcc: spoof@example.test' }), {
    code: 'GMAIL_MESSAGE_INVALID', definite: true
  });
  assert.equal(f.state.requests.length, 2);
  await assert.rejects(sendGmail(f.env, saved, { ...draft, beforeDispatch: async () => {
    assert.equal(f.state.requests.at(-1).init.body.get('grant_type'), 'refresh_token');
    return false;
  } }), { code: 'GMAIL_DISPATCH_BLOCKED', definite: true });
  assert.equal(f.state.requests.length, 3);
  assert.deepEqual(await sendGmail(f.env, saved, draft), { id: 'test-message', threadId: 'test-thread' });
  // The default display name "메가스팟 건대", RFC 2047 encoded.
  assert.match(f.state.mime, /From: =\?UTF-8\?B\?66mU6rCA7Iqk7YyfIOqxtOuMgA==\?= <team@example\.test>\r\nTo: <team@example\.test>/);
  assert.doesNotMatch(f.state.mime, /List-Unsubscribe/);
  assert.match(f.state.mime, /Message-ID: <outreach\.123@megaspot\.kr>/);
  const [headerBlock] = f.state.mime.split('\r\n\r\n');
  const subject = headerBlock.match(/Subject: =\?UTF-8\?B\?([A-Za-z0-9+/=]+)\?=/)?.[1];
  assert.equal(Buffer.from(subject, 'base64').toString('utf8'), draft.subject);
  assert.equal(mimePart(f.state.mime), draft.body.replace('\n', '\r\n'));
  f.state.sendResult = 'unavailable';
  await assert.rejects(sendGmail(f.env, saved, draft), { code: 'GMAIL_SEND_UNCERTAIN', definite: false });
  f.state.sendResult = 'rejected';
  await assert.rejects(sendGmail(f.env, saved, draft), { code: 'GMAIL_SEND_REJECTED', definite: true, retry: false });
  // Limits and authorization are refused before anything is sent: the mail may wait and go later.
  f.state.sendResult = 'rate';
  await assert.rejects(sendGmail(f.env, saved, draft), { code: 'GMAIL_RATE_LIMITED', definite: false, retry: true, backoffMs: 120e3 });
  f.state.sendResult = 'quota';
  await assert.rejects(sendGmail(f.env, saved, draft), { code: 'GMAIL_DAILY_LIMIT', definite: false, retry: true, backoffMs: 'day' });
  f.state.sendResult = 'unauthorized';
  await assert.rejects(sendGmail(f.env, saved, draft), { code: 'GMAIL_SEND_UNAUTHORIZED', definite: false, retry: true, reauthorize: true });
  // A server error may or may not have sent it: the result stays unknown and the account pauses.
  f.state.sendResult = 'server';
  await assert.rejects(sendGmail(f.env, saved, draft), { code: 'GMAIL_SERVER_ERROR', definite: false, retry: false, backoffMs: 600e3 });
  await disconnectGmail(f.env, saved.id);
  assert.equal(account(f).refresh_cipher, '');
  const requestsBeforeDisconnect = f.state.requests.length;
  await assert.rejects(sendGmail(f.env, saved, draft), { code: 'GMAIL_ACCOUNT_DISCONNECTED', definite: false, retry: true, reauthorize: true });
  assert.equal(f.state.requests.length, requestsBeforeDisconnect);
});
