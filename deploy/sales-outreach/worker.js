const tickUrl = 'https://megaspot.kr/api/sales-outreach-tick';

export default {
  async scheduled(_controller, env) {
    if (typeof env.SALES_OUTREACH_RUNNER_SECRET !== 'string' || env.SALES_OUTREACH_RUNNER_SECRET.length < 32) {
      throw new Error('Sales outreach runner secret is missing');
    }
    const res = await fetch(tickUrl, {
      method: 'POST',
      headers: { Authorization: `Bearer ${env.SALES_OUTREACH_RUNNER_SECRET}` },
      redirect: 'manual',
    });
    if (!res.ok) throw new Error(`Sales outreach runner returned ${res.status}`);
  },
};
