import { useState } from 'react';
import { Tooltip } from '@heroui/react';
import { Radio, Select } from 'antd';
import { AnimatePresence, motion } from 'framer-motion';
import { Lock } from 'lucide-react';
import { Slider } from '@/components/Slider';
import { ScrollArea } from '@/components/ScrollArea';
import { Checkbox } from '@/components/Checkbox';
import { useText } from '@/components/TranslationProvider';
import type { ChatFormApi, RegisteredField } from './chatOptions';

type DevModePanelProps = {
  isOpen: boolean;
  canDevMode?: boolean;
  isStreaming: boolean;
  form: ChatFormApi;
};

type NumericSettingProps = {
  label: string;
  tooltip: string;
  field: RegisteredField<number | undefined>;
  min: number;
  max: number;
  step: number;
  inputWidthClass: string;
  integer?: boolean;
};

const NumericSetting = ({
  label,
  tooltip,
  field,
  min,
  max,
  step,
  inputWidthClass,
  integer,
}: NumericSettingProps) => {
  const [text, setText] = useState(() => field.value?.toString() ?? '');

  const handleTextChange = (raw: string) => {
    setText(raw);
    const val = integer ? parseInt(raw) : parseFloat(raw);
    if (!isNaN(val) && val >= min && val <= max) {
      field.onChange(val);
    }
  };

  return (
    <div className="flex flex-col gap-3">
      <Tooltip className="w-full" placement="left" content={tooltip}>
        <div className="flex flex-row justify-between w-full">
          <span className="text-sm font-semibold">{label}</span>
          <input
            type="text"
            className={`text-sm ${inputWidthClass} px-1 border rounded`}
            value={text}
            onChange={(e) => handleTextChange(e.target.value)}
          />
        </div>
      </Tooltip>
      <Slider
        onValueChange={(value) => {
          setText(value[0].toString());
          field.onChange(value);
        }}
        value={[field.value ?? min]}
        max={max}
        min={min}
        step={step}
      />
    </div>
  );
};

