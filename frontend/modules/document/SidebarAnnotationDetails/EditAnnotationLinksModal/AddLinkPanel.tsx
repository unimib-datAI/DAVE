import { useText } from '@/components';
import { Checkbox } from '@/components/Checkbox';
import { EntityAnnotation } from '@/server/routers/document';
import { Button } from '@heroui/react';
import { FormEvent, useId, useState } from 'react';
import { useDocumentDispatch } from '../../DocumentProvider/selectors';
import {
  dedupeCandidates,
  getAnnotationTypesForEdit,
  getOtherCandidates,
  getPrimaryCandidate,
  toCandidate,
} from './utils';

type AddLinkPanelProps = {
  annotation: EntityAnnotation;
  onClose: () => void;
};

const AddLinkPanel = ({ annotation, onClose }: AddLinkPanelProps) => {
  const t = useText('document');
  const dispatch = useDocumentDispatch();
  const titleInputId = useId();
  const urlInputId = useId();
  const [title, setTitle] = useState('');
  const [url, setUrl] = useState('');
  const [isPrimary, setIsPrimary] = useState(true);

  const trimmedTitle = title.trim();
  const trimmedUrl = url.trim();
  const canSubmit = trimmedTitle !== '' && trimmedUrl !== '';

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!canSubmit) return;

    const primaryCandidate = getPrimaryCandidate(annotation);
    const otherCandidates = getOtherCandidates(annotation, primaryCandidate);
    const now = Date.now();
    const newCandidate = toCandidate(
      { title: trimmedTitle, url: trimmedUrl },
      now
    );
    const nextAdditionalCandidates = dedupeCandidates(
      isPrimary
        ? [
            ...(primaryCandidate
              ? [toCandidate(primaryCandidate, now - 1)]
              : []),
            ...otherCandidates,
          ]
        : [...otherCandidates, newCandidate],
      isPrimary ? trimmedUrl : primaryCandidate?.url
    );

    dispatch({
      type: 'editAnnotation',
      payload: {
        annotationId: annotation.id,
        topCandidate: isPrimary
          ? { title: trimmedTitle, url: trimmedUrl }
          : primaryCandidate ?? null,
        types: getAnnotationTypesForEdit(annotation),
        additional_candidates: nextAdditionalCandidates,
      },
    });
    onClose();
  };

  return (
    <aside className="flex w-[420px] shrink-0 flex-col overflow-hidden">
      <form
        onSubmit={handleSubmit}
        className="flex w-[420px] min-h-0 flex-1 flex-col"
      >
        <div className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto px-8 pb-4 pt-8">
          <h3 className="pr-10 text-2xl font-semibold leading-tight text-foreground">
            {t('modals.editAnnotation.addCandidate.title')}
          </h3>
          <div className="flex flex-col gap-1.5">
            <label
              htmlFor={urlInputId}
              className="text-sm font-medium text-foreground"
            >
              {t('modals.editAnnotation.addCandidate.resourceLink')}
              <span aria-hidden="true">*</span>
            </label>
            <input
              id={urlInputId}
              type="text"
              required
              autoFocus
              inputMode="url"
              autoComplete="url"
              value={url}
              onChange={(event) => setUrl(event.target.value)}
              placeholder={t(
                'modals.editAnnotation.addCandidate.resourceLinkPlaceholder'
              )}
              className="h-10 w-full rounded-md bg-secondary px-3 text-sm text-foreground outline-none placeholder:text-muted-foreground focus:ring-2 focus:ring-ring"
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <label
              htmlFor={titleInputId}
              className="text-sm font-medium text-foreground"
            >
              {t('modals.editAnnotation.addCandidate.candidateTitle')}
              <span aria-hidden="true">*</span>
            </label>
            <input
              id={titleInputId}
              type="text"
              required
              autoComplete="off"
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              placeholder={t(
                'modals.editAnnotation.addCandidate.candidateTitlePlaceholder'
              )}
              className="h-10 w-full rounded-md bg-secondary px-3 text-sm text-foreground outline-none placeholder:text-muted-foreground focus:ring-2 focus:ring-ring"
            />
          </div>
          <Checkbox
            isSelected={isPrimary}
            onValueChange={setIsPrimary}
            classNames={{ label: 'text-sm font-medium text-foreground' }}
          >
            {t('modals.editAnnotation.addCandidate.setAsPrimary')}
          </Checkbox>
        </div>
        <div className="flex justify-end gap-2 px-8 pb-8 pt-2">
          <Button
            type="button"
            variant="flat"
            radius="sm"
            className="h-10 bg-secondary px-5 text-sm font-medium text-foreground"
            onPress={onClose}
          >
            {t('modals.editAnnotation.btnCancel')}
          </Button>
          <Button
            type="submit"
            color="primary"
            radius="sm"
            className="h-10 px-5 text-sm font-medium"
            isDisabled={!canSubmit}
          >
            {t('modals.editAnnotation.btnConfirm')}
          </Button>
        </div>
      </form>
    </aside>
  );
};

export default AddLinkPanel;
