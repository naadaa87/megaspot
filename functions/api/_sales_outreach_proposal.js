// Space proposal PDFs for sales mail. Both are public files under /proposal/ and are sent as links only:
// the first mail links the summary and the detailed version, follow-ups link the detailed version.
// The summary attachment code stays for jobs approved before links replaced it. Update the byte counts
// when a file changes.
export const PROPOSAL = {
  summary: { key: 'proposal-summary', path: '/proposal/megaspot-space-proposal-summary.pdf', filename: '메가스팟_공간제안서_요약본.pdf', bytes: 3205819 },
  detail: { path: '/proposal/megaspot-space-proposal-detail.pdf', filename: '메가스팟_공간제안서_상세본.pdf', bytes: 13744459 },
};

const megabytes = (bytes) => `${(bytes / 1e6).toFixed(1)}MB`;

export function proposalInfo(origin) {
  return {
    summaryUrl: origin + PROPOSAL.summary.path, summarySize: megabytes(PROPOSAL.summary.bytes),
    detailUrl: origin + PROPOSAL.detail.path, detailSize: megabytes(PROPOSAL.detail.bytes),
  };
}

// 'first' links both files under one heading; 'followup' links the detailed version only.
export function proposalLinkLine(origin, kind = 'followup') {
  const detail = `${origin}${PROPOSAL.detail.path}`;
  if (kind !== 'first') return `공간 소개 자료 (PDF ${megabytes(PROPOSAL.detail.bytes)})\n${detail}`;
  return `공간 소개 자료\n요약본 (PDF ${megabytes(PROPOSAL.summary.bytes)}): ${origin}${PROPOSAL.summary.path}`
    + `\n상세본 (PDF ${megabytes(PROPOSAL.detail.bytes)}): ${detail}`;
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
