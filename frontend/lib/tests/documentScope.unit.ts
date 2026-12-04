// Unit tests of the multi-agent DocumentScope helpers (lib/documentScope.ts).
// Run with `npm run test:unit`.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  DOCUMENT_SCOPE_FALLBACK,
  DocumentScopeSchema,
  buildDocumentScopeUser,
  scopeAction,
} from '../documentScope';

describe('scopeAction', () => {
  it('restricts only when it is the right document and a single-document question', () => {
    assert.equal(scopeAction({ singleDocument: true, sameDocument: true, reason: '' }), 'restrict');
    assert.equal(scopeAction({ singleDocument: false, sameDocument: true, reason: '' }), 'none');
  });
  it('a wrong candidate is rejected whatever the scope', () => {
    assert.equal(scopeAction({ singleDocument: true, sameDocument: false, reason: '' }), 'reject_candidate');
    assert.equal(scopeAction({ singleDocument: false, sameDocument: false, reason: '' }), 'reject_candidate');
  });
  it('the fallback changes nothing', () => {
    assert.equal(scopeAction(DOCUMENT_SCOPE_FALLBACK), 'none');
  });
});

describe('DocumentScopeSchema', () => {
  it('a malformed answer changes nothing (no restriction, candidate kept)', () => {
    const v = DocumentScopeSchema.parse({ singleDocument: 'yes', sameDocument: 1 });
    assert.equal(v.singleDocument, false);
    assert.equal(v.sameDocument, true);
    assert.equal(scopeAction(v), 'none');
  });
});

describe('buildDocumentScopeUser', () => {
  it('includes history only when there is some', () => {
    const base = { question: 'q', reference: 'the X agreement', title: 'X', opening: 'text' };
    assert.ok(!buildDocumentScopeUser(base).includes('Earlier conversation'));
    assert.ok(buildDocumentScopeUser({ ...base, history: 'User: hi' }).startsWith('Earlier conversation'));
  });
});
