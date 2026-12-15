import { outreachClock, outreachPacing } from '../../functions/api/_sales_outreach.js';

// Campaign mail only goes out inside the send window (weekdays 09–18 KST). Tests that send run as if it
// were a Monday 17:55 KST, whatever the wall clock says: inside the window, where the paced daily limit is
// the full limit. The send-window and pacing tests set their own times.
outreachClock.now = () => Date.parse('2026-12-14T08:55:00Z');
// Older tests send several mails to example.test in a row; the same-domain gap is off unless a test turns it on.
outreachPacing.domainGapMs = 0;
import { readFileSync } from 'node:fs';

export const SEND_URL = 'https://gmail.googleapis.com/gmail/v1/users/me/messages/send';
export const UPLOAD_URL = 'https://gmail.googleapis.com/upload/gmail/v1/users/me/messages/send?uploadType=media';

// Serves the committed proposal PDFs the way Pages static assets would.
export const assets = {
  async fetch(request) {
    const path = new URL(request.url).pathname;
    if (!/^\/proposal\/[a-z-]+\.pdf$/.test(path)) return new Response('missing', { status: 404 });
    return new Response(readFileSync(new URL(`../..${path}`, import.meta.url)), { headers: { 'content-type': 'application/pdf' } });
  },
};

// The MIME text and request of a Gmail send call, from either the JSON or the media upload endpoint.
export function sentMail(url, init) {
  if (url === UPLOAD_URL) {
    if (init.headers['content-type'] !== 'message/rfc822') throw new Error('upload must be message/rfc822');
    return { upload: true, request: {}, mime: String(init.body) };
  }
  const request = JSON.parse(init.body);
  return { upload: false, request, mime: Buffer.from(request.raw, 'base64url').toString('utf8') };
}

// The decoded text of one part of a sent MIME message (text/plain or text/html), found by its
// Content-Type line wherever it sits in the multipart tree.
export function mimePart(mime, type = 'text/plain') {
  const start = mime.indexOf(`Content-Type: ${type}; charset=UTF-8\r\nContent-Transfer-Encoding: base64\r\n\r\n`);
  if (start < 0) return null;
  const body = mime.slice(mime.indexOf('\r\n\r\n', start) + 4);
  return Buffer.from(body.slice(0, body.indexOf('\r\n--')).replace(/\r\n/g, ''), 'base64').toString('utf8');
}
