import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { resolveAnnotationLink } from '../documentsBackend/annotationLink';

describe('resolveAnnotationLink', () => {
  it('reads legacy linking data when root link fields are absent', () => {
    assert.deepEqual(
      resolveAnnotationLink({
        linking: {
          is_nil: false,
          top_candidate: { title: 'Old title', url: 'https://old.example' },
        },
      }),
      { isLinked: true, title: '', url: 'https://old.example' }
    );
  });

  it('prefers the edited root link over a stale linking object', () => {
    assert.deepEqual(
      resolveAnnotationLink({
        is_nil: false,
        title: 'New title',
        url: 'https://new.example',
        linking: {
          is_nil: false,
          top_candidate: { title: 'Old title', url: 'https://old.example' },
        },
      }),
      { isLinked: true, title: 'New title', url: 'https://new.example' }
    );
  });

  it('treats an unset primary as unlinked even with stale linking data', () => {
    assert.deepEqual(
      resolveAnnotationLink({
        is_nil: true,
        title: '',
        url: '',
        linking: {
          is_nil: false,
          top_candidate: { title: 'Old title', url: 'https://old.example' },
        },
      }),
      { isLinked: false, title: '', url: '' }
    );
  });

  it('treats an explicit empty root URL as unlinked', () => {
    assert.deepEqual(
      resolveAnnotationLink({
        is_nil: false,
        title: '',
        url: '',
        linking: {
          is_nil: false,
          top_candidate: { title: 'Old title', url: 'https://old.example' },
        },
      }),
      { isLinked: false, title: '', url: '' }
    );
  });

  it('treats an empty or missing link URL as unlinked', () => {
    assert.deepEqual(resolveAnnotationLink({ is_nil: false }), {
      isLinked: false,
      title: '',
      url: '',
    });
    assert.deepEqual(resolveAnnotationLink({ is_nil: false, linking: {} }), {
      isLinked: false,
      title: '',
      url: '',
    });
    assert.deepEqual(resolveAnnotationLink(undefined), {
      isLinked: false,
      title: '',
      url: '',
    });
  });
});
