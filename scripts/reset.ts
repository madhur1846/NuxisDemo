// Puts the running demo back to the start.
const port = process.env.PORT || 4000;
const r = await fetch(`http://localhost:${port}/api/reset`, { method: 'POST', headers: { 'x-nuxis': '1' } }).catch(() => null);
console.log(r?.ok ? 'Reset done.' : `The demo is not running on port ${port}. Start it first.`);
export {};
