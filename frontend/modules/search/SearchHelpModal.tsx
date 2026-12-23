import {
  Button,
  Modal,
  ModalBody,
  ModalContent,
  ModalFooter,
  ModalHeader,
} from '@heroui/react';
import { useText } from '@/components/TranslationProvider';

type SearchHelpModalProps = {
  isOpen: boolean;
  onClose: () => void;
};

const SearchHelpModal = ({ isOpen, onClose }: SearchHelpModalProps) => {
  const t = useText('search');

  return (
    <Modal
      isOpen={isOpen}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      size="xl"
      hideCloseButton
      classNames={{
        base: 'rounded-2xl bg-background text-foreground',
      }}
    >
      <ModalContent>
        {() => (
          <>
            <ModalHeader className="px-8 pb-3 pt-8">
              <h2 className="text-2xl font-semibold leading-tight text-foreground">
                {t('searchHelpTitle')}
              </h2>
            </ModalHeader>
            <ModalBody className="gap-5 px-8 py-2">
              <p className="text-base leading-relaxed text-foreground">
                {t('searchHelpIntro')}
              </p>
              <div>
                <h3 className="text-base font-semibold text-foreground">
                  {t('searchHelpExactMatchTitle')}
                </h3>
                <p className="mt-1 text-base leading-relaxed text-foreground">
                  {t('searchHelpExactMatchBody')}
                </p>
              </div>
              <div>
                <h3 className="text-base font-semibold text-foreground">
                  {t('searchHelpExcludeTitle')}
                </h3>
                <p className="mt-1 text-base leading-relaxed text-foreground">
                  {t('searchHelpExcludeBody')}
                </p>
              </div>
              <div>
                <h3 className="text-base font-semibold text-foreground">
                  {t('searchHelpCombinedTitle')}
                </h3>
                <p className="mt-1 text-base leading-relaxed text-foreground">
                  {t('searchHelpCombinedBody')}
                </p>
              </div>
              <div>
                <h3 className="text-base font-semibold text-foreground">
                  {t('searchHelpTypoTitle')}
                </h3>
                <p className="mt-1 text-base leading-relaxed text-foreground">
                  {t('searchHelpTypoBody')}
                </p>
              </div>
              <div>
                <h3 className="text-base font-semibold text-foreground">
                  {t('searchHelpPartialTitle')}
                </h3>
                <p className="mt-1 text-base leading-relaxed text-foreground">
                  {t('searchHelpPartialBody')}
                </p>
              </div>
            </ModalBody>
            <ModalFooter className="justify-end px-8 pb-8 pt-4">
              <Button
                type="button"
                radius="sm"
                className="h-10 bg-secondary px-5 text-sm font-medium text-primary"
                onPress={onClose}
              >
                {t('searchHelpClose')}
              </Button>
            </ModalFooter>
          </>
        )}
      </ModalContent>
    </Modal>
  );
};

export default SearchHelpModal;
