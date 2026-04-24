const SUPPORTED_MIME_TYPES = [
  'audio/webm;codecs=opus',
  'audio/webm',
  'audio/ogg;codecs=opus',
  'audio/mp4',
];

const WHISPER_COMPATIBLE_TYPES = new Set([
  'audio/flac',
  'audio/mp3',
  'audio/mp4',
  'audio/mpeg',
  'audio/mpga',
  'audio/m4a',
  'audio/ogg',
  'audio/wav',
  'audio/webm',
]);

let mediaRecorder = null;
let mediaStream = null;
let recordingMimeType = 'audio/webm';
let chunkQueue = [];
let chunkWaiters = [];
let chunkIntervalId = null;
let chunkDurationMs = 30000;
let stopPromise = null;
let stopResolver = null;
let isStopping = false;

function ensureBrowserSupport() {
  if (typeof window === 'undefined' || !navigator?.mediaDevices?.getUserMedia) {
    throw new Error('Audio recording is not supported in this browser.');
  }

  if (typeof MediaRecorder === 'undefined') {
    throw new Error('MediaRecorder is not available in this browser.');
  }
}

function getMicrophoneConstraints() {
  return {
    audio: {
      echoCancellation: true,
      noiseSuppression: true,
      autoGainControl: true,
    },
  };
}

function normalizePermissionError(error) {
  if (error?.name === 'NotAllowedError' || error?.name === 'SecurityError') {
    return new Error('Microphone access was denied. Please allow microphone permission in your browser and try again.');
  }

  if (error?.name === 'NotFoundError' || error?.name === 'DevicesNotFoundError') {
    return new Error('No microphone was found on this device.');
  }

  if (error?.name === 'NotReadableError' || error?.name === 'TrackStartError') {
    return new Error('The microphone is busy or unavailable right now.');
  }

  return new Error(error?.message || 'Unable to access the microphone.');
}

export async function getMicrophonePermissionState() {
  ensureBrowserSupport();

  if (!navigator.permissions?.query) {
    return 'prompt';
  }

  try {
    const status = await navigator.permissions.query({ name: 'microphone' });
    return status.state;
  } catch {
    return 'prompt';
  }
}

export async function requestMicrophonePermission() {
  ensureBrowserSupport();

  const currentState = await getMicrophonePermissionState();
  if (currentState === 'granted') {
    return 'granted';
  }

  try {
    const permissionStream = await navigator.mediaDevices.getUserMedia(getMicrophoneConstraints());
    permissionStream.getTracks().forEach((track) => track.stop());
    return 'granted';
  } catch (error) {
    throw normalizePermissionError(error);
  }
}

function dequeueChunk(blob) {
  if (chunkWaiters.length > 0) {
    const waiters = [...chunkWaiters];
    chunkWaiters = [];
    waiters.forEach((waiter) => waiter(blob));
    return;
  }

  chunkQueue.push(blob);
}

function resetChunkInterval() {
  if (chunkIntervalId) {
    clearInterval(chunkIntervalId);
    chunkIntervalId = null;
  }

  if (mediaRecorder && mediaRecorder.state === 'recording') {
    chunkIntervalId = window.setInterval(() => {
      try {
        mediaRecorder.requestData();
      } catch {
        // ignore transient requestData failures while recorder state changes
      }
    }, chunkDurationMs);
  }
}

function cleanupRecorder() {
  if (chunkIntervalId) {
    clearInterval(chunkIntervalId);
    chunkIntervalId = null;
  }

  if (mediaStream) {
    mediaStream.getTracks().forEach((track) => track.stop());
  }

  if (chunkWaiters.length > 0) {
    const waiters = [...chunkWaiters];
    chunkWaiters = [];
    waiters.forEach((waiter) => waiter(null));
  }

  mediaRecorder = null;
  mediaStream = null;
}

function pickMimeType() {
  const match = SUPPORTED_MIME_TYPES.find((type) => MediaRecorder.isTypeSupported(type));
  return match || '';
}

function createBlobFromEvent(data) {
  return new Blob([data], { type: data.type || recordingMimeType });
}

