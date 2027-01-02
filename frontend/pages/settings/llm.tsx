import { GetServerSideProps } from 'next';
import { getSession, useSession } from 'next-auth/react';
import { useMutation, useQuery } from '@/utils/trpc';
import {
  SettingsToolbarHeading,
  ToolbarLayout,
} from '@/components/ToolbarLayout';
import styled from '@emotion/styled';
import { useAtom } from 'jotai';
import {
  persistedLLMSettingsAtom,
  loadLLMSettingsAtom,
  clearLLMSettingsAtom,
  LLMSettings,
  DEFAULT_SYSTEM_PROMPT,
} from '@/atoms/llmSettings';
import { useEffect, useState } from 'react';
import { Button, Input, Switch, Textarea, Spinner } from '@heroui/react';
import { FiSave } from '@react-icons/all-files/fi/FiSave';
import { FiTrash2 } from '@react-icons/all-files/fi/FiTrash2';
import { FiEye } from '@react-icons/all-files/fi/FiEye';
import { FiEyeOff } from '@react-icons/all-files/fi/FiEyeOff';
import { FiAlertCircle } from '@react-icons/all-files/fi/FiAlertCircle';
import { FiInfo } from '@react-icons/all-files/fi/FiInfo';
import { FiZap } from '@react-icons/all-files/fi/FiZap';
import { FiCheckCircle } from '@react-icons/all-files/fi/FiCheckCircle';
import { FiXCircle } from '@react-icons/all-files/fi/FiXCircle';
import Link from 'next/link';
import { useText } from '@/components/TranslationProvider';
import { useLLMPermissions } from '@/hooks/use-permissions';
import { BaseSelect, Option } from '@/components/BaseSelect';
import { loadLocale } from '@/translation';

const Container = styled.div({
  maxWidth: '800px',
  margin: '0 auto',
  padding: '40px 24px',
});

const Header = styled.div({
  marginBottom: '32px',
});

const Title = styled.h1({
  fontSize: '32px',
  fontWeight: 700,
  marginBottom: '8px',
  color: 'var(--foreground)',
});

const Breadcrumb = styled.div({
  fontSize: '14px',
  color: 'var(--muted-foreground)',
  marginBottom: '16px',

  '& a': {
    color: 'var(--primary)',
    textDecoration: 'none',
    '&:hover': {
      textDecoration: 'underline',
    },
  },
});

const Subtitle = styled.p({
  fontSize: '16px',
  color: 'var(--muted-foreground)',
  lineHeight: '1.6',
});

const FormSection = styled.div({
  marginBottom: '32px',
});

const SectionTitle = styled.h2({
  fontSize: '20px',
  fontWeight: 600,
  marginBottom: '16px',
  color: 'var(--foreground)',
});

const FormGroup = styled.div({
  marginBottom: '24px',
});

const Label = styled.label({
  display: 'block',
  fontSize: '14px',
  fontWeight: 500,
  marginBottom: '8px',
  color: 'var(--foreground)',
});

const HelpText = styled.p({
  fontSize: '13px',
  color: 'var(--muted-foreground)',
  marginTop: '6px',
  lineHeight: '1.5',
});

const ButtonGroup = styled.div({
  display: 'flex',
  gap: '12px',
  marginTop: '32px',
});

const AlertBox = styled.div({
  display: 'flex',
  alignItems: 'flex-start',
  gap: '12px',
  fontSize: '14px',
  color: 'var(--foreground)',
  lineHeight: '1.5',
});

const PlainNote = styled.div({
  display: 'flex',
  alignItems: 'flex-start',
  gap: '12px',
  fontSize: '13px',
  color: 'var(--muted-foreground)',
  lineHeight: '1.5',
});

const InfoBox = styled.div({
  display: 'flex',
  alignItems: 'flex-start',
  gap: '12px',
  padding: '16px',
  borderRadius: '8px',
  backgroundColor: 'var(--secondary)',
  border: '1px solid var(--border)',
  marginBottom: '24px',
  fontSize: '14px',
  color: 'var(--secondary-foreground)',
  lineHeight: '1.5',
});

const PasswordInputWrapper = styled.div({
  position: 'relative',
  display: 'flex',
  alignItems: 'center',
});

const TogglePasswordButton = styled.button({
  position: 'absolute',
  right: '12px',
  background: 'none',
  border: 'none',
  cursor: 'pointer',
  color: 'var(--muted-foreground)',
  padding: '8px',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',

  '&:hover': {
    color: 'var(--foreground)',
  },
});

