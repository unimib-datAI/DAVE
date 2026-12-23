import {
  Modal,
  ModalContent,
  ModalHeader,
  ModalBody,
  ModalFooter,
  Button,
} from '@heroui/react';
import { useAtom } from 'jotai';
import { uploadModalOpenAtom } from '@/atoms/upload';
import { useUploadJobs } from '@/hooks/upload';
import { useQuery } from '@/utils/trpc';
import { useState, useEffect } from 'react';
import * as Tabs from '@radix-ui/react-tabs';
import { activeCollectionAtom } from '@/atoms/collection';
import { message } from 'antd';
import { useSession } from 'next-auth/react';
import { useText } from '@/components/TranslationProvider';
import { UploadFileType } from './types';
import AnonymizeOptions from './AnonymizeOptions';
import JsonUploadTab from './JsonUploadTab';
import TxtUploadTab from './TxtUploadTab';
import UploadJobsPanel from './UploadJobsPanel';

interface props {
  collectionId?: string;
  doneUploading?: Function;
}
const UploadDocumentsModal = ({ collectionId, doneUploading }: props) => {
  const t = useText('uploadModal');
  const [isOpen, setIsOpen] = useAtom(uploadModalOpenAtom);
  const { data: session, status } = useSession();
  const { jobs, submitUploadFiles, dismissJob, cancelJob, isSubmitting } =
    useUploadJobs();
  const [activeCollection, setActiveCollection] = useAtom(activeCollectionAtom);
  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
  const [activeTab, setActiveTab] = useState<'json' | 'txt'>('json');
  const [selectedConfigId, setSelectedConfigId] = useState<string | null>(null);
  const [toAnonymize, setToAnonymize] = useState(false);
  const [anonymizeTypes, setAnonymizeTypes] = useState<string[]>([]);
  const [anonymizeTypesInput, setAnonymizeTypesInput] = useState('');
  const [jsonEntityTypes, setJsonEntityTypes] = useState<string[]>([]);
  const [loadingJsonEntityTypes, setLoadingJsonEntityTypes] = useState(false);
  // Sync input value with anonymizeTypes state
  useEffect(() => {
    setAnonymizeTypesInput(anonymizeTypes.join(', '));
  }, [anonymizeTypes]);
  const token = session?.accessToken as string | undefined;
  const refreshToken = (session as any)?.refreshToken as string | undefined;
  const authDisabled = process.env.NEXT_PUBLIC_USE_AUTH === 'false';
  // When auth is disabled, pass an empty string token to satisfy backend schema validation.
  const tokenForApi = token ?? '';
  const refreshTokenForApi = refreshToken ?? '';

  // Once files are sent, the collection they went to becomes the active one.
  const { data: collections = [] } = useQuery(
    ['collection.getAll', { token }],
    { enabled: isOpen && (authDisabled || !!token) }
  );
  const selectCollection = (id: string) => {
    const destination = collections.find((c: { id: string }) => c.id === id);
    if (destination) setActiveCollection(destination as any);
  };

  // Fetch configurations
  const { data: configurations = [] } = useQuery(
    ['document.getConfigurations', { token: tokenForApi }],
    {
      enabled: authDisabled || (status === 'authenticated' && !!token),
    }
  );

  // Get active configuration
  const { data: activeConfig } = useQuery(
    ['document.getActiveConfiguration', { token: tokenForApi }],
    {
      enabled: authDisabled || (status === 'authenticated' && !!token),
    }
  );

  const handleFilesSelected = (files: File[], fileType: UploadFileType) => {
    const extension = fileType === 'json' ? '.json' : '.txt';
    const filteredFiles = files.filter((file) => file.name.endsWith(extension));
    setSelectedFiles(filteredFiles);
    if (fileType === 'json') {
      getEntityTypesFromJson(
        filteredFiles.filter((file) => file.name.endsWith('.json'))
      );
    }
  };
  const getEntityTypesFromJson = async (files: File[]) => {
    setLoadingJsonEntityTypes(true);
    let typesArray: string[] = [];
    let x = 1;
    for (const file of files) {
      console.log(`processing file n. ${x}`);
      try {
        const text = await file.text();
        const jsonFile = JSON.parse(text);
        if (jsonFile.annotation_sets) {
          for (const key of Object.keys(jsonFile.annotation_sets)) {
            if (jsonFile.annotation_sets[key].annotations) {
              const annotationsArray: any[] =
                jsonFile.annotation_sets[key].annotations;
              annotationsArray.forEach((annotation) => {
                if (!typesArray.includes(annotation.type)) {
                  typesArray.push(annotation.type);
                }
              });
            } else {
              continue;
            }
          }
        }
      } catch (err) {
        console.error('error getting entity types', err);
      }
      x += 1;
    }
    console.log('fount entity types from json files', typesArray);
    setJsonEntityTypes(typesArray);
    setLoadingJsonEntityTypes(false);
  };
  const handleRemoveFile = (index: number) => {
    setSelectedFiles((prev) => prev.filter((_, i) => i !== index));
  };

  const handleUploadJSON = async () => {
    if (selectedFiles.length === 0) return;
    if (activeCollection === undefined || activeCollection === null) {
      message.error('No active collection to upload the documents to');
      return;
    }

    try {
      // One job; contents sent in size-bounded requests, see submitUploadFiles.
      const files = selectedFiles;
      await submitUploadFiles({
        collectionId: collectionId || activeCollection.id,
        uploadType: 'json',
        files,
        token: tokenForApi,
        refreshToken: refreshTokenForApi,
        toAnonymize,
        anonymizeTypes: anonymizeTypes.length > 0 ? anonymizeTypes : undefined,
      });
      selectCollection(collectionId || activeCollection.id);

      message.success(
        `Upload started in the background (${files.length} file${
          files.length > 1 ? 's' : ''
        }). You can close this window — progress is tracked automatically.`
      );
      setSelectedFiles([]);
      if (doneUploading) doneUploading();
    } catch (error) {
      message.error(
        error instanceof Error ? error.message : 'Failed to start upload'
      );
    }
  };

  const handleUploadTXT = async () => {
    if (selectedFiles.length === 0) return;

    const destinationId = collectionId || activeCollection?.id;
    if (!destinationId) {
      message.error('No active collection to upload the documents to');
      return;
    }

    try {
      // One job; contents sent in size-bounded requests, see submitUploadFiles.
      const files = selectedFiles;
      await submitUploadFiles({
        collectionId: destinationId,
        uploadType: 'txt',
        files,
        token: tokenForApi,
        refreshToken: refreshTokenForApi,
        configurationId: selectedConfigId || undefined,
        toAnonymize,
        anonymizeTypes: anonymizeTypes.length > 0 ? anonymizeTypes : undefined,
      });
      selectCollection(destinationId);

      message.success(
        `Upload started in the background (${files.length} file${
          files.length > 1 ? 's' : ''
        }). You can close this window — progress is tracked automatically.`
      );
      setSelectedFiles([]);
    } catch (error) {
      message.error(
        error instanceof Error ? error.message : 'Failed to start upload'
      );
    }
  };

  const handleUpload = () => {
    if (activeTab === 'json') {
      handleUploadJSON();
    } else {
      handleUploadTXT();
    }
  };

  const handleClose = () => {
    if (doneUploading) {
      doneUploading();
    }

    // Uploads run in the background on the server, so closing the modal
    // never has to wait for anything — the job keeps going either way.
    setIsOpen(false);
    setSelectedFiles([]);
    setToAnonymize(false);
    setAnonymizeTypes([]);
    setAnonymizeTypesInput('');
  };

  const handleTabChange = (value: string) => {
    setActiveTab(value as 'json' | 'txt');
    setSelectedFiles([]);
  };

  const handleDismissJob = (jobId: string) => {
    dismissJob(jobId, tokenForApi);
  };

  const handleCancelJob = async (jobId: string) => {
    try {
      await cancelJob(jobId, tokenForApi);
    } catch (error) {
      message.error(
        error instanceof Error ? error.message : 'Failed to cancel upload'
      );
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onOpenChange={(v) => {
        if (!v) handleClose();
      }}
      size="3xl"
      scrollBehavior="inside"
      classNames={{
        base: 'rounded-xl bg-background text-foreground',
        header: 'px-8 pb-2 pt-8',
        body: 'px-8 py-4',
        footer: 'px-8 pb-8 pt-4',
      }}
    >
      <ModalContent>
        {() => (
          <>
            <ModalHeader className="flex-col items-start gap-1">
              <h2 className="text-2xl font-semibold leading-tight text-foreground">
                {t('header')}
              </h2>
            </ModalHeader>
            <ModalBody
              onDragEnter={(e) => e.preventDefault()}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => e.preventDefault()}
            >
              <AnonymizeOptions
                toAnonymize={toAnonymize}
                onToAnonymizeChange={setToAnonymize}
                activeTab={activeTab}
                anonymizeTypes={anonymizeTypes}
                onAnonymizeTypesChange={(types) => setAnonymizeTypes(types)}
                anonymizeTypesInput={anonymizeTypesInput}
                onAnonymizeTypesInputChange={setAnonymizeTypesInput}
                jsonEntityTypes={jsonEntityTypes}
                loadingJsonEntityTypes={loadingJsonEntityTypes}
              />

              <Tabs.Root value={activeTab} onValueChange={handleTabChange}>
                <Tabs.List className="mb-4 flex gap-1 rounded-lg bg-secondary p-1">
                  <Tabs.Trigger
                    value="json"
                    className="flex-1 rounded-md px-4 py-2 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground data-[state=active]:bg-background data-[state=active]:text-foreground data-[state=active]:shadow-sm"
                  >
                    {t('tabs.json')}
                  </Tabs.Trigger>
                  <Tabs.Trigger
                    value="txt"
                    className="flex-1 rounded-md px-4 py-2 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground data-[state=active]:bg-background data-[state=active]:text-foreground data-[state=active]:shadow-sm"
                  >
                    {t('tabs.txt')}
                  </Tabs.Trigger>
                </Tabs.List>

                <Tabs.Content
                  value="json"
                  className="data-[state=inactive]:hidden"
                >
                  <JsonUploadTab
                    selectedFiles={selectedFiles}
                    onFiles={handleFilesSelected}
                    onRemoveFile={handleRemoveFile}
                  />
                </Tabs.Content>

                <Tabs.Content
                  value="txt"
                  className="data-[state=inactive]:hidden"
                >
                  <TxtUploadTab
                    selectedFiles={selectedFiles}
                    onFiles={handleFilesSelected}
                    onRemoveFile={handleRemoveFile}
                    configurations={configurations}
                    activeConfig={activeConfig}
                    selectedConfigId={selectedConfigId}
                    onConfigChange={setSelectedConfigId}
                  />
                </Tabs.Content>

                <UploadJobsPanel
                  jobs={jobs}
                  onCancelJob={handleCancelJob}
                  onDismissJob={handleDismissJob}
                />
              </Tabs.Root>
            </ModalBody>
            <ModalFooter className="px-8 pb-8 pt-4">
              <Button
                variant="flat"
                radius="sm"
                className="h-10 bg-secondary px-5 text-sm font-medium text-primary"
                onPress={handleClose}
              >
                {t('buttons.close')}
              </Button>
              {selectedFiles.length > 0 && (
                <Button
                  id="submitUploadButton"
                  color="primary"
                  radius="sm"
                  className="h-10 px-5 text-sm font-medium"
                  onPress={handleUpload}
                  isDisabled={isSubmitting}
                >
                  {isSubmitting
                    ? t('buttons.uploading')
                    : t('buttons.upload', { n: selectedFiles.length })}
                </Button>
              )}
            </ModalFooter>
          </>
        )}
      </ModalContent>
    </Modal>
  );
};

export default UploadDocumentsModal;
