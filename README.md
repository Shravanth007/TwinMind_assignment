# TwinMind Live Suggestions Assignment

This repository contains my submission for the TwinMind Live Suggestions Assignment (April 2026).

The app listens to live microphone audio, transcribes the conversation in chunks, generates 3 context-aware live suggestions every ~30 seconds, and opens detailed transcript-grounded answers in a chat panel when a suggestion is clicked or when the user asks a direct question.

## What This App Does

The app follows the assignment’s three-panel structure:

- Left panel: microphone controls and live transcript
- Middle panel: live suggestion batches, newest first
- Right panel: continuous chat for clicked suggestions and direct questions

Core behavior:

- Start/stop recording from the browser microphone
- Request microphone permission on record
- Transcribe audio with Groq `whisper-large-v3`
- Generate exactly 3 fresh suggestions per refresh
- Refresh automatically every ~30 seconds while recording
- Allow manual refresh
- Stream detailed answers into chat
- Export transcript, suggestion batches, and chat history with timestamps
- Persist settings locally in `localStorage`

## Models Used

Per the assignment requirement, the app uses Groq for everything:

- Transcription: `whisper-large-v3`
- Suggestions: `openai/gpt-oss-120b`
- Detailed answers and chat: `openai/gpt-oss-120b`

There is a fallback path to `mixtral-8x7b-32768` in the detailed-answer engine only if streaming with GPT-OSS fails. The primary configured model remains GPT-OSS 120B.

## Stack Choices

- React + Vite
- Tailwind CSS v4
- Lucide React
- Browser `MediaRecorder`
- Groq API

Why this stack:

- Vite keeps iteration fast and deployment simple
- React hooks are enough for this app without extra state libraries
- Tailwind keeps styling predictable while still allowing polished UI
- `MediaRecorder` is the simplest browser-native path for chunked audio capture
- Groq gives low-latency transcription and inference for a live meeting experience

## Prompt Strategy

Prompt defaults and configuration live in:

- `src/config/meetingAssistantConfig.js`

The prompt strategy is centered on the assignment’s actual evaluation criteria: usefulness, timing, diversity, and trustworthiness.

### Live Suggestions

The live suggestion system is designed to avoid the two common failure modes:

- too little context, which makes suggestions generic
- too much context, which increases latency and token cost

Current strategy:

- Use a rolling recent context window for live suggestions
- Detect conversation type before prompting
- Adjust the expected suggestion mix based on the state of the conversation
- Deduplicate against prior suggestions using lightweight concept similarity
- Rank suggestions by specificity, actionability, recency overlap, and novelty

Conversation patterns considered:

- question asked
- claim made
- technical discussion
- brainstorming
- stalled conversation

Suggestion types supported:

- question
- talking_point
- answer
- fact_check
- clarification

### Detailed Answers

Detailed answers use a larger, smarter context than live suggestions:

- prioritize the last 10 minutes
- pull in transcript sections relevant to the clicked suggestion or user question
- keep answers grounded in the meeting discussion
- stream the response into the chat panel

### Chat

Chat uses:

- recent transcript context
- recent user/assistant message history
- the same transcript-grounded answer style as clicked suggestions

## Context Management Strategy

To balance quality vs token usage, the app uses a separate context service:

- `src/services/contextManager.js`

Behavior by purpose:

- `live_suggestions`: short rolling context, with recent turns preserved and older context summarized when needed
- `detailed_answer`: recent transcript plus keyword-relevant sections
- `chat`: sliding transcript window plus recent chat history

This was added specifically to improve quality without exploding token usage on long meetings.

## Suggestion Quality Control

Suggestion filtering and ranking live in:

- `src/services/qualityControl.js`

This layer helps:

- reduce repeated concepts across batches
- prioritize specific and actionable suggestions
- favor suggestions that overlap with the most recent discussion

## Project Structure

```text
src/
  components/
    ChatPanel.jsx
    MicrophonePanel.jsx
    Settings.jsx
    SuggestionsPanel.jsx
    ToastContainer.jsx
  config/
    meetingAssistantConfig.js
  services/
    audioService.js
    contextManager.js
    detailedAnswerEngine.js
    groqApi.js
    qualityControl.js
  utils/
    contextManager.js
  App.jsx
  main.jsx
  index.css
```

Important files:

- `src/App.jsx`: main app orchestration
- `src/services/audioService.js`: recording, permission handling, chunk management
- `src/services/groqApi.js`: transcription + live suggestion requests
- `src/services/detailedAnswerEngine.js`: streaming detailed answer generation
- `src/services/contextManager.js`: context windowing and transcript extraction
- `src/services/qualityControl.js`: dedupe and ranking for suggestions
- `src/config/meetingAssistantConfig.js`: prompts, defaults, and heuristic strategy

## Setup

### Prerequisites

- Node.js 20+
- npm
- A Groq API key

### Install

```bash
npm install
```

### Environment

You can optionally preload the Groq key from a local `.env` file:

```env
VITE_GROQ_API_KEY=your_groq_api_key
```

The app also supports pasting the API key in Settings, which is the expected assignment flow.

### Run Locally

```bash
npm run dev
```

Then:

1. Open the app in the browser
2. Paste your Groq API key in Settings if it is not preloaded
3. Allow microphone access
4. Start recording

### Verification

```bash
npm run lint
npm run build
```

## Export

The Export button downloads a JSON file that includes:

- full transcript
- all suggestion batches
- full chat history
- timestamps for every item
- current config with API key redacted

This matches the assignment’s export requirement and makes the session easy to review.

## Error Handling

The app includes explicit handling for:

- missing API key
- microphone permission denial
- invalid audio or unsupported browser recording behavior
- Groq rate limits
- transient network failures
- malformed suggestion payloads
- stream interruptions for detailed answers

User-facing errors are shown as toast notifications instead of crashing the app.

## Tradeoffs and Decisions

### Frontend-Only Architecture

This implementation is frontend-only for simplicity and speed of deployment. That means:

- the public app expects the user to paste their own Groq API key
- there is no backend database or auth layer
- session state resets on page reload, as allowed by the assignment

Tradeoff:

- easier to review and deploy
- less secure than a backend-proxied API architecture

### Chunked Transcription

Audio is processed in chunks rather than true raw streaming transport.

Why:

- easier to implement reliably in the browser
- aligns with the assignment requirement of transcript/suggestion refresh every ~30 seconds
- keeps the architecture small and understandable

### Heuristic Dedupe Instead of Embeddings

Suggestion dedupe uses lightweight lexical heuristics instead of vector similarity.

Why:

- lower latency
- lower implementation complexity
- good enough for this assignment scope

## Deployment

This repo includes:

- `vercel.json`

To deploy on Vercel:

1. Push the repo to GitHub
2. Import the project into Vercel
3. Use the default Vite build settings
4. Deploy

The deployed app should be publicly accessible and work end-to-end once a Groq API key is pasted in.

## Assignment Alignment Notes

How this implementation maps to the assignment:

- Mic + transcript: implemented
- 30s transcript/suggestion refresh: implemented
- Manual refresh: implemented
- Exactly 3 suggestions per batch: implemented
- Suggestion diversity by context: implemented
- Click suggestion → detailed answer in chat: implemented
- Direct user chat questions: implemented
- Full-session export with timestamps: implemented
- Settings for prompts and tuning: implemented
- Groq models per assignment: implemented

Current note:

- Detailed answers intentionally use a smarter relevance-based context strategy rather than blindly sending the entire transcript every time. This keeps the answer grounded while improving token efficiency on longer sessions.

## Scripts

```bash
npm run dev
npm run build
npm run lint
npm run preview
```
