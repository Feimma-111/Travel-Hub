import { expect, it } from 'vitest';
import { parseTags } from '../src/db/repo';
import { attachmentSchema, type Attachment } from '../src/db/schema';
import { fileWarnings, matches, searchText } from '../src/lib/fileSearch';

const file = (extra: Partial<Attachment> = {}): Attachment => attachmentSchema.parse({
  id: 'a', tripId: 't1', ownerType: 'booking', ownerId: 'b', name: 'Bestätigung.pdf', mime: 'application/pdf', size: 1000, sha256: '', category: 'stay', createdAt: 0, ...extra,
});

it('finds a file by name, tag, type, booking or reference, in any order', () => {
  const text = searchText(file({ tags: ['Printed'] }), ['Hotel Zürich', 'SMPL-O0I1']);
  for (const query of ['bestatigung', 'ZURICH', 'printed hotel', 'accommodation', 'smpl', '  ']) expect(matches(text, query)).toBe(true);
  for (const query of ['berlin', 'zurich berlin']) expect(matches(text, query)).toBe(false);
});
it('tidies typed tags', () => {
  expect(parseTags(' visa, #printed ,Visa,, two words\n#')).toEqual(['visa', 'printed', 'two words']);
});
it('warns about files that were not opened, do not open, or are large', () => {
  const texts = (extra: Partial<Attachment>) => fileWarnings(file(extra)).map((w) => w.text);
  expect(texts({})).toEqual(['Not checked offline yet']);
  expect(texts({ checked: { at: 1, result: 'ok' } })).toEqual([]);
  expect(texts({ checked: { at: 1, result: 'damaged' }, size: 11 * 1024 ** 2 })).toEqual(['Does not open. Add it again', 'Large file, slow to open']);
});
