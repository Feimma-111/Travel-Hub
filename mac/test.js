// Runs inside the test copy of the Mac app. `step` and `backup` come from Test.swift.
const PASS = 'correct horse battery';
const wait = async (what, find) => {
  for (let i = 0; i < 150; i += 1) {
    const found = find();
    if (found) return found;
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error(`Never appeared: ${what}. The page says: ${document.body.innerText.slice(0, 400)}`);
};
const text = (t) => wait(t, () => document.body.innerText.includes(t));
const press = async (t) => (await wait(t, () => [...document.querySelectorAll('a, button')].find((e) => e.checkVisibility() && (e.innerText.trim() === t || e.getAttribute('aria-label') === t)))).click();
const type = async (label, value) => {
  const field = await wait(label, () => [...document.querySelectorAll('label')].find((l) => l.innerText.trim() === label)?.control);
  Object.getOwnPropertyDescriptor(Object.getPrototypeOf(field), 'value').set.call(field, value);
  field.dispatchEvent(new Event('input', { bubbles: true }));
};
const give = async (testId, name, bytes) => {
  const input = await wait(testId, () => document.querySelector(`[data-testid="${testId}"]`));
  const files = new DataTransfer();
  files.items.add(new File([bytes], name));
  input.files = files.files;
  input.dispatchEvent(new Event('change', { bubbles: true }));
};
const go = (path) => { location.hash = path; };
const pdf = `%PDF-1.4
1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj
2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj
3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 300 400]/Contents 4 0 R/Resources<</Font<</F1 5 0 R>>>>>>endobj
4 0 obj<</Length 44>>stream
BT /F1 28 Tf 40 340 Td (TICKET SMPL01) Tj ET
endstream endobj
5 0 obj<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>endobj
trailer<</Size 6/Root 1 0 R>>`;
const ticketDraws = async () => {
  await press('Show ticket');
  await wait('the ticket', () => document.querySelector('canvas[data-state="ready"]'));
  await press('Close');
  await text('Next up');
};
const problems = [];
addEventListener('securitypolicyviolation', (e) => problems.push(e.blockedURI));

if (step === 'first') {
  await press('Try a sample trip');
  await text('Next up');
  if (document.body.innerText.includes('Saving the app for offline use')) throw new Error('Asks to stay online');
  (await wait('the next booking', () => document.querySelector('[aria-label="Next up"] a'))).click();
  await give('file-input', 'ticket.pdf', pdf);
  await wait('the file', () => document.querySelector('[aria-label="Open ticket.pdf full screen"]'));
  (await wait('a map link', () => document.querySelector('a[href^="https://"][target="_blank"]'))).click();
  go('/');
  await ticketDraws();
  go('/packet');
  (await wait('All files', () => [...document.querySelectorAll('label')].find((l) => l.innerText.trim() === 'All files'))).click();
  await wait('the ticket in the packet', () => document.querySelector('.packet figure img')?.complete);
  await press('Print or save as PDF');
  await new Promise((r) => setTimeout(r, 3000));
  go('/settings/backup');
  await type('Passphrase', PASS);
  await type('Type it again', PASS);
  document.querySelector('input[type="checkbox"]').click();
  await press('Make backup');
  await text('opens correctly');
  await press('Save the file');
  await text('Is it there?');
} else if (step === 'again') {
  // After quitting and opening the app again, everything is still here.
  await text('Next up');
  await ticketDraws();
  go('/settings');
  await text('Stored on this Mac');
  if (/your browser|not installed/i.test(document.body.innerText)) throw new Error('Talks about a browser');
} else if (step === 'restore') {
  go('/settings/restore');
  await give('backup-input', 'in.travelvault', Uint8Array.from(atob(backup), (c) => c.charCodeAt(0)));
  await type('Passphrase', 'wrong horse battery');
  await press('Open backup');
  await text('does not open this backup');
  await type('Passphrase', PASS);
  await press('Open backup');
  await text('On this device now');
  await press('Replace with this backup');
  await press('Replace');
  await text('Restored 1 trip');
  await ticketDraws();
} else if (step === 'ai') {
  // The app asks Ollama from its native side. See mac/fake-ollama.mjs.
  go('/settings/ai');
  if (document.body.innerText.includes('Let Ollama answer this app')) throw new Error('Asks for a step the Mac app does not need');
  await text('Off. Nothing is contacted.');
  document.querySelector('[role="switch"]').click();
  await type('Address', '[::1]');
  await press('Test and look again');
  await text('sample-model, answered in');
  go('/bookings/paste/booking');
  await type('Text', 'NEVER-ENDING');
  await press('Read it');
  await text('Reading your text');
  await press('Stop');
  await type('Text', 'Order SMPL55. SR 99 from Budapest-Keleti to Wien Hbf, 4 May 2027 at 09:40');
  await press('Read it');
  // It has to arrive piece by piece.
  await wait('a value while it is still writing', () => [...document.querySelectorAll('form li')].some((e) => e.innerText === 'SMPL55'));
  await text('Check this booking');
  await press('Skip this one');
  // Only Ollama's own addresses are passed on, and never a redirect.
  const at = (path, base) => fetch(`/ollama${path}?at=${encodeURIComponent(base)}`).then((r) => r.status, () => 'refused');
  const answers = await Promise.all([
    at('/api/version', 'http://[::1]:11434'), at('/api/delete', 'http://[::1]:11434'), at('/api/tags', 'http://[::1]:80'),
    at('/api/tags', 'https://example.com'), at('/api/tags', 'file:///etc/hosts'), at('/api/tags', 'https://ts.net.example.com'),
  ]);
  if (answers.join() !== '302,refused,refused,refused,refused,refused') throw new Error(`Passes on too much: ${answers}`);
}
if (problems.length > 0) throw new Error(`Blocked: ${problems}`);
return JSON.stringify({ persisted: await navigator.storage.persisted(), ...(await navigator.storage.estimate()) });
