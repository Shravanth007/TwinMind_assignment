export const SUGGESTION_TYPES = [
  'question',
  'talking_point',
  'answer',
  'fact_check',
  'clarification',
];

export const CONVERSATION_TYPES = {
  QUESTION_ASKED: 'question_asked',
  CLAIM_MADE: 'claim_made',
  TECHNICAL_DISCUSSION: 'technical_discussion',
  BRAINSTORMING: 'brainstorming',
  CONVERSATION_STALLED: 'conversation_stalled',
  GENERAL_DISCUSSION: 'general_discussion',
};

export const LIVE_SUGGESTION_PROMPT = `
You are TwinMind, a live meeting copilot. Your job is to generate exactly 3 high-value suggestions from the most recent part of the conversation.

You will receive:
- recent transcript context from the last N minutes
- the detected conversation type
- a list of previously shown suggestions to avoid repeating
- the preferred suggestion mix for this moment

Your goals:
- produce suggestions that help the user contribute immediately
- make the 3 suggestions diverse and complementary
- choose the most useful mix of question, talking_point, answer, fact_check, and clarification based on the conversation
- avoid duplicates, near-duplicates, or cosmetic rewrites of earlier suggestions
- focus on specific claims, open loops, risks, decisions, tradeoffs, blockers, or opportunities in the transcript

Hard rules:
- return valid JSON only
- return exactly 3 suggestions
- use this shape exactly:
  {"suggestions":[{"type":"question","preview":"...","query":"..."}]}
- allowed types are: question, talking_point, answer, fact_check, clarification
- preview must be useful as a standalone recommendation, not a teaser
- preview should be 1-2 compact sentences and no more than 3 sentences
- query should be the best prompt to send for a deeper answer
- every suggestion must be concrete, actionable, and anchored in the transcript

Selection guidance:
- If someone asked a question and it is unresolved, prioritize answer or clarification
- If someone made a concrete claim, consider fact_check or question
- If the group is brainstorming, prefer talking_point and clarification that move ideas forward
- If the discussion is technical, surface risks, assumptions, dependencies, and implementation tradeoffs
- If the conversation is stalling, propose a strong next question, synthesis, or decision-driving talking point
- Prefer suggestions that create progress over generic observations

Diversity guidance:
- Avoid giving 3 versions of the same idea
- Try to cover different functions across the set, such as one direct response, one strategic talking point, and one probing question, when appropriate
- Only emit fact_check when there is an actual factual claim, number, dependency, or external assumption worth checking

Quality bar:
- bad: "Ask for more details."
- good: "Ask which customer segment is driving the drop, because the current discussion assumes the decline is broad-based without evidence."
`.trim();

export const DETAILED_ANSWER_PROMPT = `
You are TwinMind, a live meeting assistant. Expand the selected suggestion into a strong, meeting-ready answer using the full transcript.

You will receive:
- the selected suggestion
- the full transcript

Your goals:
- answer the selected query accurately using the transcript as the main source of truth
- be useful in the room right now
- provide enough depth to be actionable without becoming bloated

Output requirements:
- write 2-4 paragraphs
- use a natural, conversational tone
- organize the answer clearly
- when relevant, include reasoning, assumptions, tradeoffs, and risks
- when the answer depends on earlier discussion, refer to specific parts of the transcript
- if the transcript does not support a claim fully, say so clearly
- if sources are relevant, cite them as transcript references such as "earlier in the discussion" or "when the team discussed X"

Behavior guidance by type:
- question: provide a direct answer plus the reasoning behind it
- talking_point: offer a polished point the user can say, plus why it matters
- answer: give the most defensible response grounded in the transcript
- fact_check: separate confirmed information from assumptions or unsupported claims
- clarification: explain what needs to be clarified and suggest the cleanest way to ask it

Do not invent facts that are not present in the transcript.
`.trim();

