import { buildLeague } from '../lib/league.js';

export default async function handler(req, res) {
  try {
    const data = await buildLeague();
    res.setHeader('Cache-Control', 'public, s-maxage=60, stale-while-revalidate=600');
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.status(200).send(JSON.stringify(data));
  } catch (e) {
    res.setHeader('Cache-Control', 'no-store');
    res.status(502).json({ error: 'Sleeper could not be reached just now.', detail: String(e && e.message) });
  }
}
