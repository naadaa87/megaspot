// Short unsubscribe link in sales outreach mails: https://megaspot.kr/u/<token>
import { unsubscribeOutreach } from '../api/_sales_outreach_unsubscribe.js';

export async function onRequest(context) {
  return await unsubscribeOutreach(context);
}
