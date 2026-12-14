// Space proposal PDFs sent with sales mail: the summary is attached to the first mail, the detailed
// version is linked. Both are public files under /proposal/. Update the byte counts when a file changes.
export const PROPOSAL = {
  summary: { key: 'proposal-summary', path: '/proposal/megaspot-space-proposal-summary.pdf', filename: '메가스팟_공간제안서_요약본.pdf', bytes: 3205819 },
  detail: { path: '/proposal/megaspot-space-proposal-detail.pdf', filename: '메가스팟_공간제안서_상세본.pdf', bytes: 13744459 },
};

const megabytes = (bytes) => `${(bytes / 1e6).toFixed(1)}MB`;

export function proposalInfo(origin) {
  return {
    attachmentName: PROPOSAL.summary.filename, attachmentSize: megabytes(PROPOSAL.summary.bytes),
    detailUrl: origin + PROPOSAL.detail.path, detailSize: megabytes(PROPOSAL.detail.bytes),
  };
}

export function proposalLinkLine(origin) {
  return `상세 제안서 (PDF ${megabytes(PROPOSAL.detail.bytes)}): ${origin}${PROPOSAL.detail.path}`;
}

// Reads the summary from the site's own static assets. A file that is missing or changed is never sent.
export async function loadProposalSummary(env, origin) {
  const url = origin + PROPOSAL.summary.path;
  const response = typeof env.ASSETS?.fetch === 'function'
    ? await env.ASSETS.fetch(new Request(url))
    : await fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(20000) });
  if (!response.ok) throw new Error('PROPOSAL_UNAVAILABLE');
  const bytes = new Uint8Array(await response.arrayBuffer());
  const pdf = bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46;
  if (bytes.length !== PROPOSAL.summary.bytes || !pdf) throw new Error('PROPOSAL_CHANGED');
  return { filename: PROPOSAL.summary.filename, contentType: 'application/pdf', bytes };
}
