// Unit tests of the answer-type conditioning (lib/answerFormat.ts).
// Run with `npm run test:unit`.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  ANSWER_TYPES,
  answerFormatInstruction,
  isShortAnswerType,
  parseAnswerType,
} from '../answerFormat';

describe('parseAnswerType', () => {
  it('keeps the known types', () => {
    for (const t of ANSWER_TYPES) assert.equal(parseAnswerType(t), t);
  });

  it('normalizes case, spaces and common synonyms', () => {
    assert.equal(parseAnswerType(' Date '), 'date');
    assert.equal(parseAnswerType('yes/no'), 'yes_no');
    assert.equal(parseAnswerType('boolean'), 'yes_no');
    assert.equal(parseAnswerType('person'), 'entity');
    assert.equal(parseAnswerType('clause'), 'span');
    assert.equal(parseAnswerType('amount'), 'number');
  });

  it('falls back to explanation', () => {
    assert.equal(parseAnswerType('whatever'), 'explanation');
    assert.equal(parseAnswerType(undefined), 'explanation');
    assert.equal(parseAnswerType(42), 'explanation');
  });
});

describe('answerFormatInstruction', () => {
  it('asks for the short form first for single-fact types', () => {
    assert.match(answerFormatInstruction('date'), /DATE/);
    assert.match(answerFormatInstruction('yes_no'), /"Yes" or "No"/);
    assert.match(answerFormatInstruction('list'), /bullet list/);
  });

  it('lets the writer judge the shape when the type is unknown', () => {
    assert.match(answerFormatInstruction(undefined), /single fact/);
  });

  it('flags the short types', () => {
    assert.equal(isShortAnswerType('date'), true);
    assert.equal(isShortAnswerType('span'), true);
    assert.equal(isShortAnswerType('summary'), false);
    assert.equal(isShortAnswerType(undefined), false);
  });
});
