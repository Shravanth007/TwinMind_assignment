const LIVE_SUGGESTION_TOKEN_LIMIT = 1500;
const DETAILED_ANSWER_TOKEN_LIMIT = 4000;

function normalizeTranscriptEntries(fullTranscript) {
  if (Array.isArray(fullTranscript)) {
    return fullTranscript
      .map((entry, index) => {
        if (typeof entry === 'string') {
          return {
            id: `line-${index}`,
            text: entry.trim(),
            timestamp: new Date(),
          };
        }

        return {
          id: entry?.id || `line-${index}`,
          text: String(entry?.text || '').trim(),
          timestamp: entry?.timestamp ? new Date(entry.timestamp) : new Date(),
        };
      })
      .filter((entry) => entry.text);
  }

  if (typeof fullTranscript === 'string') {
    return fullTranscript
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean)
      .map((line, index) => {
        const extractedTimestamp = extractTimestamp(line);
        const cleanedLine = line.replace(/^\[[^\]]+\]\s*/, '').trim();
        return {
          id: `line-${index}`,
          text: cleanedLine,
          timestamp: extractedTimestamp ? new Date(extractedTimestamp) : new Date(),
        };
      });
  }

  return [];
}

function formatTranscript(entries) {
  return entries
    .map((entry) => {
      const timestamp = new Date(entry.timestamp);
      const timeLabel = Number.isNaN(timestamp.getTime())
        ? ''
        : `[${timestamp.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}] `;
      return `${timeLabel}${entry.text}`.trim();
    })
    .join('\n');
}

function getLatestTimestamp(entries) {
  if (entries.length === 0) {
    return Date.now();
  }

  const latest = new Date(entries[entries.length - 1].timestamp).getTime();
  return Number.isNaN(latest) ? Date.now() : latest;
}

function filterByWindow(entries, minutes) {
  const latestTimestamp = getLatestTimestamp(entries);
  const lowerBound = latestTimestamp - minutes * 60 * 1000;

  return entries.filter((entry) => {
    const timestamp = new Date(entry.timestamp).getTime();
    return Number.isNaN(timestamp) ? true : timestamp >= lowerBound;
  });
}

function getLastSpeakerTurns(entries, count = 5) {
  if (entries.length <= count) {
    return entries;
  }

  return entries.slice(-count);
}

function extractKeywordsFromText(text) {
  const stopwords = new Set([
    'what', 'how', 'the', 'is', 'are', 'your', 'with', 'from', 'that', 'this', 'have',
    'about', 'into', 'because', 'would', 'could', 'should', 'there', 'their', 'then',
    'they', 'them', 'were', 'will', 'also', 'just', 'than', 'when', 'where', 'which',
    'while', 'after', 'before', 'been', 'being', 'does', 'doing', 'into', 'over',
  ]);

  return String(text || '')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((word) => word.length > 2 && !stopwords.has(word));
}

export function countTokens(text) {
  return Math.ceil(String(text || '').length / 4);
}

export function extractTimestamp(line) {
  if (!line) {
    return null;
  }

  const bracketMatch = String(line).match(/^\[(\d{1,2}):(\d{2})(?::(\d{2}))?\]/);
  if (!bracketMatch) {
    return null;
  }

  const now = new Date();
  now.setHours(
    Number.parseInt(bracketMatch[1], 10),
    Number.parseInt(bracketMatch[2], 10),
    Number.parseInt(bracketMatch[3] || '0', 10),
    0,
  );
  return now.getTime();
}

export function extractRelevantSections(fullTranscript, keywords = []) {
  const entries = normalizeTranscriptEntries(fullTranscript);
  const normalizedKeywords = [...new Set(keywords.flatMap((keyword) => extractKeywordsFromText(keyword)))];

  if (normalizedKeywords.length === 0) {
    return [];
  }

  return entries.filter((entry) => {
    const lineKeywords = extractKeywordsFromText(entry.text);
    return normalizedKeywords.some((keyword) => lineKeywords.includes(keyword));
  });
}

export function summarizeOlderContext(oldTranscript) {
  const entries = normalizeTranscriptEntries(oldTranscript);
  if (entries.length === 0) {
    return '';
  }

  const topLines = entries
    .slice(-8)
    .map((entry) => entry.text)
    .filter(Boolean)
    .slice(0, 4);

  if (topLines.length === 0) {
    return '';
  }

  return `Summary of earlier context:\n- ${topLines.join('\n- ')}`;
}

export function getOptimalContext(fullTranscript, purpose, options = {}) {
  const entries = normalizeTranscriptEntries(fullTranscript);
  if (entries.length === 0) {
    return '';
  }

  if (purpose === 'live_suggestions') {
    const lastThreeMinutes = filterByWindow(entries, 3);
    const lastTwoMinutes = filterByWindow(entries, 2);
    const lastFiveTurns = getLastSpeakerTurns(entries, 5);
    let contextEntries = [...lastThreeMinutes];
    let contextText = formatTranscript(contextEntries);

    if (countTokens(contextText) > LIVE_SUGGESTION_TOKEN_LIMIT) {
      const olderPart = lastThreeMinutes.slice(0, Math.max(0, lastThreeMinutes.length - lastTwoMinutes.length));
      const summary = summarizeOlderContext(olderPart);
      const preserved = [...new Map([...lastTwoMinutes, ...lastFiveTurns].map((entry) => [entry.id, entry])).values()];
      contextText = [summary, formatTranscript(preserved)].filter(Boolean).join('\n\n');
    }

    return contextText;
  }

  if (purpose === 'detailed_answer') {
    const referenceText = options.referenceText || options.question || '';
    const recentEntries = filterByWindow(entries, 10);
    const relevantEntries = extractRelevantSections(entries, extractKeywordsFromText(referenceText));
    const merged = [
      ...new Map([...recentEntries, ...relevantEntries].map((entry) => [entry.id, entry])).values(),
    ].sort((a, b) => new Date(a.timestamp) - new Date(b.timestamp));

    let contextText = formatTranscript(merged);
    if (countTokens(contextText) > DETAILED_ANSWER_TOKEN_LIMIT) {
      const trimmed = merged.slice(-Math.max(12, Math.floor(merged.length * 0.6)));
      const summary = summarizeOlderContext(merged.slice(0, merged.length - trimmed.length));
      contextText = [summary, formatTranscript(trimmed)].filter(Boolean).join('\n\n');
    }

    return contextText;
  }

  if (purpose === 'chat') {
    const recentEntries = filterByWindow(entries, 8);
    const history = (options.chatHistory || [])
      .slice(-6)
      .map((message) => `${message.role === 'user' ? 'User' : 'Assistant'}: ${message.content}`)
      .join('\n');

    return [
      formatTranscript(recentEntries),
      history ? `Recent chat history:\n${history}` : '',
    ].filter(Boolean).join('\n\n');
  }

  return formatTranscript(entries);
}
