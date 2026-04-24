const STOPWORDS = new Set(['what', 'how', 'the', 'is', 'are', 'your', 'a', 'an', 'to', 'in', 'for']);

export function extractKeywords(text = '') {
  return String(text)
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((word) => word.length > 3)
    .filter((word) => !STOPWORDS.has(word));
}

export function areConceptsSimilar(suggestion1, suggestion2) {
  const keywords1 = extractKeywords(suggestion1?.preview || suggestion1?.query || '');
  const keywords2 = extractKeywords(suggestion2?.preview || suggestion2?.query || '');

  if (keywords1.length === 0 || keywords2.length === 0) {
    return false;
  }

  const intersection = keywords1.filter((keyword) => keywords2.includes(keyword));
  const union = new Set([...keywords1, ...keywords2]);
  const similarity = intersection.length / Math.max(union.size, 1);

  return similarity > 0.4;
}

export function scoreSuggestion(suggestion, recentTranscript = '', previousBatches = []) {
  let score = 0;

  const preview = suggestion?.preview || '';
  const hasNumbers = /\d+/.test(preview);
  const hasTools = /\b(redis|kafka|docker|kubernetes|aws|discord|slack|groq|whisper|react|postgres)\b/i.test(preview);
  if (hasNumbers || hasTools) {
    score += 30;
  }

  const isActionable =
    ['QUESTION_TO_ASK', 'ANSWER', 'question', 'answer'].includes(suggestion?.type)
    || /consider|try|ask|verify|clarify|compare/i.test(preview);
  if (isActionable) {
    score += 25;
  }

  const recentWords = String(recentTranscript)
    .slice(-800)
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
  const suggestionWords = preview.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
  const overlap = suggestionWords.filter((word) => recentWords.includes(word)).length;
  if (overlap > 3) {
    score += 25;
  }

  const isDuplicate = (previousBatches || []).some((batch) =>
    (batch?.suggestions || []).some((previous) => areConceptsSimilar(previous, suggestion)),
  );
  if (!isDuplicate) {
    score += 20;
  }

  return score;
}

export function filterAndRankSuggestions(newSuggestions, previousBatches = [], recentTranscript = '') {
  const scored = (newSuggestions || []).map((suggestion) => ({
    ...suggestion,
    score: scoreSuggestion(suggestion, recentTranscript, previousBatches),
  }));

  const deduped = scored.filter((suggestion, index) =>
    scored.findIndex((candidate) => areConceptsSimilar(candidate, suggestion)) === index,
  );

  const filtered = deduped.filter((suggestion) => suggestion.score >= 50);
  const ranked = filtered.sort((a, b) => b.score - a.score);

  return ranked.slice(0, 3);
}
