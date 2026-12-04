import { NextApiRequest, NextApiResponse } from 'next';
import OpenAI from 'openai';
import { healClient } from '@/lib/llmCompat';
import { getLlmConfig } from '@/lib/llmConfig';
import { executeMultiAgent } from '@/lib/multiAgent';
import { executeDeepResearch } from '@/lib/deepResearch';
import { executeToolAgent } from '@/lib/toolAgent';
import { executeAuto } from '@/lib/chatRouter';
import { executeLlac } from '@/lib/llacChat';
import { parseChatMode } from '@/lib/chatMode';
import { withScopeRule } from '@/lib/chatScope';

/**
 * Server-side proxy for text generation using OpenAI-compatible API
 * This endpoint uses the OpenAI library to communicate with a local
 * OpenAI-compatible server with proper streaming support
 *
 * Supports custom LLM settings passed via request body
 */
const handler = async (req: NextApiRequest, res: NextApiResponse) => {
  if (req.method !== 'POST') {
    res.status(405).json({ message: 'Method Not Allowed' });
    return;
  }


  try {
    // Set appropriate headers for streaming
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no'); // Prevents proxy buffering
    res.setHeader('Transfer-Encoding', 'chunked');

    // Extract parameters from request body
    const {
      messages,
      prompt,
      max_tokens: maxTokensParam,
      max_new_tokens, // sent by the chat UI
      thinking_effort, // 'off' | 'low' | 'medium' | 'high'
      temperature = 0.7,
      top_p = 0.9,
      model,
      mode: modeParam, // a ChatMode (lib/chatMode.ts)
      useMultiAgent = false, // legacy flag, same as mode 'agent'
      customSettings, // Custom LLM settings from frontend
      collectionId, // Collection to restrict retrieval to
      filterIds, // Document IDs to restrict retrieval to
      thinking, // 'off' | 'low' | 'medium' | 'high' (chat's thinking select)
      tool_protocol, // tool agent: 'auto' | 'native' | 'json' (overrides AGENT_TOOL_PROTOCOL)
      ...otherParams
    } = req.body;

    const max_tokens = max_new_tokens ?? maxTokensParam ?? 8192;

    // The endpoint, key and model come from the app-wide settings (Settings >
    // LLM, falling back to the environment) - see lib/llmConfig.ts. The only
    // client-supplied override is the settings page's "Test connection",
    // which has to try values that are not saved yet.
    const llmConfig = await getLlmConfig();
    let baseURL = llmConfig.baseURL;
    let apiKey = llmConfig.apiKey;
    let modelToUse = llmConfig.model;
    if (customSettings?.endpointTest === true) {
      baseURL = customSettings.baseURL || baseURL;
      apiKey = customSettings.apiKey || apiKey;
      modelToUse = customSettings.model || modelToUse;
    }

    // Initialize OpenAI client with configured settings. Self-healing: a
    // parameter the server rejects (e.g. chat_template_kwargs on Azure) is
    // dropped and the request retried, see lib/llmCompat.ts.
    const openai = healClient(
      new OpenAI({
        baseURL: baseURL,
        apiKey: apiKey,
      })
    );
    let rawMessages = messages;
    if (!rawMessages && prompt) {
      rawMessages = [
        {
          role: 'user',
          content: prompt,
        },
      ];
    }
    if (!rawMessages || rawMessages.length === 0) {
      throw new Error('No messages or prompt provided');
    }

    // Clean and normalize messages
    const chatMessages = rawMessages
      .map((msg: any) => ({
        role: msg.role,
        // Handle both 'content' and 'usrMessage' fields
        content: msg.content || msg.usrMessage || '',
      }))
      .filter((msg: any) => {
        // Filter out messages with empty content or invalid roles
        return (
          msg.content &&
          msg.content.trim() !== '' &&
          (msg.role === 'user' ||
            msg.role === 'assistant' ||
            msg.role === 'system')
        );
      });

    if (chatMessages.length === 0) {
      throw new Error('No valid messages after filtering');
    }

    const mode = parseChatMode(modeParam, useMultiAgent);
    const streamToClient = (chunk: string) => {
      res.write(chunk);
      // Force immediate sending of the chunk without buffering
      if (typeof (res as any).flush === 'function') {
        (res as any).flush();
      }
    };
    // collectionId may arrive as a full collection object or a plain string
    const resolvedCollectionId =
      typeof collectionId === 'string'
        ? collectionId
        : collectionId?.id ?? undefined;

    // Stop server-side runs when the client goes away before the response ends
    // (deep research checks it between phases; auto passes it on to it).
    const abort = new AbortController();
    res.on('close', () => {
      if (!res.writableEnded) abort.abort();
    });
    const serverSideOptions = {
      baseURL,
      apiKey,
      model: modelToUse,
      temperature,
      max_tokens,
      indexName: process.env.ELASTIC_INDEX,
      collectionId: resolvedCollectionId,
      filterIds: Array.isArray(filterIds) ? filterIds : undefined,
    };

    if (mode === 'llac') {
      console.log('[API] Forwarding the question to LLAC');
      await executeLlac(
        chatMessages,
        { signal: abort.signal, llm: { baseURL, apiKey, model: modelToUse } },
        streamToClient
      );
      res.end();
    } else if (mode === 'auto') {
      console.log('[API] Using auto mode (router)');
      await executeAuto(chatMessages, { ...serverSideOptions, signal: abort.signal }, streamToClient);
      res.end();
    } else if (mode === 'tools') {
      console.log('[API] Using the tool agent');
      await executeToolAgent(
        chatMessages,
        { ...serverSideOptions, protocol: tool_protocol },
        streamToClient
      );
      res.end();
    } else if (mode === 'deep') {
      console.log('[API] Using Deep Research');

      await executeDeepResearch(
        chatMessages,
        {
          baseURL: baseURL,
          apiKey: apiKey,
          model: modelToUse,
          temperature: temperature,
          max_tokens: max_tokens,
          indexName: process.env.ELASTIC_INDEX,
          collectionId: resolvedCollectionId,
          filterIds: Array.isArray(filterIds) ? filterIds : undefined,
          signal: abort.signal,
        },
        streamToClient
      );
      res.end();
    } else if (mode === 'agent') {
      console.log('[API] Using Multi-Agent System');

      // Execute multi-agent system with streaming
      await executeMultiAgent(
        chatMessages,
        {
          baseURL: baseURL,
          apiKey: apiKey,
          model: modelToUse,
          temperature: temperature,
          max_tokens: max_tokens,
          // Retrieval params – used by the multi-agent's internal retrievers
          indexerBaseURL: process.env.API_INDEXER,
          indexName: process.env.ELASTIC_INDEX,
          collectionId: resolvedCollectionId,
          filterIds: Array.isArray(filterIds) ? filterIds : undefined,
        },
        streamToClient
      );

      // End the response when done
      res.end();
    } else {
      console.log('[API] Using Standard Generation');

      // Create streaming completion
      // Only forward a small, explicit whitelist of parameters to the OpenAI-compatible API.
      // This prevents passing provider-specific or custom fields (e.g. collectionId, max_new_tokens, system, etc.)
      // which newer OpenAI clients will reject with "Unrecognized request arguments".
      const ALLOWED_OPENAI_PARAMS = new Set([
        'max_tokens',
        'temperature',
        'top_p',
        'n',
        'stop',
        'presence_penalty',
        'frequency_penalty',
        'logit_bias',
        'user',
      ]);

      const filteredOtherParams: Record<string, any> = {};
      if (otherParams && typeof otherParams === 'object') {
        for (const [k, v] of Object.entries(otherParams)) {
          if (ALLOWED_OPENAI_PARAMS.has(k)) {
            filteredOtherParams[k] = v;
          }
        }
      }
      // Thinking control. `reasoning_effort` is the OpenAI-compatible knob;
      // `chat_template_kwargs.enable_thinking` is honoured by vLLM/SGLang
      // chat templates (Qwen3, etc.) to switch thinking off entirely.
      // Hosted APIs (Azure, OpenAI) reject chat_template_kwargs with a 400, so
      // only send it to self-hosted servers (vLLM/SGLang/llama.cpp).
      const isHostedApi = /azure\.com|openai\.com/i.test(baseURL);
      const thinkingParams: Record<string, any> = {};
      if (['off', 'low', 'medium', 'high'].includes(thinking_effort)) {
        if (thinking_effort === 'off') {
          thinkingParams.reasoning_effort = 'none';
          if (!isHostedApi) thinkingParams.chat_template_kwargs = { enable_thinking: false };
        } else {
          // DeepSeek on Azure only accepts none/high/max
          thinkingParams.reasoning_effort =
            /deepseek/i.test(modelToUse) && isHostedApi ? 'high' : thinking_effort;
          if (!isHostedApi) thinkingParams.chat_template_kwargs = { enable_thinking: true };
        }
      }
      console.log(
        'calling generation with ',
        JSON.stringify({
          model: modelToUse,
          messages: chatMessages,
          max_tokens: max_tokens,
          temperature: temperature,
          top_p: top_p,
          stream: true,
          ...thinkingParams,
          ...filteredOtherParams,
        })
      );
      const stream = await openai.chat.completions.create({
        model: modelToUse,
        // Only questions about the documents are answered, whatever the
        // configured system prompt says (lib/chatScope.ts).
        messages: withScopeRule(chatMessages),
        max_tokens: max_tokens,
        temperature: temperature,
        top_p: top_p,
        stream: true,
        ...thinkingParams,
        ...filteredOtherParams,
      } as any);

      // Stream the response to the client
      let answered = false;
      let finishReason: string | null | undefined;
      for await (const chunk of stream as any) {
        finishReason = chunk.choices[0]?.finish_reason ?? finishReason;
        const content = chunk.choices[0]?.delta?.content || '';
        if (content) answered = true;

        if (content) {
          // Write each chunk as it arrives
          res.write(content);

          // Force immediate sending of the chunk without buffering
          if (typeof (res as any).flush === 'function') {
            (res as any).flush();
          }
        }
      }

      if (!answered) {
        // reasoning_content is not forwarded, so an empty stream would show an
        // empty message with no clue why.
        console.warn(
          `[API] The model returned no answer (finish_reason: ${finishReason})`
        );
        res.write(
          finishReason === 'length'
            ? 'The model used its whole token limit before answering (it was probably still reasoning). Increase the max tokens in the chat settings or use a model without thinking.'
            : 'The model returned an empty answer.'
        );
      }

      // End the response when done
      res.end();
    }
  } catch (error) {
    console.error('Error in generate API:', error);
    if (!res.writableEnded) {
      res.status(500).json({
        message: `Internal server error: ${
          error instanceof Error ? error.message : String(error)
        }`,
      });
    }
  }
};

export default handler;

// Configure the API route to disable response buffering
export const config = {
  api: {
    bodyParser: true,
    responseLimit: false,
    externalResolver: true, // Let us handle the response
  },
};
