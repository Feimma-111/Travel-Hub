// Stands in for Ollama while the Mac app is tested. It listens on [::1], so a
// real Ollama on 127.0.0.1 is neither used nor disturbed.
import { appendFileSync } from 'node:fs';
import { createServer } from 'node:http';

const log = (line) => appendFileSync(process.argv[2], `${line}\n`);
const place = (name) => ({ name, detail: '', address: '', country: '' });
const booking = {
  type: 'train', company: '', reference: 'SMPL55', ticketNumber: '', serviceNumber: 'SR 99', seat: '', coach: '', platform: '', gate: '',
  from: place('Budapest-Keleti'), to: place('Wien Hbf'), startDate: '2027-05-04', startTime: '09:40', endDate: '', endTime: '',
  cancelByDate: '', cancelByTime: '', phone: '', instructions: '',
};

createServer(async (request, response) => {
  if (request.url === '/api/tags') return response.end(JSON.stringify({ models: [{ name: 'sample-model' }] }));
  // The app must not follow this.
  if (request.url === '/api/version') return response.writeHead(302, { Location: 'http://[::1]:11434/followed' }).end();
  if (request.url !== '/api/chat') return log(`UNEXPECTED ${request.url}`), response.writeHead(404).end();
  let body = '';
  for await (const piece of request) body += piece;
  const text = JSON.parse(body).messages[1].content;
  response.setHeader('Content-Type', 'application/x-ndjson');
  if (text.includes('NEVER-ENDING')) {
    const timer = setInterval(() => response.write(`${JSON.stringify({ message: { content: ' ' } })}\n`), 100);
    response.on('close', () => { clearInterval(timer); log('stopped'); });
    return;
  }
  log(text.includes('SMPL55') ? 'asked' : 'UNEXPECTED question');
  for (const piece of JSON.stringify({ bookings: [booking] }).match(/.{1,60}/g)) {
    response.write(`${JSON.stringify({ message: { content: piece } })}\n`);
    await new Promise((r) => setTimeout(r, 60));
  }
  response.end(`${JSON.stringify({ message: { content: '' }, done: true, done_reason: 'stop' })}\n`);
}).listen(11434, '::1');