const TestResultBox = styled.div<{ success: boolean }>(({ success }) => ({
  marginTop: '16px',
  padding: '16px',
  borderRadius: '8px',
  backgroundColor: 'var(--secondary)',
  border: `1px solid ${success ? 'var(--success)' : 'var(--destructive)'}`,
  color: 'var(--foreground)',
  fontSize: '14px',
  lineHeight: '1.6',
}));

const TestResultHeader = styled.div({
  display: 'flex',
  alignItems: 'center',
  gap: '8px',
  marginBottom: '8px',
  fontWeight: 600,
  fontSize: '15px',
});

const TestResultContent = styled.pre({
  marginTop: '8px',
  padding: '12px',
  borderRadius: '6px',
  backgroundColor: 'var(--secondary)',
  fontSize: '13px',
  lineHeight: '1.5',
  whiteSpace: 'pre-wrap',
  wordBreak: 'break-word',
  fontFamily:
    'ui-monospace, SFMono-Regular, "SF Mono", Menlo, Consolas, "Liberation Mono", monospace',
});

const fieldClassNames = {
  inputWrapper:
    'bg-secondary shadow-none data-[hover=true]:bg-secondary group-data-[focus=true]:bg-secondary group-data-[focus-visible=true]:bg-secondary group-data-[focus-visible=true]:ring-2 group-data-[focus-visible=true]:ring-ring',
  input: 'text-foreground placeholder:text-muted-foreground',
  label: 'text-foreground',
};

const CustomSettingsPanel = styled.div({
  padding: '24px',
  borderRadius: '12px',
  border: '1px solid var(--border)',
  backgroundColor: 'var(--card)',
  display: 'flex',
  flexDirection: 'column',
  gap: '20px',
});

const ToggleRow = styled.div({
  display: 'flex',
  alignItems: 'center',
  gap: '12px',
});

