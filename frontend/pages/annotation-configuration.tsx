import React, { useState, useEffect } from 'react';
import { useAtom } from 'jotai';
import { useSession } from 'next-auth/react';
import { useQuery, useMutation } from '@/utils/trpc';
import { useQueryClient } from 'react-query';
import { usePipelinePermissions } from '@/hooks/use-permissions';
import {
  annotationSelectedServicesAtom,
  PipelineStep,
} from '@/atoms/annotationConfig';
import { Card, Button, Input, Spacer } from '@heroui/react';
import Text from '@/components/HtmlText';
import { Modal, Popconfirm, message, Select } from 'antd';
import { GetServerSideProps } from 'next';
import { loadLocale } from '@/translation';
import { useText } from '@/components/TranslationProvider';

type ServiceRecord = {
  _id: string;
  name: string;
  uri: string;
  serviceType: string;
  description?: string;
  disabled?: boolean;
};

export default function AnnotationConfigurationPage(): JSX.Element {
  const t = useText('pipelineConfig');
  const { data: session, status } = useSession();
  const token = (session as any)?.accessToken as string | undefined;

  const queryClient = useQueryClient();

  const { canEdit: canEditPipeline } = usePipelinePermissions();

  // Pipeline steps atom (ordered array)
  const [pipelineSteps, setPipelineSteps] = useAtom(
    annotationSelectedServicesAtom
  );

  // Ensure atom is initialised as an array
  useEffect(() => {
    if (!Array.isArray(pipelineSteps)) {
      setPipelineSteps([]);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const steps: PipelineStep[] = Array.isArray(pipelineSteps)
    ? pipelineSteps
    : [];

  // Fetch available services
  const { data: availableServices = [], isLoading: isServicesLoading } =
    useQuery(['document.getServices', { token: token ?? '' }], {
      enabled: status === 'authenticated' && !!token,
    });

  // Fetch user configurations
  const { data: configurations = [], refetch: refetchConfigurations } =
    useQuery(['document.getConfigurations', { token: token ?? '' }], {
      enabled: status === 'authenticated' && !!token,
    });

  // Mutations
  const createServiceMutation = useMutation(['document.createService']);
  const deleteServiceMutation = useMutation(['document.deleteService']);
  const createConfigurationMutation = useMutation([
    'document.createConfiguration',
  ]);
  const updateConfigurationMutation = useMutation([
    'document.updateConfiguration',
  ]);
  const deleteConfigurationMutation = useMutation([
    'document.deleteConfiguration',
  ]);
  const activateConfigurationMutation = useMutation([
    'document.activateConfiguration',
  ]);

  // ── Service creation form ─────────────────────────────────────────────────
  const [newName, setNewName] = useState('');
  const [newUri, setNewUri] = useState('');
  const [newType, setNewType] = useState('');
  const [creating, setCreating] = useState(false);

  // ── Configuration management ──────────────────────────────────────────────
  const [currentConfigId, setCurrentConfigId] = useState<string | null>(null);
  const [configName, setConfigName] = useState('');
  const [showSaveModal, setShowSaveModal] = useState(false);
  const [setAsActive, setSetAsActive] = useState(false);

  // ── Add-step modal state ──────────────────────────────────────────────────
  const [showAddStepModal, setShowAddStepModal] = useState(false);
  const [addStepMode, setAddStepMode] = useState<'pick' | 'custom'>('pick');
  const [addStepServiceId, setAddStepServiceId] = useState<string | undefined>(
    undefined
  );
  const [addStepCustomName, setAddStepCustomName] = useState('');
  const [addStepCustomUri, setAddStepCustomUri] = useState('');
  const [addStepCustomType, setAddStepCustomType] = useState('');

  // ── Load active configuration on mount ───────────────────────────────────
  useEffect(() => {
    const loadActiveConfig = async () => {
      if (!token) return;
      try {
        const activeConfig = await queryClient.fetchQuery([
          'document.getActiveConfiguration',
          { token },
        ]);
        if (activeConfig) {
          setCurrentConfigId(activeConfig._id);
          setConfigName(activeConfig.name);
          // Prefer steps array; fall back to services Map for legacy configs
          if (
            Array.isArray(activeConfig.steps) &&
            activeConfig.steps.length > 0
          ) {
            setPipelineSteps(activeConfig.steps as PipelineStep[]);
          } else if (activeConfig.services) {
            // Legacy: convert slot-map to steps array
            setPipelineSteps(legacyServicesToSteps(activeConfig.services));
          } else {
            setPipelineSteps([]);
          }
        }
      } catch {
        console.log('No active configuration found');
      }
    };
    if (status === 'authenticated') {
      loadActiveConfig();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status, token]);

  // ── Helpers ───────────────────────────────────────────────────────────────

  const legacyServicesToSteps = (services: any): PipelineStep[] => {
    const LEGACY_SLOTS = [
      'NER',
      'NEL',
      'INDEXER',
      'NILPREDICTION',
      'CLUSTERING',
      'CONSOLIDATION',
    ];
    const result: PipelineStep[] = [];
    for (const slot of LEGACY_SLOTS) {
      const svc =
        services[slot] ||
        (services instanceof Map ? services.get(slot) : undefined);
      if (svc && svc.uri) {
        result.push({
          id: svc.id,
          name: svc.name || slot,
          uri: svc.uri,
          serviceType: svc.serviceType || slot,
        });
      }
    }
    return result;
  };

  const findServiceById = (id?: string): ServiceRecord | undefined =>
    (availableServices as ServiceRecord[]).find(
      (s) => s._id === id || (s as any).id === id
    );

  // ── Service CRUD ──────────────────────────────────────────────────────────

  const handleCreateService = async () => {
    if (!token) {
      message.warning(t('signInRequired'));
      return;
    }
    const name = newName.trim();
    const uri = newUri.trim();
    if (!name || !uri) {
      message.warning(t('nameUriRequired'));
      return;
    }
    setCreating(true);
    try {
      await createServiceMutation.mutateAsync({
        name,
        uri,
        serviceType: newType.trim() || 'OTHER',
        description: '',
        token,
      });
      await queryClient.invalidateQueries(['document.getServices']);
      setNewName('');
      setNewUri('');
      setNewType('');
      message.success(t('serviceCreated'));
    } catch (err: any) {
      message.error(
        t('createServiceFailed', { error: err?.message || String(err) })
      );
    } finally {
      setCreating(false);
    }
  };

  const handleDeleteService = async (serviceId: string) => {
    if (!token) {
      message.warning(t('signInRequired'));
      return;
    }
    try {
      await deleteServiceMutation.mutateAsync({ id: serviceId, token });
      await queryClient.invalidateQueries(['document.getServices']);
      // Remove any pipeline steps that referenced this service
      setPipelineSteps((prev) =>
        (Array.isArray(prev) ? prev : []).filter((s) => s.id !== serviceId)
      );
      message.success(t('serviceDeleted'));
    } catch (err: any) {
      message.error(
        t('deleteServiceFailed', { error: err?.message || String(err) })
      );
    }
  };

  // ── Pipeline step management ──────────────────────────────────────────────

  const handleAddStep = () => {
    setAddStepMode('pick');
    setAddStepServiceId(undefined);
    setAddStepCustomName('');
    setAddStepCustomUri('');
    setAddStepCustomType('');
    setShowAddStepModal(true);
  };

  const confirmAddStep = () => {
    let newStep: PipelineStep | null = null;
    if (addStepMode === 'pick') {
      const svc = findServiceById(addStepServiceId);
      if (!svc) {
        message.warning(t('selectServiceWarning'));
        return;
      }
      newStep = {
        id: svc._id,
        name: svc.name,
        uri: svc.uri,
        serviceType: svc.serviceType,
      };
    } else {
      const uri = addStepCustomUri.trim();
      const name = addStepCustomName.trim();
      if (!uri) {
        message.warning(t('uriRequired'));
        return;
      }
      newStep = {
        name: name || uri,
        uri,
        serviceType: addStepCustomType.trim() || undefined,
      };
    }
    setPipelineSteps((prev) => [
      ...(Array.isArray(prev) ? prev : []),
      newStep!,
    ]);
    setShowAddStepModal(false);
  };

  const handleRemoveStep = (index: number) => {
    setPipelineSteps((prev) => {
      const arr = Array.isArray(prev) ? [...prev] : [];
      arr.splice(index, 1);
      return arr;
    });
  };

  const handleMoveStep = (index: number, direction: 'up' | 'down') => {
    setPipelineSteps((prev) => {
      const arr = Array.isArray(prev) ? [...prev] : [];
      const target = direction === 'up' ? index - 1 : index + 1;
      if (target < 0 || target >= arr.length) return arr;
      [arr[index], arr[target]] = [arr[target], arr[index]];
      return arr;
    });
  };

  // ── Configuration CRUD ────────────────────────────────────────────────────

  const handleLoadConfiguration = (configId: string) => {
    const config = (configurations as any[]).find(
      (c: any) => c._id === configId
    );
    if (!config) return;
    setCurrentConfigId(config._id);
    setConfigName(config.name);
    if (Array.isArray(config.steps) && config.steps.length > 0) {
      setPipelineSteps(config.steps as PipelineStep[]);
    } else if (config.services) {
      setPipelineSteps(legacyServicesToSteps(config.services));
    } else {
      setPipelineSteps([]);
    }
    message.success(t('loaded', { name: config.name }));
  };

  const handleSaveConfiguration = async () => {
    if (!token) {
      message.warning(t('signInRequired'));
      return;
    }
    const name = configName.trim();
    if (!name) {
      message.warning(t('configNameRequired'));
      return;
    }
    try {
      if (currentConfigId) {
        await updateConfigurationMutation.mutateAsync({
          id: currentConfigId,
          name,
          steps: steps,
          token,
        });
        message.success(t('configUpdated'));
      } else {
        const created = await createConfigurationMutation.mutateAsync({
          name,
          steps: steps,
          isActive: true,
          token,
        });
        setCurrentConfigId((created as any)._id);
        message.success(t('configSaved'));
      }
      await refetchConfigurations();
      setShowSaveModal(false);
    } catch (err: any) {
      message.error(t('saveFailed', { error: err?.message || String(err) }));
    }
  };

  const handleCreateNewConfiguration = async () => {
    if (!token) {
      message.warning(t('signInRequired'));
      return;
    }
    const name = configName.trim();
    if (!name) {
      message.warning(t('configNameRequired'));
      return;
    }
    try {
      const created = await createConfigurationMutation.mutateAsync({
        name,
        steps: steps,
        isActive: setAsActive,
        token,
      });
      setCurrentConfigId((created as any)._id);
      setConfigName((created as any).name);
      message.success(t('configCreated'));
      await refetchConfigurations();
      setShowSaveModal(false);
      setSetAsActive(false);
    } catch (err: any) {
      message.error(t('createFailed', { error: err?.message || String(err) }));
    }
  };

  const handleActivateConfiguration = async (configId: string) => {
    if (!token) {
      message.warning(t('signInRequired'));
      return;
    }
    try {
      await activateConfigurationMutation.mutateAsync({ id: configId, token });
      await refetchConfigurations();
      handleLoadConfiguration(configId);
      message.success(t('configActivated'));
    } catch (err: any) {
      message.error(
        t('activateFailed', { error: err?.message || String(err) })
      );
    }
  };

  const handleDeleteConfiguration = async (configId: string) => {
    if (!token) {
      message.warning(t('signInRequired'));
      return;
    }
    try {
      await deleteConfigurationMutation.mutateAsync({ id: configId, token });
      await refetchConfigurations();
      if (currentConfigId === configId) {
        setCurrentConfigId(null);
        setConfigName('');
      }
      message.success(t('configDeleted'));
    } catch (err: any) {
      message.error(t('deleteFailed', { error: err?.message || String(err) }));
    }
  };

  const handleNewConfiguration = () => {
    setCurrentConfigId(null);
    setConfigName('');
    setSetAsActive(false);
    setPipelineSteps([]);
    message.info(t('newStarted'));
  };

  // ── Render ────────────────────────────────────────────────────────────────

  return (
    <div style={{ padding: 24, display: 'flex', justifyContent: 'center' }}>
      <div style={{ width: '100%', maxWidth: 900 }}>
        {/* Header */}
        <header style={{ marginBottom: 16 }}>
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              marginBottom: 12,
            }}
          >
            <Text h3>{t('title')}</Text>
            <div style={{ display: 'flex', gap: 8 }}>
              <Button
                auto
                size="sm"
                onClick={handleNewConfiguration}
                isDisabled={!canEditPipeline}
              >
                {t('new')}
              </Button>
              <Button
                auto
                size="sm"
                color="primary"
                onClick={() => setShowSaveModal(true)}
                isDisabled={!canEditPipeline}
              >
                {currentConfigId ? t('update') : t('saveAs')}
              </Button>
            </div>
          </div>

          {/* Configuration selector */}
          <div style={{ marginBottom: 12 }}>
            <Text
              small
              css={{ color: '$accents7', display: 'block', marginBottom: 6 }}
            >
              {t('loadSaved')}
            </Text>
            <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
              <Select
                placeholder={t('selectConfiguration')}
                style={{ flex: 1, minWidth: 280 }}
                value={currentConfigId ?? undefined}
                onChange={(value) => handleLoadConfiguration(value)}
                options={(configurations as any[]).map((c: any) => ({
                  label: c.name + (c.isActive ? t('activeSuffix') : ''),
                  value: c._id,
                }))}
              />
              {currentConfigId && (
                <>
                  <Button
                    auto
                    size="sm"
                    color="success"
                    isDisabled={
                      !canEditPipeline ||
                      (configurations as any[]).find(
                        (c: any) => c._id === currentConfigId
                      )?.isActive
                    }
                    onClick={() => handleActivateConfiguration(currentConfigId)}
                  >
                    {t('setActive')}
                  </Button>
                  <Popconfirm
                    title={t('confirmDeleteConfig')}
                    onConfirm={() => handleDeleteConfiguration(currentConfigId)}
                    okText={t('yes')}
                    cancelText={t('no')}
                    disabled={!canEditPipeline}
                  >
                    <Button
                      auto
                      size="sm"
                      color="error"
                      isDisabled={!canEditPipeline}
                    >
                      {t('delete')}
                    </Button>
                  </Popconfirm>
                </>
              )}
            </div>
            {currentConfigId &&
              (configurations as any[]).find(
                (c: any) => c._id === currentConfigId
              )?.isActive && (
                <Text
                  small
                  color="success"
                  css={{ marginTop: 6, fontWeight: 'bold' }}
                >
                  {t('currentlyActive')}
                </Text>
              )}
          </div>

          <Text small css={{ color: '$accents7' }}>
            {t('description')}
          </Text>
        </header>

        {/* ── Available services ──────────────────────────────────────────── */}
        <Card variant="bordered" style={{ marginBottom: 15, padding: 15 }}>
          <Text b>{t('registry')}</Text>
          <Text
            small
            css={{ color: '$accents7', display: 'block', margin: '4px 0 12px' }}
          >
            {t('registryHelp')}
          </Text>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: '1fr 1fr 140px',
              gap: 10,
              alignItems: 'end',
              marginBottom: 10,
            }}
          >
            <Input
              clearable
              fullWidth
              label={t('serviceName')}
              placeholder={t('serviceNamePlaceholder')}
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
            />
            <Input
              clearable
              fullWidth
              label="URI"
              placeholder="http://spacyner:80/api/spacyner"
              value={newUri}
              onChange={(e) => setNewUri(e.target.value)}
            />
            <Input
              clearable
              fullWidth
              label={t('typeOptional')}
              placeholder={t('typePlaceholder')}
              value={newType}
              onChange={(e) => setNewType(e.target.value)}
            />
          </div>
          <Button
            onPress={handleCreateService}
            isDisabled={creating || !canEditPipeline}
            size="sm"
          >
            {creating ? t('adding') : t('addService')}
          </Button>

          <Spacer y={0.5} />

          {isServicesLoading ? (
            <Text small>{t('loadingServices')}</Text>
          ) : (availableServices as ServiceRecord[]).length === 0 ? (
            <Text small css={{ color: '$accents6' }}>
              {t('noServices')}
            </Text>
          ) : (
            <div
              style={{
                display: 'flex',
                flexDirection: 'column',
                gap: 6,
                marginTop: 8,
              }}
            >
              {(availableServices as ServiceRecord[]).map((svc) => (
                <div
                  key={svc._id}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 10,
                    padding: '8px 12px',
                    borderRadius: 6,
                    background: 'var(--nextui-colors-accents1)',
                    border: '1px solid var(--nextui-colors-border)',
                  }}
                >
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <Text b small>
                      {svc.name}
                    </Text>
                    {svc.serviceType && (
                      <span
                        style={{
                          marginLeft: 8,
                          padding: '1px 7px',
                          borderRadius: 999,
                          background: '#e0f0ff',
                          color: '#0366d6',
                          fontSize: 11,
                          fontWeight: 600,
                        }}
                      >
                        {svc.serviceType}
                      </span>
                    )}
                    <Text
                      small
                      css={{
                        color: '$accents6',
                        display: 'block',
                        fontFamily: 'monospace',
                      }}
                    >
                      {svc.uri}
                    </Text>
                  </div>
                  <Button
                    auto
                    flat
                    size="xs"
                    color="success"
                    isDisabled={!canEditPipeline}
                    onPress={() => {
                      setPipelineSteps((prev) => [
                        ...(Array.isArray(prev) ? prev : []),
                        {
                          id: svc._id,
                          name: svc.name,
                          uri: svc.uri,
                          serviceType: svc.serviceType,
                        },
                      ]);
                      message.success(t('stepAdded', { name: svc.name }));
                    }}
                  >
                    {t('addToPipeline')}
                  </Button>
                  <Popconfirm
                    title={t('confirmDeleteService', { name: svc.name })}
                    onConfirm={() => handleDeleteService(svc._id)}
                    okText={t('yes')}
                    cancelText={t('no')}
                    disabled={!canEditPipeline}
                  >
                    <Button
                      auto
                      flat
                      size="xs"
                      color="error"
                      isDisabled={!canEditPipeline}
                    >
                      {t('delete')}
                    </Button>
                  </Popconfirm>
                </div>
              ))}
            </div>
          )}
        </Card>

        {/* ── Pipeline steps ──────────────────────────────────────────────── */}
        <Card variant="bordered" style={{ marginBottom: 15, padding: 15 }}>
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              marginBottom: 8,
            }}
          >
            <div>
              <Text b>{t('steps')}</Text>
              <Text small css={{ color: '$accents7', display: 'block' }}>
                {t('stepsHelp')}
              </Text>
            </div>
            <Button
              auto
              size="sm"
              color="primary"
              onPress={handleAddStep}
              isDisabled={!canEditPipeline}
            >
              {t('addStepButton')}
            </Button>
          </div>

          {steps.length === 0 ? (
            <div
              style={{
                padding: '24px 0',
                textAlign: 'center',
                border: '2px dashed var(--nextui-colors-border)',
                borderRadius: 8,
              }}
            >
              <Text css={{ color: '$accents6' }}>{t('noSteps')}</Text>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {steps.map((step, index) => (
                <div
                  key={index}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 10,
                    padding: '10px 14px',
                    borderRadius: 8,
                    border: '1px solid var(--nextui-colors-border)',
                    background: 'var(--nextui-colors-background)',
                  }}
                >
                  {/* Step number badge */}
                  <div
                    style={{
                      minWidth: 28,
                      height: 28,
                      borderRadius: '50%',
                      background: '#0070f3',
                      color: '#fff',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontSize: 13,
                      fontWeight: 700,
                      flexShrink: 0,
                    }}
                  >
                    {index + 1}
                  </div>

                  {/* Step info */}
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 8,
                        flexWrap: 'wrap',
                      }}
                    >
                      <Text b small>
                        {step.name}
                      </Text>
                      {step.serviceType && (
                        <span
                          style={{
                            padding: '1px 7px',
                            borderRadius: 999,
                            background: '#e8f5e9',
                            color: '#388e3c',
                            fontSize: 11,
                            fontWeight: 600,
                          }}
                        >
                          {step.serviceType}
                        </span>
                      )}
                    </div>
                    <Text
                      small
                      css={{ color: '$accents6', fontFamily: 'monospace' }}
                    >
                      {step.uri}
                    </Text>
                  </div>

                  {/* Reorder & remove controls */}
                  <div style={{ display: 'flex', gap: 4, flexShrink: 0 }}>
                    <Button
                      auto
                      flat
                      size="xs"
                      isDisabled={!canEditPipeline || index === 0}
                      onPress={() => handleMoveStep(index, 'up')}
                      title={t('moveUp')}
                    >
                      ↑
                    </Button>
                    <Button
                      auto
                      flat
                      size="xs"
                      isDisabled={
                        !canEditPipeline || index === steps.length - 1
                      }
                      onPress={() => handleMoveStep(index, 'down')}
                      title={t('moveDown')}
                    >
                      ↓
                    </Button>
                    <Button
                      auto
                      flat
                      size="xs"
                      color="error"
                      isDisabled={!canEditPipeline}
                      onPress={() => handleRemoveStep(index)}
                      title={t('removeStep')}
                    >
                      ✕
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>

        {/* ── JSON Preview ────────────────────────────────────────────────── */}
        <Card variant="bordered" style={{ padding: 10 }}>
          <Text b>{t('preview')}</Text>
          <Spacer y={0.3} />
          <div style={{ background: '#dedede', padding: 12, borderRadius: 6 }}>
            <pre style={{ margin: 0, whiteSpace: 'pre-wrap', fontSize: 12 }}>
              {JSON.stringify(steps, null, 2)}
            </pre>
          </div>
        </Card>

        {/* ── Add step modal ──────────────────────────────────────────────── */}
        <Modal
          title={t('addStepTitle')}
          open={showAddStepModal}
          onOk={confirmAddStep}
          onCancel={() => setShowAddStepModal(false)}
          okText={t('add')}
        >
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div style={{ display: 'flex', gap: 8 }}>
              <Button
                auto
                size="sm"
                color={addStepMode === 'pick' ? 'primary' : 'default'}
                onPress={() => setAddStepMode('pick')}
              >
                {t('pickFromRegistry')}
              </Button>
              <Button
                auto
                size="sm"
                color={addStepMode === 'custom' ? 'primary' : 'default'}
                onPress={() => setAddStepMode('custom')}
              >
                {t('enterUri')}
              </Button>
            </div>

            {addStepMode === 'pick' ? (
              <>
                <Text small css={{ color: '$accents7' }}>
                  {t('selectRegistered')}
                </Text>
                <Select
                  placeholder={t('selectService')}
                  style={{ width: '100%' }}
                  value={addStepServiceId}
                  onChange={(v) => setAddStepServiceId(v)}
                  options={(availableServices as ServiceRecord[]).map((s) => ({
                    label: `${s.name}${
                      s.serviceType ? ` (${s.serviceType})` : ''
                    } — ${s.uri}`,
                    value: s._id,
                  }))}
                />
              </>
            ) : (
              <>
                <Text small css={{ color: '$accents7' }}>
                  {t('customDetails')}
                </Text>
                <div
                  style={{ display: 'flex', flexDirection: 'column', gap: 8 }}
                >
                  <input
                    placeholder={t('stepNamePlaceholder')}
                    value={addStepCustomName}
                    onChange={(e) => setAddStepCustomName(e.target.value)}
                    style={{
                      width: '100%',
                      padding: '8px 10px',
                      borderRadius: 6,
                      border: '1px solid rgba(0,0,0,0.15)',
                      boxSizing: 'border-box',
                    }}
                  />
                  <input
                    placeholder={t('stepUriPlaceholder')}
                    value={addStepCustomUri}
                    onChange={(e) => setAddStepCustomUri(e.target.value)}
                    style={{
                      width: '100%',
                      padding: '8px 10px',
                      borderRadius: 6,
                      border: '1px solid rgba(0,0,0,0.15)',
                      boxSizing: 'border-box',
                    }}
                  />
                  <input
                    placeholder={t('stepTypePlaceholder')}
                    value={addStepCustomType}
                    onChange={(e) => setAddStepCustomType(e.target.value)}
                    style={{
                      width: '100%',
                      padding: '8px 10px',
                      borderRadius: 6,
                      border: '1px solid rgba(0,0,0,0.15)',
                      boxSizing: 'border-box',
                    }}
                  />
                </div>
              </>
            )}
          </div>
        </Modal>

        {/* ── Save configuration modal ────────────────────────────────────── */}
        <Modal
          title={currentConfigId ? t('updateConfig') : t('saveConfig')}
          open={showSaveModal}
          onOk={
            currentConfigId
              ? handleSaveConfiguration
              : handleCreateNewConfiguration
          }
          onCancel={() => setShowSaveModal(false)}
          okText={currentConfigId ? t('update') : t('create')}
        >
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <Text>{t('configName')}</Text>
            <Input
              value={configName}
              onChange={(e) => setConfigName(e.target.value)}
              placeholder={t('configNamePlaceholder')}
            />
            {currentConfigId && (
              <Text small color="warning">
                {t('updateNote', {
                  name: (configurations as any[]).find(
                    (c: any) => c._id === currentConfigId
                  )?.name,
                })}
              </Text>
            )}
            {!currentConfigId && (
              <>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <input
                    type="checkbox"
                    id="setAsActive"
                    checked={setAsActive}
                    onChange={(e) => setSetAsActive(e.target.checked)}
                    style={{ cursor: 'pointer' }}
                  />
                  <label
                    htmlFor="setAsActive"
                    style={{ cursor: 'pointer', marginBottom: 0 }}
                  >
                    <Text small>{t('setAsActive')}</Text>
                  </label>
                </div>
                <Text small color="primary">
                  {setAsActive ? t('willBeUsed') : t('saveInactive')}
                </Text>
              </>
            )}
          </div>
        </Modal>
      </div>
    </div>
  );
}

export const getServerSideProps: GetServerSideProps = async () => {
  const localeObj = await loadLocale(process.env.LOCALE, 'eng');

  return {
    props: {
      locale: localeObj,
    },
  };
};
