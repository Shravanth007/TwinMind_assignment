import {
  buildSuggestionPrompt,
  detectConversationType,
  DEFAULT_MEETING_CONFIG,
} from '../utils/contextManager';
import { getOptimalContext } from './contextManager';
import { filterAndRankSuggestions } from './qualityControl';

const GROQ_BASE_URL = 'https://api.groq.com/openai/v1';
const WHISPER_MODEL = 'whisper-large-v3';
const CHAT_MODEL = 'openai/gpt-oss-120b';
const DEFAULT_RETRY_DELAYS_MS = [500, 1250];
const ALLOWED_SUGGESTION_TYPES = new Set([
  'question',
  'talking_point',
  'answer',
  'fact_check',
  'clarification',
]);

function delay(ms) {
  return new Promise((resolve) => {
    window.setTimeout(resolve, ms);
  });
}

function validateApiKey(apiKey) {
  if (!apiKey || typeof apiKey !== 'string' || !apiKey.trim()) {
    throw new Error('A valid Groq API key is required.');
  }
}

function buildErrorMessage(status, payload, retryAfter) {
  if (status === 401) {
    return 'Groq API key is invalid or unauthorized.';
  }

  if (status === 429) {
    return retryAfter
      ? `Groq rate limit reached. Retry after ${retryAfter} seconds.`
      : 'Groq rate limit reached. Please retry shortly.';
  }

  const message = payload?.error?.message || payload?.message;
  return message ? `Groq API error (${status}): ${message}` : `Groq API error (${status}).`;
}

async function groqRequest(path, { apiKey, headers, ...options }) {
  validateApiKey(apiKey);

  for (let attempt = 0; attempt <= DEFAULT_RETRY_DELAYS_MS.length; attempt += 1) {
    let response;
    try {
      response = await fetch(`${GROQ_BASE_URL}${path}`, {
        ...options,
        headers: {
          Authorization: `Bearer ${apiKey.trim()}`,
          ...headers,
        },
      });
    } catch {
      if (attempt < DEFAULT_RETRY_DELAYS_MS.length) {
        await delay(DEFAULT_RETRY_DELAYS_MS[attempt]);
        continue;
      }

      throw new Error('Network error while contacting Groq. Check your connection and try again.');
    }

    if (response.ok) {
      return response;
    }

    const retryAfter = response.headers.get('retry-after');
    let payload = null;

    try {
      payload = await response.json();
    } catch {
      payload = null;
    }

    const shouldRetry =
      (response.status === 429 || response.status >= 500) && attempt < DEFAULT_RETRY_DELAYS_MS.length;

    if (shouldRetry) {
      const waitMs = retryAfter
        ? Number.parseInt(retryAfter, 10) * 1000
        : DEFAULT_RETRY_DELAYS_MS[attempt];
      await delay(Number.isNaN(waitMs) ? DEFAULT_RETRY_DELAYS_MS[attempt] : waitMs);
      continue;
    }

    throw new Error(buildErrorMessage(response.status, payload, retryAfter));
  }
}

function clampTemperature(value) {
  const parsed = Number(value);
  if (Number.isNaN(parsed)) {
    return 0.7;
  }
  return Math.min(1, Math.max(0, parsed));
}

function tryParseJson(value) {
  if (!value) {
    return null;
  }

  try {
    return JSON.parse(value);
  } catch {
    const match = value.match(/\{[\s\S]*\}|\[[\s\S]*\]/);
    if (!match) {
      return null;
    }

    try {
      return JSON.parse(match[0]);
    } catch {
      return null;
    }
  }
}

function normalizeSuggestions(rawSuggestions) {
  const suggestions = Array.isArray(rawSuggestions)
    ? rawSuggestions
    : Array.isArray(rawSuggestions?.suggestions)
      ? rawSuggestions.suggestions
      : [];

  return suggestions
    .map((suggestion, index) => ({
      id: suggestion?.id || `suggestion-${Date.now()}-${index + 1}`,
      type: ALLOWED_SUGGESTION_TYPES.has(suggestion?.type) ? suggestion.type : 'question',
      preview: String(suggestion?.preview || '').trim(),
      query: String(suggestion?.query || suggestion?.preview || '').trim(),
    }))
    .filter((suggestion) => suggestion.preview && suggestion.query)
    .slice(0, 3);
}

function createMessages(systemPrompt, userPrompt, extraMessages = []) {
  return [
    { role: 'system', content: systemPrompt },
    ...extraMessages,
    { role: 'user', content: userPrompt },
  ];
}

async function createChatCompletion({
  apiKey,
  messages,
  temperature = 0.7,
  stream = false,
  maxTokens,
}) {
  const response = await groqRequest('/chat/completions', {
    apiKey,
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model: CHAT_MODEL,
      messages,
      temperature: clampTemperature(temperature),
      stream,
      max_tokens: maxTokens,
    }),
  });

  if (stream) {
    return response;
  }

  const payload = await response.json();
  return payload?.choices?.[0]?.message?.content?.trim() || '';
}

export async function transcribeAudio(audioBlob, apiKey) {
  validateApiKey(apiKey);

  if (!(audioBlob instanceof Blob) || audioBlob.size === 0) {
    throw new Error('A valid audio blob is required for transcription.');
  }

  const extension = audioBlob.type?.split('/')[1]?.split(';')[0] || 'webm';
  const formData = new FormData();
  formData.append(
    'file',
    new File([audioBlob], `meeting-audio.${extension}`, {
      type: audioBlob.type || 'audio/webm',
    }),
  );
  formData.append('model', WHISPER_MODEL);
  formData.append('response_format', 'json');
  formData.append('temperature', '0');
  formData.append('language', 'en');

  const response = await groqRequest('/audio/transcriptions', {
    apiKey,
    method: 'POST',
    body: formData,
  });

  const payload = await response.json();
  return String(payload?.text || '').trim();
}

export async function generateSuggestions(transcript, previousSuggestions, apiKey, config = {}) {
  validateApiKey(apiKey);

  const context = getOptimalContext(transcript, 'live_suggestions');
  if (!context) {
    return [];
  }

  const conversationType = detectConversationType(context);
  const instructionPrompt = buildSuggestionPrompt(context, conversationType, previousSuggestions);
  const systemPrompt = config.suggestionPrompt?.trim() || 'You generate high-value live meeting suggestions.';

  const completion = await createChatCompletion({
    apiKey,
    temperature: config.temperature,
    maxTokens: config.maxSuggestionTokens ?? DEFAULT_MEETING_CONFIG.maxSuggestionTokens,
    messages: createMessages(systemPrompt, instructionPrompt),
  });

  const parsed = tryParseJson(completion);
  const normalized = normalizeSuggestions(parsed);
  const ranked = filterAndRankSuggestions(
    normalized,
    [{ suggestions: previousSuggestions || [] }],
    context,
  );

  const selected = ranked.length === 3 ? ranked : normalized.slice(0, 3);

  if (selected.length !== 3) {
    throw new Error('Groq returned an unexpected suggestions payload.');
  }

  return selected;
}