export async function startRecording() {
  ensureBrowserSupport();

  if (mediaRecorder && mediaRecorder.state !== 'inactive') {
    return mediaRecorder;
  }

  try {
    mediaStream = await navigator.mediaDevices.getUserMedia(getMicrophoneConstraints());
  } catch (error) {
    throw normalizePermissionError(error);
  }

  recordingMimeType = pickMimeType() || 'audio/webm';
  mediaRecorder = new MediaRecorder(
    mediaStream,
    recordingMimeType ? { mimeType: recordingMimeType } : undefined,
  );

  chunkQueue = [];
  chunkWaiters = [];
  isStopping = false;
  stopPromise = new Promise((resolve) => {
    stopResolver = resolve;
  });

  mediaRecorder.addEventListener('dataavailable', (event) => {
    if (!event.data || event.data.size === 0) {
      return;
    }

    const blob = createBlobFromEvent(event.data);

    if (isStopping && stopResolver) {
      stopResolver(blob);
      stopResolver = null;
      return;
    }

    dequeueChunk(blob);
  });

  mediaRecorder.addEventListener('stop', () => {
    if (stopResolver) {
      stopResolver(new Blob([], { type: recordingMimeType || 'audio/webm' }));
      stopResolver = null;
    }
    isStopping = false;
    cleanupRecorder();
  });

  mediaRecorder.start();
  resetChunkInterval();
  return mediaRecorder;
}

export async function stopRecording() {
  if (!mediaRecorder || mediaRecorder.state === 'inactive') {
    return new Blob([], { type: recordingMimeType || 'audio/webm' });
  }

  if (chunkIntervalId) {
    clearInterval(chunkIntervalId);
    chunkIntervalId = null;
  }

  isStopping = true;
  mediaRecorder.stop();
  return stopPromise;
}

export function getAudioChunks(duration = 30000) {
  chunkDurationMs = Math.max(5000, Number(duration) || 30000);
  resetChunkInterval();

  return {
    async *[Symbol.asyncIterator]() {
      while (mediaRecorder || chunkQueue.length > 0) {
        if (chunkQueue.length > 0) {
          yield chunkQueue.shift();
          continue;
        }

        if (!mediaRecorder) {
          break;
        }

        const nextChunk = await new Promise((resolve) => {
          chunkWaiters.push(resolve);
        });
        if (!nextChunk) {
          break;
        }
        yield nextChunk;
      }
    },
  };
}

export async function flushCurrentChunk() {
  if (!mediaRecorder || mediaRecorder.state !== 'recording') {
    return null;
  }

  const nextChunk = new Promise((resolve) => {
    chunkWaiters.push(resolve);
  });

  mediaRecorder.requestData();
  return nextChunk;
}

function encodeWav(audioBuffer) {
  const channelCount = audioBuffer.numberOfChannels;
  const sampleRate = audioBuffer.sampleRate;
  const samples = audioBuffer.length;
  const bytesPerSample = 2;
  const blockAlign = channelCount * bytesPerSample;
  const buffer = new ArrayBuffer(44 + samples * blockAlign);
  const view = new DataView(buffer);

  function writeString(offset, value) {
    for (let index = 0; index < value.length; index += 1) {
      view.setUint8(offset + index, value.charCodeAt(index));
    }
  }

  writeString(0, 'RIFF');
  view.setUint32(4, 36 + samples * blockAlign, true);
  writeString(8, 'WAVE');
  writeString(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, channelCount, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * blockAlign, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, 16, true);
  writeString(36, 'data');
  view.setUint32(40, samples * blockAlign, true);

  let offset = 44;
  for (let sampleIndex = 0; sampleIndex < samples; sampleIndex += 1) {
    for (let channelIndex = 0; channelIndex < channelCount; channelIndex += 1) {
      const sample = Math.max(
        -1,
        Math.min(1, audioBuffer.getChannelData(channelIndex)[sampleIndex]),
      );
      view.setInt16(offset, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true);
      offset += bytesPerSample;
    }
  }

  return new Blob([buffer], { type: 'audio/wav' });
}

export async function convertToWav(blob) {
  if (!(blob instanceof Blob) || blob.size === 0) {
    throw new Error('A valid audio blob is required.');
  }

  const normalizedType = blob.type.split(';')[0];
  if (WHISPER_COMPATIBLE_TYPES.has(normalizedType)) {
    return blob;
  }

  const AudioContextClass = window.AudioContext || window.webkitAudioContext;
  if (!AudioContextClass) {
    throw new Error('Audio conversion is not supported in this browser.');
  }

  const arrayBuffer = await blob.arrayBuffer();
  const audioContext = new AudioContextClass();

  try {
    const audioBuffer = await audioContext.decodeAudioData(arrayBuffer.slice(0));
    return encodeWav(audioBuffer);
  } catch {
    throw new Error('Invalid or unsupported audio format.');
  } finally {
    await audioContext.close();
  }
}

export function isRecordingActive() {
  return Boolean(mediaRecorder && mediaRecorder.state === 'recording');
}