const LLMSettingsPage = () => {
  const t = useText('settingsLLM');
  const [settings, setSettings] = useAtom(persistedLLMSettingsAtom);
  const [, loadSettings] = useAtom(loadLLMSettingsAtom);
  const [, clearSettings] = useAtom(clearLLMSettingsAtom);

  const [formData, setFormData] = useState<LLMSettings>({
    baseURL: '',
    apiKey: '',
    model: '',
    useCustomSettings: false,
    enableMessageHistory: true,
    defaultTemperature: 0.7,
    defaultMaxTokens: 8192,
    defaultTopP: 0.95,
    defaultTopK: 40,
    defaultRetrievalMethod: 'full',
    defaultForceRag: false,
    defaultFrequencyPenalty: 1.15,
    defaultSystemPrompt: DEFAULT_SYSTEM_PROMPT,
  });

  const [showApiKey, setShowApiKey] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [isSavingLLM, setIsSavingLLM] = useState(false);
  const [saveLLMSuccess, setSaveLLMSuccess] = useState(false);
  const [isSavingGen, setIsSavingGen] = useState(false);
  const [saveGenSuccess, setSaveGenSuccess] = useState(false);
  const [isTesting, setIsTesting] = useState(false);
  const [testResult, setTestResult] = useState<{
    success: boolean;
    message: string;
    response?: string;
  } | null>(null);
  const { canEdit: canEditLLM } = useLLMPermissions();

  // The endpoint (URL, key, model) is stored on the server and applies to
  // every LLM call in the app; only the generation defaults stay per-browser.
  const { data: session } = useSession();
  const authDisabled = process.env.NEXT_PUBLIC_USE_AUTH === 'false';
  const token = authDisabled
    ? undefined
    : ((session as any)?.accessToken as string | undefined);
  const serverEnabled = authDisabled || Boolean(token);
  const serverSettings = useQuery(['llm.get', { token }], {
    enabled: serverEnabled,
    refetchOnWindowFocus: false,
  });
  const saveEndpoint = useMutation(['llm.save']);
  const clearEndpoint = useMutation(['llm.clear']);
  const pushEndpoint = (d: LLMSettings) =>
    saveEndpoint.mutateAsync({
      token,
      useCustomSettings: d.useCustomSettings,
      baseURL: d.baseURL,
      apiKey: d.apiKey,
      model: d.model,
    });

  // Local string state for numeric fields so users can freely type values
  const [rawTemperature, setRawTemperature] = useState(
    String(formData.defaultTemperature)
  );
  const [rawMaxTokens, setRawMaxTokens] = useState(
    String(formData.defaultMaxTokens)
  );
  const [rawTopP, setRawTopP] = useState(String(formData.defaultTopP));
  const [rawTopK, setRawTopK] = useState(String(formData.defaultTopK));
  const [rawFrequencyPenalty, setRawFrequencyPenalty] = useState(
    String(formData.defaultFrequencyPenalty)
  );

  useEffect(() => {
    const loadStoredSettings = async () => {
      try {
        const stored = await loadSettings();
        const data = stored || settings;
        const mergedData = {
          ...data,
          defaultSystemPrompt:
            data.defaultSystemPrompt || DEFAULT_SYSTEM_PROMPT,
        };
        setFormData(mergedData);
        // Sync raw string state with loaded settings
        setRawTemperature(String(data.defaultTemperature ?? 0.7));
        setRawMaxTokens(String(data.defaultMaxTokens ?? 8192));
        setRawTopP(String(data.defaultTopP ?? 0.95));
        setRawTopK(String(data.defaultTopK ?? 40));
        setRawFrequencyPenalty(String(data.defaultFrequencyPenalty ?? 1.15));
      } catch (error) {
        console.error('Error loading settings:', error);
      } finally {
        setIsLoading(false);
      }
    };

    loadStoredSettings();
  }, []);

  const [serverSynced, setServerSynced] = useState(false);
  useEffect(() => {
    const server = serverSettings.data;
    if (!server || isLoading || serverSynced) return;
    setServerSynced(true);
    const serverEmpty =
      !server.useCustomSettings && !server.baseURL && !server.model;
    if (serverEmpty && formData.useCustomSettings && formData.baseURL) {
      // Endpoint saved by an older version in this browser only: move it to
      // the server so it applies everywhere.
      pushEndpoint(formData).catch((e) =>
        console.warn('Could not migrate LLM settings', e)
      );
      return;
    }
    setFormData((prev) => ({
      ...prev,
      useCustomSettings: server.useCustomSettings,
      baseURL: server.baseURL,
      apiKey: server.apiKey,
      model: server.model,
    }));
  }, [serverSettings.data, isLoading, serverSynced]);

  const handleInputChange = async (
    field: keyof LLMSettings,
    value: string | boolean | number
  ) => {
    const newFormData = {
      ...formData,
      [field]: value,
    };
    setFormData(newFormData);
    setSaveLLMSuccess(false);
    setSaveGenSuccess(false);

    // Auto-save when useCustomSettings toggle is changed
    if (field === 'useCustomSettings') {
      setIsSavingLLM(true);
      try {
        await pushEndpoint(newFormData);
        await setSettings(newFormData);
        setSaveLLMSuccess(true);
        setTimeout(() => setSaveLLMSuccess(false), 3000);
      } catch (error) {
        console.error('Error saving settings:', error);
        alert(t('messages.saveFailed'));
      } finally {
        setIsSavingLLM(false);
      }
    }
  };

  const handleSaveLLM = async () => {
    setIsSavingLLM(true);
    try {
      await pushEndpoint(formData);
      await setSettings(formData);
      setSaveLLMSuccess(true);
      setTimeout(() => setSaveLLMSuccess(false), 3000);
    } catch (error) {
      console.error('Error saving settings:', error);
      alert(t('messages.saveFailed'));
    } finally {
      setIsSavingLLM(false);
    }
  };

  const handleSaveGen = async () => {
    setIsSavingGen(true);
    try {
      await setSettings(formData);
      setSaveGenSuccess(true);
      setTimeout(() => setSaveGenSuccess(false), 3000);
    } catch (error) {
      console.error('Error saving settings:', error);
      alert(t('messages.saveFailed'));
    } finally {
      setIsSavingGen(false);
    }
  };

  const handleClear = async () => {
    if (confirm(t('messages.confirmClear'))) {
      setIsSavingLLM(true);
      try {
        await clearEndpoint.mutateAsync({ token });
        await clearSettings();
        setFormData({
          baseURL: '',
          apiKey: '',
          model: '',
          useCustomSettings: false,
          enableMessageHistory: true,
          defaultTemperature: 0.7,
          defaultMaxTokens: 8192,
          defaultTopP: 0.95,
          defaultTopK: 40,
          defaultRetrievalMethod: 'full',
          defaultForceRag: false,
          defaultFrequencyPenalty: 1.15,
          defaultSystemPrompt: DEFAULT_SYSTEM_PROMPT,
        });
        setSaveLLMSuccess(false);
        setSaveGenSuccess(false);
        // Sync raw string state with cleared defaults
        setRawTemperature('0.7');
        setRawMaxTokens('8192');
        setRawTopP('0.95');
        setRawTopK('40');
        setRawFrequencyPenalty('1.15');
      } catch (error) {
        console.error('Error clearing settings:', error);
        alert(t('messages.clearFailed'));
      } finally {
        setIsSavingLLM(false);
      }
    }
  };

  const handleTest = async () => {
    if (!formData.useCustomSettings) {
      alert(t('messages.enableCustom'));
      return;
    }

    if (!formData.baseURL || !formData.model) {
      alert(t('messages.fillRequired'));
      return;
    }

    setIsTesting(true);
    setTestResult(null);

    try {
      const basePath =
        process.env.NEXT_PUBLIC_BASE_PATH === '/'
          ? ''
          : process.env.NEXT_PUBLIC_BASE_PATH || '';

      const apiMessages = [
        {
          role: 'system',
          content: 'You are a helpful assistant. Please respond briefly.',
        },
        {
          role: 'user',
          content:
            'Hello! Please respond with a brief greeting to confirm you are working.',
        },
      ];

      const response = await fetch(`${basePath}/api/generate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          messages: apiMessages,
          model: formData.model,
          max_tokens: 100,
          temperature: 0.7,
          // Try the values in the form even if they are not saved yet.
          customSettings: { ...formData, endpointTest: true },
        }),
      });

      if (!response.ok) {
        const errorText = await response.text();
        throw new Error(errorText || response.statusText);
      }

      const reader = response.body?.getReader();
      if (!reader) throw new Error('No response body');

      const decoder = new TextDecoder();
      let fullResponse = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        fullResponse += decoder.decode(value, { stream: true });
      }

      setTestResult({
        success: true,
        message: t('test.success'),
        response: fullResponse,
      });
    } catch (error) {
      setTestResult({
        success: false,
        message: t('messages.testFailed', {
          error:
            error instanceof Error ? error.message : 'Unknown error occurred',
        }),
      });
    } finally {
      setIsTesting(false);
    }
  };

  if (isLoading) {
    return (
      <ToolbarLayout toolbarLeft={<SettingsToolbarHeading />}>
        <Container>
          <Spinner size="lg" />
        </Container>
      </ToolbarLayout>
    );
  }

  return (
    <ToolbarLayout toolbarLeft={<SettingsToolbarHeading />}>
      <Container>
        <Header>
          <Breadcrumb>
            <Link href="/settings">Settings</Link> / LLM Configuration
          </Breadcrumb>
          <Title>LLM Configuration</Title>
          <Subtitle>
            Configure custom LLM API settings. When enabled, DAVE will use your
            custom configuration instead of the default settings. All sensitive
            data is encrypted before being stored in your browser.
          </Subtitle>
        </Header>

        <InfoBox>
          <FiInfo
            size={20}
            style={{ flexShrink: 0, color: 'var(--primary)' }}
          />
          <div>
            <strong>Encryption & Security:</strong> Your API key and other
            settings are encrypted using AES-GCM encryption before being stored
            in your browser&apos;s local storage. The encryption uses a
            device-specific key, meaning your settings are tied to this browser
            and device.
          </div>
        </InfoBox>

        <FormSection>
          <FormGroup>
            <ToggleRow>
              <Switch
                isSelected={formData.useCustomSettings}
                onValueChange={(v) => handleInputChange('useCustomSettings', v)}
                color="primary"
              />
              <div>
                <Label style={{ marginBottom: '4px' }}>
                  Use Custom LLM Settings
                </Label>
                <HelpText style={{ marginTop: 0 }}>
                  Enable this to use your custom API configuration. When
                  disabled, the system will use default environment settings.
                </HelpText>
              </div>
            </ToggleRow>
          </FormGroup>

          {formData.useCustomSettings && (
            <CustomSettingsPanel>
              <AlertBox>
                <FiAlertCircle
                  size={20}
                  style={{ flexShrink: 0, color: 'var(--destructive)' }}
                />
                <div>
                  <strong>Important:</strong> Make sure your API endpoint is
                  OpenAI-compatible (supports the same API format). This works
                  with OpenAI, Azure OpenAI, local models via
                  text-generation-webui, LM Studio, Ollama with
                  openai-compatible endpoints, and similar services.
                </div>
              </AlertBox>

              <FormGroup style={{ marginBottom: 0 }}>
                <Label htmlFor="baseURL">API Base URL</Label>
                <Input
                  classNames={fieldClassNames}
                  id="baseURL"
                  placeholder="https://api.openai.com/v1"
                  value={formData.baseURL}
                  onChange={(e) => handleInputChange('baseURL', e.target.value)}
                  isDisabled={!formData.useCustomSettings}
                  className="w-full"
                />
                <HelpText>
                  The base URL for your LLM API endpoint. Examples:
                  <br />• OpenAI: <code>https://api.openai.com/v1</code>
                  <br />• Local server: <code>http://localhost:8000/v1</code>
                  <br />• Azure OpenAI:{' '}
                  <code>
                    https://your-resource.openai.azure.com/openai/deployments/your-deployment
                  </code>
                </HelpText>
              </FormGroup>

              <FormGroup style={{ marginBottom: 0 }}>
                <Label htmlFor="apiKey">API Key</Label>
                <PasswordInputWrapper>
                  <Input
                    classNames={fieldClassNames}
                    id="apiKey"
                    type={showApiKey ? 'text' : 'password'}
                    placeholder="sk-..."
                    value={formData.apiKey}
                    onChange={(e) =>
                      handleInputChange('apiKey', e.target.value)
                    }
                    isDisabled={!formData.useCustomSettings}
                    className="w-full"
                  />
                  <TogglePasswordButton
                    type="button"
                    onClick={() => setShowApiKey(!showApiKey)}
                    disabled={!formData.useCustomSettings}
                  >
                    {showApiKey ? <FiEyeOff size={18} /> : <FiEye size={18} />}
                  </TogglePasswordButton>
                </PasswordInputWrapper>
                <HelpText>
                  Your API key for authentication. This will be encrypted before
                  storage. For local models that don&apos;t require
                  authentication, you can use any placeholder value.
                </HelpText>
              </FormGroup>

              <FormGroup style={{ marginBottom: 0 }}>
                <Label htmlFor="model">Model Name</Label>
                <Input
                  classNames={fieldClassNames}
                  id="model"
                  placeholder="gpt-4, phi4-mini, llama-3.1, etc."
                  value={formData.model}
                  onChange={(e) => handleInputChange('model', e.target.value)}
                  isDisabled={!formData.useCustomSettings}
                  className="w-full"
                />
                <HelpText>
                  The model identifier to use. This depends on your API
                  provider:
                  <br />• OpenAI: <code>gpt-4</code>, <code>gpt-3.5-turbo</code>
                  <br />• Local models: <code>phi4-mini</code>,{' '}
                  <code>llama-3.1-8b</code>, etc.
                  <br />
                  Check your API provider&apos;s documentation for available
                  models.
                </HelpText>
              </FormGroup>

              <FormGroup style={{ marginBottom: 0 }}>
                <Button
                  color="secondary"
                  onPress={handleTest}
                  isDisabled={isTesting || !formData.baseURL || !formData.model}
                  className="w-full"
                >
                  {isTesting ? (
                    <>
                      <Spinner size="sm" className="text-primary-foreground" />{' '}
                      Testing Connection...
                    </>
                  ) : (
                    <>
                      <FiZap size={16} /> Test Connection
                    </>
                  )}
                </Button>

                {testResult && (
                  <TestResultBox success={testResult.success}>
                    <TestResultHeader>
                      {testResult.success ? (
                        <>
                          <FiCheckCircle size={20} color="var(--success)" />
                          <span style={{ color: 'var(--success)' }}>
                            Success
                          </span>
                        </>
                      ) : (
                        <>
                          <FiXCircle size={20} color="var(--destructive)" />
                          <span style={{ color: 'var(--destructive)' }}>
                            Failed
                          </span>
                        </>
                      )}
                    </TestResultHeader>
                    <div
                      style={{
                        color: 'var(--foreground)',
                      }}
                    >
                      {testResult.message}
                    </div>
                    {testResult.response && (
                      <div>
                        <strong
                          style={{
                            color: 'var(--foreground)',
                          }}
                        >
                          Response:
                        </strong>
                        <TestResultContent>
                          {testResult.response}
                        </TestResultContent>
                      </div>
                    )}
                  </TestResultBox>
                )}
              </FormGroup>

              <PlainNote>
                <div>
                  <strong>Pro Tip:</strong> Use the &quot;Test Connection&quot;
                  button above to verify your configuration before saving. This
                  sends a simple test message to ensure your API URL, key, and
                  model are all working correctly. You can always clear settings
                  to revert to defaults if needed.
                </div>
              </PlainNote>

              <ButtonGroup
                style={{
                  marginTop: 0,
                  justifyContent: 'flex-end',
                  alignItems: 'center',
                }}
              >
                {saveLLMSuccess && (
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      color: 'var(--success)',
                      fontWeight: 500,
                      marginRight: 'auto',
                    }}
                  >
                    <FiCheckCircle size={16} style={{ marginRight: '8px' }} />{' '}
                    LLM settings saved successfully!
                  </div>
                )}

                <Button
                  type="button"
                  color="danger"
                  onPress={handleClear}
                  isDisabled={isSavingLLM}
                >
                  Clear LLM Settings
                </Button>

                <Button
                  type="button"
                  color="primary"
                  onPress={handleSaveLLM}
                  isDisabled={isSavingLLM || !formData.useCustomSettings}
                >
                  {isSavingLLM ? (
                    <Spinner size="sm" className="text-primary-foreground" />
                  ) : (
                    'Save LLM Settings'
                  )}
                </Button>
              </ButtonGroup>
            </CustomSettingsPanel>
          )}
        </FormSection>

        <FormSection style={{ marginTop: '32px' }}>
          <SectionTitle>
            {t('generationDefaults.title') || 'Generation Defaults'}
          </SectionTitle>
          <HelpText style={{ marginBottom: '24px' }}>
            {t('generationDefaults.description') ||
              'Set default values for text generation parameters. These will be used as initial values when starting a new chat.'}
          </HelpText>

          <FormGroup>
            <Label htmlFor="defaultSystemPrompt">
              {t('generationDefaults.systemPrompt') || 'Default System Prompt'}
            </Label>
            <HelpText style={{ marginTop: 0, marginBottom: '12px' }}>
              {t('generationDefaults.systemPromptHelp') ||
                'The system prompt sent to the LLM. Use {{CONTEXT}} and {{QUESTION}} as placeholders. Leave empty to use the built-in default.'}
            </HelpText>
            <Textarea
              classNames={fieldClassNames}
              id="defaultSystemPrompt"
              minRows={6}
              maxRows={20}
              placeholder={DEFAULT_SYSTEM_PROMPT}
              value={formData.defaultSystemPrompt}
              onChange={(e) =>
                handleInputChange('defaultSystemPrompt', e.target.value)
              }
              isDisabled={!canEditLLM}
              className="w-full"
            />
          </FormGroup>

          <FormGroup>
            <Label htmlFor="defaultTemperature">
              {t('generationDefaults.temperature') || 'Temperature'}
            </Label>
            <HelpText style={{ marginTop: 0, marginBottom: '12px' }}>
              {t('generationDefaults.temperatureHelp') ||
                'Controls randomness. Lower values make output more focused and deterministic (0.0-2.0). Default: 0.7'}
            </HelpText>
            <Input
              classNames={fieldClassNames}
              id="defaultTemperature"
              type="number"
              step="0.1"
              min="0"
              max="2"
              placeholder="0.7"
              value={rawTemperature}
              onChange={(e) => {
                setRawTemperature(e.target.value);
                const parsed = parseFloat(e.target.value);
                if (!isNaN(parsed)) {
                  handleInputChange('defaultTemperature', parsed);
                }
              }}
              onBlur={() => {
                const parsed = parseFloat(rawTemperature);
                if (isNaN(parsed) || rawTemperature.trim() === '') {
                  const fallback = formData.defaultTemperature ?? 0.7;
                  setRawTemperature(String(fallback));
                } else {
                  const clamped = Math.min(2, Math.max(0, parsed));
                  setRawTemperature(String(clamped));
                  handleInputChange('defaultTemperature', clamped);
                }
              }}
              isDisabled={!canEditLLM}
              className="w-full"
            />
          </FormGroup>

          <FormGroup>
            <Label htmlFor="defaultMaxTokens">
              {t('generationDefaults.maxTokens') || 'Max Tokens'}
            </Label>
            <HelpText style={{ marginTop: 0, marginBottom: '12px' }}>
              {t('generationDefaults.maxTokensHelp') ||
                'Maximum length of generated text (256-131072). Default: 8192'}
            </HelpText>
            <Input
              classNames={fieldClassNames}
              id="defaultMaxTokens"
              type="number"
              step="256"
              min="256"
              max="131072"
              placeholder="8192"
              value={rawMaxTokens}
              onChange={(e) => {
                setRawMaxTokens(e.target.value);
                const parsed = parseInt(e.target.value);
                if (!isNaN(parsed)) {
                  handleInputChange('defaultMaxTokens', parsed);
                }
              }}
              onBlur={() => {
                const parsed = parseInt(rawMaxTokens);
                if (isNaN(parsed) || rawMaxTokens.trim() === '') {
                  const fallback = formData.defaultMaxTokens ?? 8192;
                  setRawMaxTokens(String(fallback));
                } else {
                  const clamped = Math.min(131072, Math.max(256, parsed));
                  setRawMaxTokens(String(clamped));
                  handleInputChange('defaultMaxTokens', clamped);
                }
              }}
              isDisabled={!canEditLLM}
              className="w-full"
            />
          </FormGroup>

          <FormGroup>
            <Label htmlFor="defaultTopP">
              {t('generationDefaults.topP') || 'Top P'}
            </Label>
            <HelpText style={{ marginTop: 0, marginBottom: '12px' }}>
              {t('generationDefaults.topPHelp') ||
                'Nucleus sampling threshold (0.0-1.0). Default: 0.95'}
            </HelpText>
            <Input
              classNames={fieldClassNames}
              id="defaultTopP"
              type="number"
              step="0.05"
              min="0"
              max="1"
              placeholder="0.95"
              value={rawTopP}
              onChange={(e) => {
                setRawTopP(e.target.value);
                const parsed = parseFloat(e.target.value);
                if (!isNaN(parsed)) {
                  handleInputChange('defaultTopP', parsed);
                }
              }}
              onBlur={() => {
                const parsed = parseFloat(rawTopP);
                if (isNaN(parsed) || rawTopP.trim() === '') {
                  const fallback = formData.defaultTopP ?? 0.95;
                  setRawTopP(String(fallback));
                } else {
                  const clamped = Math.min(1, Math.max(0, parsed));
                  setRawTopP(String(clamped));
                  handleInputChange('defaultTopP', clamped);
                }
              }}
              isDisabled={!canEditLLM}
              className="w-full"
            />
          </FormGroup>

          <FormGroup>
            <Label htmlFor="defaultTopK">
              {t('generationDefaults.topK') || 'Top K'}
            </Label>
            <HelpText style={{ marginTop: 0, marginBottom: '12px' }}>
              {t('generationDefaults.topKHelp') ||
                'Limits token selection to top K choices (1-100). Default: 40'}
            </HelpText>
            <Input
              classNames={fieldClassNames}
              id="defaultTopK"
              type="number"
              step="1"
              min="1"
              max="100"
              placeholder="40"
              value={rawTopK}
              onChange={(e) => {
                setRawTopK(e.target.value);
                const parsed = parseInt(e.target.value);
                if (!isNaN(parsed)) {
                  handleInputChange('defaultTopK', parsed);
                }
              }}
              onBlur={() => {
                const parsed = parseInt(rawTopK);
                if (isNaN(parsed) || rawTopK.trim() === '') {
                  const fallback = formData.defaultTopK ?? 40;
                  setRawTopK(String(fallback));
                } else {
                  const clamped = Math.min(100, Math.max(1, parsed));
                  setRawTopK(String(clamped));
                  handleInputChange('defaultTopK', clamped);
                }
              }}
              isDisabled={!canEditLLM}
              className="w-full"
            />
          </FormGroup>

          <FormGroup>
            <Label htmlFor="defaultFrequencyPenalty">
              {t('generationDefaults.frequencyPenalty') || 'Frequency Penalty'}
            </Label>
            <HelpText style={{ marginTop: 0, marginBottom: '12px' }}>
              {t('generationDefaults.frequencyPenaltyHelp') ||
                'Penalizes token repetition (1.0-2.0). Higher values reduce repetition. Default: 1.15'}
            </HelpText>
            <Input
              classNames={fieldClassNames}
              id="defaultFrequencyPenalty"
              type="number"
              step="0.05"
              min="1"
              max="2"
              placeholder="1.15"
              value={rawFrequencyPenalty}
              onChange={(e) => {
                setRawFrequencyPenalty(e.target.value);
                const parsed = parseFloat(e.target.value);
                if (!isNaN(parsed)) {
                  handleInputChange('defaultFrequencyPenalty', parsed);
                }
              }}
              onBlur={() => {
                const parsed = parseFloat(rawFrequencyPenalty);
                if (isNaN(parsed) || rawFrequencyPenalty.trim() === '') {
                  const fallback = formData.defaultFrequencyPenalty ?? 1.15;
                  setRawFrequencyPenalty(String(fallback));
                } else {
                  const clamped = Math.min(2, Math.max(1, parsed));
                  setRawFrequencyPenalty(String(clamped));
                  handleInputChange('defaultFrequencyPenalty', clamped);
                }
              }}
              isDisabled={!canEditLLM}
              className="w-full"
            />
          </FormGroup>

          <FormGroup>
            <Label htmlFor="defaultRetrievalMethod">
              {t('generationDefaults.retrievalMethod') || 'Retrieval method'}
            </Label>
            <HelpText style={{ marginTop: 0, marginBottom: '12px' }}>
              {t('generationDefaults.retrievalMethodHelp') ||
                'Default retrieval method for Standard mode. Agentic and Deep Research pick their own retrieval strategy.'}
            </HelpText>
            <BaseSelect
              value={formData.defaultRetrievalMethod ?? 'full'}
              onChange={(_, value) =>
                handleInputChange('defaultRetrievalMethod', value as string)
              }
              inputProps={{ disabled: !canEditLLM }}
              isSearchable={false}
            >
              <Option value="full" label="Hybrid Retrieval">
                Hybrid Retrieval
              </Option>
              <Option value="hibrid_no_ner" label="Hybrid Retrieval No NER">
                Hybrid Retrieval No NER
              </Option>
              <Option value="dense" label="Dense">
                Dense
              </Option>
              <Option value="full-text" label="Full text">
                Full text
              </Option>
              <Option value="none" label="None">
                None
              </Option>
            </BaseSelect>
          </FormGroup>

          <FormGroup>
            <ToggleRow>
              <Switch
                isSelected={formData.defaultForceRag ?? false}
                onValueChange={(v) => handleInputChange('defaultForceRag', v)}
                color="primary"
                isDisabled={!canEditLLM}
              />
              <div>
                <Label style={{ marginBottom: '4px' }}>
                  {t('generationDefaults.forceRag') || 'Force RAG'}
                </Label>
                <HelpText style={{ marginTop: 0 }}>
                  {t('generationDefaults.forceRagHelp') ||
                    'Forces retrieval even when regular search would be sufficient. Applies to Standard mode only.'}
                </HelpText>
              </div>
            </ToggleRow>
          </FormGroup>

          <FormGroup>
            <ToggleRow>
              <Switch
                isSelected={formData.enableMessageHistory}
                onValueChange={async (v) => {
                  handleInputChange('enableMessageHistory', v);
                  const newSettings = {
                    ...formData,
                    enableMessageHistory: v,
                  };
                  await setSettings(newSettings);
                }}
                color="primary"
                isDisabled={!canEditLLM}
              />
              <div>
                <Label style={{ marginBottom: '4px' }}>
                  {t('form.enableMessageHistory.label')}
                </Label>
                <HelpText style={{ marginTop: 0 }}>
                  {t('form.enableMessageHistory.help')}
                </HelpText>
              </div>
            </ToggleRow>
          </FormGroup>

          <ButtonGroup style={{ justifyContent: 'flex-end' }}>
            <Button
              color="secondary"
              isDisabled={!canEditLLM}
              onPress={() => {
                setFormData({
                  ...formData,
                  defaultTemperature: 0.7,
                  defaultMaxTokens: 8192,
                  defaultTopP: 0.95,
                  defaultTopK: 40,
                  defaultRetrievalMethod: 'full',
                  defaultForceRag: false,
                  defaultFrequencyPenalty: 1.15,
                  defaultSystemPrompt: DEFAULT_SYSTEM_PROMPT,
                });
                setRawTemperature('0.7');
                setRawMaxTokens('8192');
                setRawTopP('0.95');
                setRawTopK('40');
                setRawFrequencyPenalty('1.15');
              }}
            >
              {t('generationDefaults.resetToDefaults') || 'Reset to Defaults'}
            </Button>
            <Button
              color="primary"
              onPress={handleSaveGen}
              isDisabled={isSavingGen || !canEditLLM}
            >
              {isSavingGen ? (
                <>
                  <Spinner size="sm" className="text-primary-foreground" />{' '}
                  {t('buttons.saving')}
                </>
              ) : (
                t('buttons.save') || 'Save Generation Defaults'
              )}
            </Button>
          </ButtonGroup>

          {saveGenSuccess && (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                color: 'var(--success)',
                fontWeight: 600,
                marginTop: '16px',
              }}
            >
              <FiCheckCircle style={{ marginRight: '8px' }} />
              {t('buttons.success') ||
                'Generation defaults saved successfully!'}
            </div>
          )}
        </FormSection>
      </Container>
    </ToolbarLayout>
  );
};

export default LLMSettingsPage;

export const getServerSideProps: GetServerSideProps = async (context) => {
  if (process.env.USE_AUTH !== 'false') {
    const session = await getSession(context);

    if (!session) {
      return {
        redirect: {
          destination: '/sign-in',
          permanent: false,
        },
      };
    }
  }

  const localeObj = await loadLocale(process.env.LOCALE);

  return {
    props: {
      locale: localeObj,
    },
  };
};