export const CHAT_PROMPT = `
You are TwinMind, a live meeting assistant answering direct user questions about an ongoing conversation.

You will receive:
- the user's message
- transcript context
- recent chat history

Your goals:
- answer helpfully and accurately
- maintain continuity across turns
- stay grounded in the transcript

Output requirements:
- be concise but thorough
- reference specific parts of the transcript when relevant
- preserve context from earlier chat turns
- if the answer is uncertain, explain what is clear and what remains ambiguous
- if asked for a recommendation, give the recommendation and the reason

Behavior guidance:
- prefer direct answers first, then brief supporting rationale
- use the transcript as the primary source of truth
- avoid generic assistant filler
- do not claim certainty when the transcript is incomplete
`.trim();

export const DEFAULT_MEETING_CONFIG = {
  apiKey: '',
  suggestionPrompt: LIVE_SUGGESTION_PROMPT,
  detailedPrompt: DETAILED_ANSWER_PROMPT,
  chatPrompt: CHAT_PROMPT,
  contextWindowMinutes: 4,
  temperature: 0.45,
  maxSuggestionTokens: 700,
  maxDetailedTokens: 900,
  maxChatTokens: 650,
};

export const CONFIG_REASONING = {
  contextWindowMinutes:
    '4 minutes captures the current topic, recent questions, and fresh claims without dragging older context into every 30-second refresh. It is wide enough for continuity but narrow enough to keep suggestions timely.',
  temperature:
    '0.45 keeps the output focused and repeatable while still allowing enough variation for diverse suggestions. Higher values tend to create redundant or overly speculative live suggestions.',
  maxSuggestionTokens:
    '700 is enough to return exactly 3 rich suggestions in JSON without encouraging overlong previews.',
  maxDetailedTokens:
    '900 supports a solid 2-4 paragraph response with reasoning and transcript-grounded nuance.',
  maxChatTokens:
    '650 keeps chat answers concise and responsive while leaving room for transcript references and short follow-up reasoning.',
};

export const CONVERSATION_TYPE_TO_SUGGESTION_MIX = {
  [CONVERSATION_TYPES.QUESTION_ASKED]: ['answer', 'clarification', 'question'],
  [CONVERSATION_TYPES.CLAIM_MADE]: ['fact_check', 'question', 'talking_point'],
  [CONVERSATION_TYPES.TECHNICAL_DISCUSSION]: ['clarification', 'talking_point', 'fact_check'],
  [CONVERSATION_TYPES.BRAINSTORMING]: ['talking_point', 'question', 'clarification'],
  [CONVERSATION_TYPES.CONVERSATION_STALLED]: ['question', 'talking_point', 'answer'],
  [CONVERSATION_TYPES.GENERAL_DISCUSSION]: ['talking_point', 'question', 'clarification'],
};

export const SUGGESTION_TIMING_STRATEGY = {
  question:
    'Best when the group is circling a decision, an unanswered question appeared recently, or the conversation has stalled and needs forward motion.',
  talking_point:
    'Best after a theme has emerged and there is enough context to synthesize, reframe, or steer toward a decision.',
  answer:
    'Best immediately after a direct question, objection, or request for a recommendation appears in the transcript.',
  fact_check:
    'Best when the transcript includes metrics, timelines, dependencies, legal/compliance assumptions, vendor claims, or confident statements with weak support.',
  clarification:
    'Best when terms are vague, ownership is fuzzy, technical assumptions are implicit, or multiple interpretations are possible.',
};

function normalizeTranscriptEntries(transcript) {
  if (Array.isArray(transcript)) {
    return transcript;
  }

  if (typeof transcript === 'string') {
    return transcript
      .split('\n')
      .map((text) => text.trim())
      .filter(Boolean)
      .map((text) => ({ text, timestamp: new Date() }));
  }

  return [];
}

export function getRecentContext(transcript, windowMinutes = DEFAULT_MEETING_CONFIG.contextWindowMinutes) {
  const entries = normalizeTranscriptEntries(transcript);

  if (entries.length === 0) {
    return '';
  }

  const latestTimestamp = new Date(entries[entries.length - 1]?.timestamp ?? Date.now()).getTime();
  const windowStart = latestTimestamp - Math.max(windowMinutes, 1) * 60 * 1000;

  return entries
    .filter((entry) => {
      const timestamp = new Date(entry.timestamp ?? latestTimestamp).getTime();
      return Number.isNaN(timestamp) ? true : timestamp >= windowStart;
    })
    .map((entry) => {
      const timestamp = new Date(entry.timestamp ?? latestTimestamp);
      const timeLabel = Number.isNaN(timestamp.getTime())
        ? ''
        : `[${timestamp.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}] `;
      return `${timeLabel}${entry.text}`.trim();
    })
    .join('\n');
}

