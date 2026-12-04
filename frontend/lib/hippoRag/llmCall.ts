// One chat completion for the graph build (OpenIE and cleanup), always
// streamed.
//
// Why streamed: a reasoning model can think for minutes before writing its
// answer, and a non-streamed response sends nothing until it is complete.
// Proxies in front of the LLM (Cloudflare tunnels cut a response after ~100 s
// without data, nginx's default proxy_read_timeout is 60 s) then drop the
// connection, the server cancels the generation, and the SDK silently retries
// the same work. Streaming keeps bytes flowing, so long calls finish.

import { getLlmClient } from '../llmConfig';
import { thinkingParams } from '../llmParams';

export type LlmAnswer = {
  content: string;
  /** 'stop', 'length' (cut by max_tokens), ... ; undefined if never sent. */
  finishReason?: string;
  completionTokens: number;
};

export async function hippoComplete(
  system: string,
  user: string,
  maxTokens: number,
  signal?: AbortSignal
): Promise<LlmAnswer> {
  const { client, model } = await getLlmClient();
  const stream: any = await client.chat.completions.create(
    {
      model,
      temperature: 0, // extraction/verification should be repeatable
      max_tokens: maxTokens,
      messages: [
        { role: 'system', content: system },
        { role: 'user', content: user },
      ],
      stream: true,
      // Usage arrives in the last chunk; servers that reject this field get it
      // dropped by healClient.
      stream_options: { include_usage: true },
      // No reasoning: it only adds latency (models that ignore this are
      // covered by hippoConfig.reasoningTokens).
      ...(thinkingParams('off') as any),
    } as any,
    { signal } // aborting cancels the request in flight (Stop button)
  );

  let content = '';
  let finishReason: string | undefined;
  let completionTokens = 0;
  let reasoningChars = 0;
  for await (const chunk of stream) {
    const choice = chunk.choices?.[0];
    const delta = choice?.delta ?? {};
    if (typeof delta.content === 'string') content += delta.content;
    // Reasoning text is not used, only counted for the token estimate below.
    const reasoning = delta.reasoning_content ?? delta.reasoning;
    if (typeof reasoning === 'string') reasoningChars += reasoning.length;
    if (choice?.finish_reason) finishReason = choice.finish_reason;
    if (chunk.usage?.completion_tokens) completionTokens = chunk.usage.completion_tokens;
  }
  // Servers that send no usage: rough estimate (~4 characters per token).
  if (!completionTokens) completionTokens = Math.round((content.length + reasoningChars) / 4);
  return { content, finishReason, completionTokens };
}
