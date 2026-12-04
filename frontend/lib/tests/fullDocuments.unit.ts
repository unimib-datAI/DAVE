// Unit tests of the whole-document reader (lib/fullDocuments.ts).
// Run with `npm run test:unit`.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  groupWindows,
  overlappingSections,
  pickWithinBudget,
  readFullDocument,
  splitSections,
} from '../fullDocuments';

const para = (i: number) =>
  `${i}. Clause number ${i}. ` + 'The parties agree to the terms set out here. '.repeat(8);
const contract = Array.from({ length: 40 }, (_, i) => para(i + 1)).join('\n\n');
const budget = { docChars: 60000, sectionChars: 1000, windowChars: 4000, concurrency: 2 };

describe('splitSections', () => {
  it('covers the text without overlaps, cutting at paragraph breaks', () => {
    const sections = splitSections(contract, 1000);
    assert.equal(sections.map((s) => s.text).join(''), contract);
    sections.forEach((s, i) => {
      assert.equal(contract.slice(s.start, s.end), s.text);
      if (i > 0) assert.equal(s.start, sections[i - 1].end);
      assert.ok(s.text.length <= 1000);
    });
    assert.ok(sections.slice(0, -1).every((s) => s.text.endsWith('\n\n')));
  });

  it('cuts at a sentence end when there are no paragraphs', () => {
    const text = 'Short sentence here. '.repeat(100);
    const sections = splitSections(text, 500);
    assert.ok(sections.slice(0, -1).every((s) => s.text.endsWith('. ')));
  });
});

describe('groupWindows', () => {
  it('groups consecutive items up to the window size', () => {
    const items = [300, 300, 300, 500, 100].map((n) => ({ text: 'x'.repeat(n) }));
    assert.deepEqual(groupWindows(items, 900).map((w) => w.length), [3, 2]);
  });
});

describe('pickWithinBudget', () => {
  it('keeps sections overlapping retrieved chunks first, returns document order', () => {
    const sections = [0, 1, 2, 3].map((i) => ({ start: i * 10, end: i * 10 + 10, text: 'x'.repeat(10) }));
    assert.deepEqual(pickWithinBudget(sections, new Set([0, 1, 3]), new Set([3]), 20), [0, 3]);
  });
});

describe('overlappingSections', () => {
  it('uses offsets, else the chunk text', () => {
    const sections = splitSections(contract, 1000);
    const target = sections[5];
    const byOffset = overlappingSections(sections, [
      { text: target.text.slice(10, 50), metadata: { start: target.start + 10, end: target.start + 50 } },
    ]);
    assert.deepEqual(Array.from(byOffset), [5]);
    const byText = overlappingSections(sections, [{ text: sections[7].text.slice(0, 80) }]);
    assert.ok(byText.has(7));
  });
});

describe('readFullDocument', () => {
  it('puts a document that fits in whole, with no LLM call', async () => {
    let calls = 0;
    const result = await readFullDocument({
      docId: 'd1',
      text: contract,
      retrieved: [],
      budget: { ...budget, remaining: 100000 },
      selectSections: async () => {
        calls++;
        return [];
      },
    });
    assert.equal(calls, 0);
    assert.equal(result!.mode, 'whole');
    assert.equal(result!.chunks.map((c) => c.text).join(''), contract);
    assert.ok(result!.chunks.every((c) => c.id.startsWith('d1_')));
  });

  it('reads a long document by windows and keeps the chosen sections in order', async () => {
    const windows: string[][] = [];
    const result = await readFullDocument({
      docId: 'd2',
      text: contract,
      retrieved: [],
      budget: { ...budget, docChars: 5000, remaining: 100000 },
      selectSections: async (window) => {
        windows.push(window);
        // pick the section holding clause 17 wherever it is
        return window.map((t, i) => (t.includes('17. Clause') ? i + 1 : 0)).filter(Boolean);
      },
    });
    assert.equal(result!.mode, 'extract');
    assert.ok(windows.length > 1);
    assert.equal(result!.chunks.length, 1);
    assert.match(result!.chunks[0].text, /17\. Clause number 17/);
  });

  it('keeps what retrieval found when a window fails', async () => {
    const sections = splitSections(contract, 1000);
    const hit = sections[3];
    const result = await readFullDocument({
      docId: 'd3',
      text: contract,
      retrieved: [{ text: hit.text.slice(0, 100), metadata: { start: hit.start, end: hit.start + 100 } }],
      budget: { ...budget, docChars: 5000, remaining: 100000 },
      selectSections: async () => {
        throw new Error('LLM down');
      },
    });
    assert.deepEqual(result!.chunks.map((c) => c.metadata.start), [hit.start]);
  });

  it('never puts de-anonymized text into text_anonymized', async () => {
    const text = 'Mario Rossi signed. '.repeat(30);
    const anonymized = '[PERSON] signed. '.repeat(30);
    const result = await readFullDocument({
      docId: 'd4',
      text,
      anonymized,
      retrieved: [],
      budget: { ...budget, remaining: 100000 },
      selectSections: async () => [],
    });
    assert.ok(result!.chunks.every((c) => !c.text_anonymized.includes('Mario')));
  });
});
