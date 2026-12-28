import { useText } from '@/components';
import TypePill from '@/components/TypePill';
import { stableTypeColor } from '@/lib/typeColors';
import { Modal, ModalBody, ModalContent, ModalHeader } from '@heroui/react';

type EntitiesHelpModalProps = {
  isOpen: boolean;
  onClose: () => void;
};

const EntitiesHelpModal = ({ isOpen, onClose }: EntitiesHelpModalProps) => {
  const t = useText('document');
  // Document-independent colors: the type may not exist in this document
  const personPill = (
    <TypePill color={stableTypeColor('PERSON')} className="align-middle">
      PERSON
    </TypePill>
  );
  const orgPill = (
    <TypePill color={stableTypeColor('ORG')} className="align-middle">
      ORG
    </TypePill>
  );

  return (
    <Modal isOpen={isOpen} onClose={onClose} size="lg">
      <ModalContent>
        <ModalHeader className="flex-col items-start gap-1 px-6 pb-2 pt-6">
          <h2 className="text-2xl font-semibold leading-tight text-foreground">
            {t('leftSidebar.clustersContent.helpTitle')}
          </h2>
        </ModalHeader>
        <ModalBody className="gap-4 px-6 pb-6 pt-2 text-sm leading-relaxed text-foreground">
          <p>{t('leftSidebar.clustersContent.helpIntro')}</p>
          <ul className="list-disc space-y-1 pl-5">
            <li>{t('leftSidebar.clustersContent.helpMentionsGrouped')}</li>
            <li>{t('leftSidebar.clustersContent.helpBuiltFromAnnotations')}</li>
            <li>{t('leftSidebar.clustersContent.helpGroupedByType')}</li>
          </ul>
          <p>{t('leftSidebar.clustersContent.helpAnnotating')}</p>
          <div className="flex flex-col gap-1">
            <h3 className="text-sm font-semibold text-foreground">
              {t('leftSidebar.clustersContent.helpExamplesTitle')}
            </h3>
            <ul className="list-disc space-y-1 pl-5">
              <li>
                {t.tRich('leftSidebar.clustersContent.helpExampleSameEntity', {
                  personPill,
                })}
              </li>
              <li>
                {t.tRich('leftSidebar.clustersContent.helpExampleNewType', {
                  orgPill,
                })}
              </li>
              <li>
                {t.tRich('leftSidebar.clustersContent.helpExampleNewEntity', {
                  personPill,
                })}
              </li>
              <li>{t('leftSidebar.clustersContent.helpExampleJoin')}</li>
            </ul>
          </div>
        </ModalBody>
      </ModalContent>
    </Modal>
  );
};

export default EntitiesHelpModal;