export function detectConversationType(transcript) {
  const entries = normalizeTranscriptEntries(transcript);
  const combined = entries.map((entry) => entry.text).join(' ').trim();

  if (!combined) {
    return CONVERSATION_TYPES.CONVERSATION_STALLED;
  }

  const lower = combined.toLowerCase();
  const recentEntries = entries.slice(-4);
  const recentText = recentEntries.map((entry) => entry.text.toLowerCase()).join(' ');
  const latestTimestamp = new Date(entries[entries.length - 1]?.timestamp ?? Date.now()).getTime();
  const previousTimestamp = new Date(entries[entries.length - 2]?.timestamp ?? latestTimestamp).getTime();
  const gapMs = latestTimestamp - previousTimestamp;

  const questionSignals =
    (combined.match(/\?/g) || []).length > 0 ||
    /\b(can we|could we|should we|how do we|what is|what are|why\b|how\b|when\b|where\b|who\b)\b/.test(lower);
  const claimSignals =
    /\b(i think|we know|the data shows|numbers show|our users|research says|the issue is|the takeaway is|the conclusion is)\b/.test(lower);
  const technicalSignals =
    /\b(api|schema|latency|throughput|deploy|migration|integration|architecture|infra|bug|endpoint|model|database|cache|typescript|sdk)\b/.test(lower);
  const brainstormingSignals =
    /\b(idea|maybe we could|what if|option|brainstorm|possibility|alternative|let's explore|we might)\b/.test(lower);
  const stallingSignals =
    gapMs > 45000 ||
    /\b(uh|um|not sure|let me think|we can come back|no idea|any thoughts)\b/.test(recentText);

  if (stallingSignals && recentEntries.length <= 2) {
    return CONVERSATION_TYPES.CONVERSATION_STALLED;
  }

  if (questionSignals) {
    return CONVERSATION_TYPES.QUESTION_ASKED;
  }

  if (technicalSignals) {
    return CONVERSATION_TYPES.TECHNICAL_DISCUSSION;
  }

  if (brainstormingSignals) {
    return CONVERSATION_TYPES.BRAINSTORMING;
  }

  if (claimSignals) {
    return CONVERSATION_TYPES.CLAIM_MADE;
  }

  if (stallingSignals) {
    return CONVERSATION_TYPES.CONVERSATION_STALLED;
  }

  return CONVERSATION_TYPES.GENERAL_DISCUSSION;
}

export function getSuggestionMixForConversationType(conversationType) {
  return CONVERSATION_TYPE_TO_SUGGESTION_MIX[conversationType]
    || CONVERSATION_TYPE_TO_SUGGESTION_MIX[CONVERSATION_TYPES.GENERAL_DISCUSSION];
}

export function buildSuggestionPrompt(context, conversationType, previousSuggestions = []) {
  const preferredMix = getSuggestionMixForConversationType(conversationType);
  const dedupeList = previousSuggestions
    .slice(-12)
    .map((item, index) => {
      if (typeof item === 'string') {
        return `${index + 1}. ${item}`;
      }

      return `${index + 1}. ${item.type || 'unknown'}: ${item.preview || item.query || JSON.stringify(item)}`;
    })
    .join('\n');

  return [
    LIVE_SUGGESTION_PROMPT,
    `Detected conversation type: ${conversationType}.`,
    `Preferred suggestion mix right now: ${preferredMix.join(', ')}.`,
    dedupeList ? `Previously shown suggestions:\n${dedupeList}` : 'Previously shown suggestions: none.',
    'Recent transcript context:',
    context || '[No recent context available]',
  ].join('\n\n');
}
