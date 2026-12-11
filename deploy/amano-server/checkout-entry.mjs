import {plateParts} from './client.mjs';

export async function checkCheckoutEntries(client, plates, date) {
 await client.login();
 const entries = [];
 for (let offset = 0; offset < plates.length; offset += 3) {
  const batch = await Promise.all(plates.slice(offset, offset + 3).map(async plate => {
   try {
    const matches = (await client.entries(plate, date)).filter(entry => !entry.out);
    if (matches.length !== 1) return null;
    const entry = matches[0];
    const {entry: current} = await client.detail(entry, date);
    if (current.out || current.id !== entry.id || current.cardType !== entry.cardType ||
        current.entryAt.slice(0, 10) !== date || current.entryAt.slice(0, 16) !== entry.entryAt.slice(0, 16) ||
        !plateParts(current.plate).includes(plate) || !/^[\w-]{1,80}$/.test(entry.id)) return null;
    return {plate, id: entry.id};
   } catch (error) {
    if (error.code === 'PLATE_MATCH_REQUIRED') return null;
    throw error;
   }
  }));
  const unavailable = batch.indexOf(null);
  if (unavailable !== -1) return {unavailable: offset + unavailable};
  entries.push(...batch);
 }
 return {entries};
}
