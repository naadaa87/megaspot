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