const DevModePanel = ({
  isOpen,
  canDevMode,
  isStreaming,
  form,
}: DevModePanelProps) => {
  const t = useText('chat');

  const fieldThinkingEffort = form.register('thinking_effort');
  const fieldRetrievalMethod = form.register('retrievalMethod');
  const fieldForceRag = form.register('force_rag');

  const predefinedQuestions =
    typeof process.env.NEXT_PUBLIC_QUESTIONS === 'string'
      ? process.env.NEXT_PUBLIC_QUESTIONS.split('-|').filter(
          (q) => q.trim() !== ''
        )
      : [];

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          initial={{ width: '0px', translateX: '100%' }}
          animate={{ width: '400px', translateX: 0 }}
          exit={{ width: '0px', translateX: '100%' }}
          className="flex-shrink-0 flex flex-col h-full"
          style={{ borderLeft: '1px solid rgba(0,0,0,0.1)' }}
        >
          {!canDevMode ? (
            <div className="flex flex-col items-center justify-center h-full gap-4 p-8">
              <Lock size={48} className="text-slate-300" />
              <div className="text-center">
                <p className="font-semibold text-slate-700 text-sm">
                  {t('devModeNotAllowed')}
                </p>
                <p className="text-sm text-slate-500 mt-1">
                  {t('devModeNotAllowedDescription')}
                </p>
              </div>
            </div>
          ) : (
            <ScrollArea className="h-full p-6">
              <div className="flex flex-col gap-8">
                {predefinedQuestions.length > 0 && (
                  <div className="flex flex-col gap-3">
                    <Tooltip
                      className="w-full"
                      placement="left"
                      content={t('selectPredefinedQuestionTooltip')}
                    >
                      <div className="flex flex-row justify-between w-full">
                        <span className="text-sm font-semibold">
                          {t('predefinedQuestions')}
                        </span>
                      </div>
                    </Tooltip>
                    <div onClick={(e) => e.stopPropagation()}>
                      <Select
                        id="predefined-questions-select"
                        style={{ width: '100%' }}
                        placeholder={t('selectQuestion')}
                        disabled={isStreaming}
                        onClick={(e) => {
                          e.stopPropagation();
                        }}
                        onMouseDown={(e) => {
                          e.stopPropagation();
                          e.preventDefault();
                        }}
                        onChange={(value) => {
                          if (value) {
                            form.setValue({ message: value });
                            // Focus on the input field after selecting a question
                            const inputField = document.querySelector(
                              'input[name="message"]'
                            );
                            if (inputField) {
                              (inputField as HTMLInputElement).focus();
                            }
                          }
                        }}
                        options={predefinedQuestions.map((question) => ({
                          value: question,
                          label: question,
                        }))}
                      />
                    </div>
                  </div>
                )}
                <NumericSetting
                  label={t('temperature')}
                  tooltip={t('temperatureTooltip')}
                  field={form.register('temperature')}
                  min={0}
                  max={1}
                  step={0.1}
                  inputWidthClass="w-16"
                />
                <NumericSetting
                  label={t('maxNewTokens')}
                  tooltip={t('maxNewTokensTooltip')}
                  field={form.register('max_new_tokens')}
                  min={256}
                  max={32768}
                  step={256}
                  inputWidthClass="w-20"
                  integer
                />
                <NumericSetting
                  label={t('topP')}
                  tooltip={t('topPTooltip')}
                  field={form.register('top_p')}
                  min={0}
                  max={1}
                  step={0.1}
                  inputWidthClass="w-16"
                />
                <NumericSetting
                  label={t('topK')}
                  tooltip={t('topKTooltip')}
                  field={form.register('top_k')}
                  min={1}
                  max={100}
                  step={1}
                  inputWidthClass="w-16"
                  integer
                />
                <NumericSetting
                  label={t('frequencyPenalty')}
                  tooltip={t('frequencyPenaltyTooltip')}
                  field={form.register('token_repetition_penalty_max')}
                  min={-2}
                  max={2}
                  step={0.1}
                  inputWidthClass="w-16"
                />
                <div className="flex flex-col gap-3">
                  <Tooltip
                    className="w-full"
                    placement="left"
                    content={t('thinkingEffortTooltip')}
                  >
                    <span className="text-sm font-semibold">
                      {t('thinkingEffort')}
                    </span>
                  </Tooltip>
                  <Radio.Group
                    value={fieldThinkingEffort.value}
                    onChange={(e) =>
                      fieldThinkingEffort.onChange(e.target.value)
                    }
                  >
                    <Radio value="off">{t('thinkingOff')}</Radio>
                    <Radio value="low">{t('thinkingLow')}</Radio>
                    <Radio value="medium">{t('thinkingMedium')}</Radio>
                    <Radio value="high">{t('thinkingHigh')}</Radio>
                  </Radio.Group>
                </div>
                <div className="flex flex-col gap-3">
                  <span className="text-sm font-semibold">
                    {t('retrievalMethod')}
                  </span>
                  <Radio.Group
                    value={fieldRetrievalMethod.value}
                    onChange={(value) => {
                      // Create a new event to avoid reference issues
                      const newValue = value.target.value;
                      fieldRetrievalMethod.onChange(newValue);
                    }}
                  >
                    <Radio value="full">{t('hybridRetrieval')}</Radio>
                    <Radio value="hibrid_no_ner">
                      {t('hybridRetrievalNoNer')}
                    </Radio>
                    <Radio value="dense">{t('dense')}</Radio>
                    <Radio value="full-text">{t('fullText')}</Radio>
                    <Radio value="none">{t('none')}</Radio>
                  </Radio.Group>
                </div>
                <div className="flex flex-col gap-3">
                  <Tooltip
                    className="w-full"
                    placement="left"
                    content={t('forceRagTooltip')}
                  >
                    <div className="flex flex-row items-center gap-2 w-full">
                      <Checkbox
                        id="force-rag"
                        isSelected={Boolean(fieldForceRag.value)}
                        onValueChange={fieldForceRag.onChange}
                        classNames={{
                          label: 'text-sm font-medium leading-none',
                        }}
                      >
                        {t('forceRag')}
                      </Checkbox>
                    </div>
                  </Tooltip>
                </div>
                <div className="flex flex-col gap-3">
                  <Tooltip
                    className="w-full"
                    placement="left"
                    content={t('useMultiAgentTooltip')}
                  >
                    <div className="flex flex-row items-center gap-2 w-full">
                      <Checkbox
                        id="use-multi-agent"
                        isSelected={form.value.mode === 'agent'}
                        onValueChange={(checked) =>
                          form.setValue({
                            mode: checked ? 'agent' : 'standard',
                          })
                        }
                        classNames={{
                          label: 'text-sm font-medium leading-none',
                        }}
                      >
                        {t('useMultiAgentSystem')}
                      </Checkbox>
                    </div>
                  </Tooltip>
                </div>
                <div className="flex flex-col gap-3 flex-grow">
                  <Tooltip
                    className="w-full"
                    placement="left"
                    content={t('systemPromptTooltip')}
                  >
                    <div className="flex flex-row justify-between w-full">
                      <span className="text-sm font-semibold">
                        {t('systemPrompt')}
                      </span>
                    </div>
                  </Tooltip>
                  <div className="flex flex-row items-center border-[1px] border-solid border-slate-200 rounded-md p-1 w-full gap-2 flex-grow">
                    <textarea
                      disabled={isStreaming}
                      className="text-slate-800 resize-none bg-transparent w-full border-none text-sm h-full"
                      spellCheck="false"
                      rows={10}
                      {...form.register('system')}
                    />
                  </div>
                </div>
              </div>
            </ScrollArea>
          )}
        </motion.div>
      )}
    </AnimatePresence>
  );
};

export default DevModePanel;
