import { unsubscribeOutreach } from './_sales_outreach_unsubscribe.js';

export async function onRequest(context) {
  return await unsubscribeOutreach(context);
}
