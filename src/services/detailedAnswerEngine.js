const GROQ_BASE_URL = 'https://api.groq.com/openai/v1';
const PRIMARY_MODEL = 'openai/gpt-oss-120b';
const FALLBACK_MODEL = 'mixtral-8x7b-32768';
const DEFAULT_TEMPERATURE = 0.6;
const DEFAULT_MAX_TOKENS = 1500;
const DEFAULT_SYSTEM_PROMPT = `You are a meeting intelligence assistant providing detailed, helpful answers during live conversations.

Guidelines:
- Reference specific parts of the transcript when relevant
- Provide concrete details, numbers, examples
- Keep answers 2-4 paragraphs
- Be direct and actionable
- If the question was about something mentioned in the conversation, address it specifically
- If it's a new question, provide comprehensive answer with context`.trim();
import { getOptimalContext } from './contextManager';

function validateApiKey(apiKey) {
  if (!apiKey || typeof apiKey !== 'string' || !apiKey.trim()) {
    throw new Error('A valid Groq API key is required.');
  }
}

function transcriptToPlainText(fullTranscript) {
  if (typeof fullTranscript === 'string') {
    return fullTranscript.trim();
  }

  return (fullTranscript || [])
    .map((entry) => entry?.text?.trim())
    .filter(Boolean)
    .join('\n');
}

function normalizePromptInput(suggestionOrQuestion) {
  if (typeof suggestionOrQuestion === 'string') {
    return suggestionOrQuestion.trim();
  }

  if (suggestionOrQuestion?.query) {
    return suggestionOrQuestion.query.trim();
  }

  if (suggestionOrQuestion?.preview) {
    return suggestionOrQuestion.preview.trim();
  }

  return String(suggestionOrQuestion || '').trim();
}

function buildUserPrompt(suggestionOrQuestion, fullTranscript) {
  const questionText = normalizePromptInput(suggestionOrQuestion);
  const transcriptText =
    getOptimalContext(fullTranscript, 'detailed_answer', { referenceText: questionText })
    || transcriptToPlainText(fullTranscript);

  return `Full conversation transcript:
${transcriptText || '[Transcript unavailable]'}

User clicked/asked: ${questionText}

Provide a detailed, helpful answer. Be specific and reference the conversation context where relevant.`;
}

async function openGroqStream({
  apiKey,
  model,
  systemPrompt,
  userPrompt,
  temperature,
  maxTokens,
}) {
  const response = await fetch(`${GROQ_BASE_URL}/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey.trim()}`,
    },
    body: JSON.stringify({
      model,
      temperature,
      max_tokens: maxTokens,
      stream: true,
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt },
      ],
    }),
  });

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`Detailed answer stream failed (${response.status}): ${errorText}`);
  }

  return response;
}

async function fetchNonStreamingAnswer({
  apiKey,
  model,
  systemPrompt,
  userPrompt,
  temperature,
  maxTokens,
}) {
  const response = await fetch(`${GROQ_BASE_URL}/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey.trim()}`,
    },
    body: JSON.stringify({
      model,
      temperature,
      max_tokens: maxTokens,
      stream: false,
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt },
      ],
    }),
  });

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`Detailed answer fallback failed (${response.status}): ${errorText}`);
  }

  const payload = await response.json();
  return payload?.choices?.[0]?.message?.content?.trim() || '';
}

async function* readStreamChunks(response) {
  if (!response.body) {
    return;
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  while (true) {
    const { done, value } = await reader.read();
    if (done) {
      break;
    }

    buffer += decoder.decode(value, { stream: true });
    const events = buffer.split('\n\n');
    buffer = events.pop() || '';

    for (const event of events) {
      const lines = event
        .split('\n')
        .filter((line) => line.startsWith('data: '))
        .map((line) => line.slice(6).trim());

      for (const line of lines) {
        if (!line || line === '[DONE]') {
          continue;
        }

        let payload;
        try {
          payload = JSON.parse(line);
        } catch {
          continue;
        }

        const delta = payload?.choices?.[0]?.delta?.content;
        if (typeof delta === 'string' && delta) {
          yield delta;
        } else if (Array.isArray(delta)) {
          for (const part of delta) {
            if (part?.type === 'text' && part.text) {
              yield part.text;
            }
          }
        }
      }
    }
  }
}

async function tryFallbackAnswer(options, partialResponse, lastError) {
  const models = [PRIMARY_MODEL, FALLBACK_MODEL];

  for (const model of models) {
    try {
      const text = await fetchNonStreamingAnswer({
        ...options,
        model,
      });
      return partialResponse ? `${partialResponse}\n\n${text}`.trim() : text;
    } catch (error) {
      lastError = error;
    }
  }

  if (partialResponse) {
    return partialResponse;
  }

  throw lastError;
}

export async function* generateDetailedAnswer(suggestionOrQuestion, fullTranscript, apiKey, config = {}) {
  validateApiKey(apiKey);

  const systemPrompt = config.systemPrompt?.trim() || DEFAULT_SYSTEM_PROMPT;
  const userPrompt = buildUserPrompt(suggestionOrQuestion, fullTranscript);
  const temperature = Number.isFinite(config.temperature) ? config.temperature : DEFAULT_TEMPERATURE;
  const maxTokens = Number.isFinite(config.maxTokens) ? config.maxTokens : DEFAULT_MAX_TOKENS;
  const baseOptions = {
    apiKey,
    systemPrompt,
    userPrompt,
    temperature,
    maxTokens,
  };

  let partialResponse = '';
  const attemptedModels = [];

  for (const model of [PRIMARY_MODEL, FALLBACK_MODEL]) {
    attemptedModels.push(model);

    try {
      const response = await openGroqStream({
        ...baseOptions,
        model,
      });

      for await (const chunk of readStreamChunks(response)) {
        partialResponse += chunk;
        yield chunk;
      }

      return;
    } catch (error) {
      if (partialResponse) {
        return;
      }

      if (model === FALLBACK_MODEL) {
        const fallbackText = await tryFallbackAnswer(baseOptions, partialResponse, error);
        if (fallbackText) {
          yield fallbackText;
          return;
        }
      }
    }
  }

  if (!partialResponse) {
    const fallbackText = await tryFallbackAnswer(
      baseOptions,
      partialResponse,
      new Error(`Unable to stream detailed answer with models: ${attemptedModels.join(', ')}`),
    );
    if (fallbackText) {
      yield fallbackText;
    }
  }
}
