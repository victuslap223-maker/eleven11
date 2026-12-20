import React, { useEffect, useRef, useState } from 'react';
import { Camera, Mic, MicOff, Send, SkipForward, X } from 'lucide-react';
import {
  IMAGE_MAX_BYTES,
  MESSAGE_MAX_LEN,
  VOICE_NOTE_MAX_BYTES,
  validateChatMessage,
} from '../shared/chatLogic';

interface MessageComposerProps {
  placeholder: string;
  helperHint?: string;
  suggestions?: string[];
  active: boolean;
  onSendMessage: (content: string) => Promise<{ ok: boolean; error?: string }>;
  onSendMedia: (
    type: 'image' | 'audio',
    content: string
  ) => Promise<{ ok: boolean; error?: string }>;
  onSkip?: () => void;
  onTyping: (isTyping: boolean) => void;
  onError: (message: string | null) => void;
  autoFocusKey?: string | null;
}

export const MessageComposer: React.FC<MessageComposerProps> = ({
  placeholder,
  helperHint,
  suggestions = [],
  active,
  onSendMessage,
  onSendMedia,
  onSkip,
  onTyping,
  onError,
  autoFocusKey,
}) => {
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [recording, setRecording] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [voiceNotePreview, setVoiceNotePreview] = useState<{
    blob: Blob;
    url: string;
  } | null>(null);
  const [mediaBusy, setMediaBusy] = useState(false);

  const composerRef = useRef<HTMLTextAreaElement | null>(null);
  const imageInputRef = useRef<HTMLInputElement | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const mediaChunksRef = useRef<Blob[]>([]);
  const recordingStartedAtRef = useRef<number>(0);

  useEffect(() => {
    return () => {
      const recorder = recorderRef.current;
      if (recorder && recorder.state !== 'inactive') {
        recorder.onstop = null;
        recorder.stop();
      }
      recorder?.stream.getTracks().forEach((track) => track.stop());
    };
  }, []);

  useEffect(() => {
    if (!voiceNotePreview) return;
    return () => URL.revokeObjectURL(voiceNotePreview.url);
  }, [voiceNotePreview]);

  useEffect(() => {
    const textarea = composerRef.current;
    if (!textarea) return;
    textarea.style.height = 'auto';
    const nextHeight = Math.min(textarea.scrollHeight, 128);
    textarea.style.height = `${nextHeight}px`;
    textarea.style.overflowY = textarea.scrollHeight > 128 ? 'auto' : 'hidden';
  }, [draft]);

  useEffect(() => {
    if (!recording) {
      setRecordingSeconds(0);
      return;
    }
    const timer = window.setInterval(() => {
      setRecordingSeconds(Math.floor((Date.now() - recordingStartedAtRef.current) / 1000));
    }, 250);
    return () => window.clearInterval(timer);
  }, [recording]);

  useEffect(() => {
    if (active) {
      if (window.matchMedia('(pointer: fine)').matches) {
        composerRef.current?.focus({ preventScroll: true });
      }
    } else {
      const recorder = recorderRef.current;
      if (recorder) {
        recorder.onstop = null;
        recorder.ondataavailable = null;
        if (recorder.state !== 'inactive') recorder.stop();
        recorder.stream.getTracks().forEach((track) => track.stop());
        recorderRef.current = null;
      }
      setRecording(false);
      setVoiceNotePreview(null);
    }
  }, [active, autoFocusKey]);

  const readFileAsDataUrl = (file: Blob): Promise<string> =>
    new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === 'string') resolve(reader.result);
        else reject(new Error('Could not read the attachment.'));
      };
      reader.onerror = () => reject(new Error('Could not read the attachment.'));
      reader.readAsDataURL(file);
    });

  const handleSend = async (e?: React.FormEvent, message = draft) => {
    e?.preventDefault();
    if (!active || sending) return;

    const check = validateChatMessage(message);
    if (!check.ok) {
      onError(check.error);
      return;
    }

    setSending(true);
    onError(null);
    onTyping(false);

    const res = await onSendMessage(check.content);
    setSending(false);
    if (res.ok) {
      setDraft('');
    } else if (res.error) {
      onError(res.error);
    }
  };

  const handleImageSelected = async (file?: File) => {
    if (!file) return;
    if (!['image/jpeg', 'image/png', 'image/webp', 'image/gif'].includes(file.type)) {
      onError('Choose a JPG, PNG, WebP, or GIF image.');
      return;
    }
    if (file.size > IMAGE_MAX_BYTES) {
      onError('Images must be 1 MB or smaller.');
      return;
    }
    setMediaBusy(true);
    onError(null);
    try {
      const dataUrl = await readFileAsDataUrl(file);
      const result = await onSendMedia('image', dataUrl);
      if (!result.ok) onError(result.error || 'Could not send image.');
    } catch (error) {
      onError(error instanceof Error ? error.message : 'Could not read the image.');
    } finally {
      setMediaBusy(false);
      if (imageInputRef.current) imageInputRef.current.value = '';
    }
  };

  const finishVoiceRecording = () => {
    const recorder = recorderRef.current;
    if (!recorder || recorder.state === 'inactive') return;
    recorder.onstop = () => {
      recorder.stream.getTracks().forEach((track) => track.stop());
      const blob = new Blob(mediaChunksRef.current, {
        type: recorder.mimeType.split(';')[0],
      });
      mediaChunksRef.current = [];
      recorderRef.current = null;
      setRecording(false);
      if (blob.size > VOICE_NOTE_MAX_BYTES) {
        onError('Voice notes must be 500 KB or smaller. Please record a shorter note.');
        return;
      }
      if (blob.size === 0) {
        onError('No audio was recorded.');
        return;
      }
      setVoiceNotePreview({ blob, url: URL.createObjectURL(blob) });
    };
    recorder.stop();
  };

  const cancelVoiceRecording = () => {
    const recorder = recorderRef.current;
    if (recorder) {
      recorder.onstop = null;
      recorder.ondataavailable = null;
      if (recorder.state !== 'inactive') recorder.stop();
      recorder.stream.getTracks().forEach((track) => track.stop());
      recorderRef.current = null;
    }
    mediaChunksRef.current = [];
    setRecording(false);
  };

  const handleVoiceButton = async () => {
    if (recording) {
      finishVoiceRecording();
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      onError('Voice recording is not supported in this browser.');
      return;
    }
    onError(null);
    let stream: MediaStream | null = null;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const supportedTypes = ['audio/webm', 'audio/ogg', 'audio/mp4', 'audio/mpeg', 'audio/wav'];
      const mimeType = supportedTypes.find((type) => MediaRecorder.isTypeSupported(type));
      const recorder = mimeType
        ? new MediaRecorder(stream, { mimeType })
        : new MediaRecorder(stream);
      const actualMimeType = recorder.mimeType.split(';')[0];
      if (!supportedTypes.includes(actualMimeType)) {
        stream.getTracks().forEach((track) => track.stop());
        onError('Voice notes are not supported by this browser.');
        return;
      }
      mediaChunksRef.current = [];
      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) mediaChunksRef.current.push(event.data);
        const totalSize = mediaChunksRef.current.reduce((total, chunk) => total + chunk.size, 0);
        if (totalSize > VOICE_NOTE_MAX_BYTES) {
          onError('Voice note reached the 500 KB limit and was stopped.');
          finishVoiceRecording();
        }
      };
      recorderRef.current = recorder;
      recordingStartedAtRef.current = Date.now();
      recorder.start(250);
      setRecording(true);
    } catch (error) {
      stream?.getTracks().forEach((track) => track.stop());
      onError(error instanceof Error ? error.message : 'Microphone access was not available.');
    }
  };

  const sendVoiceNote = async () => {
    if (!voiceNotePreview || mediaBusy) return;
    setMediaBusy(true);
    onError(null);
    try {
      const dataUrl = await readFileAsDataUrl(voiceNotePreview.blob);
      const result = await onSendMedia('audio', dataUrl);
      if (result.ok) setVoiceNotePreview(null);
      else onError(result.error || 'Could not send voice note.');
    } catch (error) {
      onError(error instanceof Error ? error.message : 'Could not read the voice note.');
    } finally {
      setMediaBusy(false);
    }
  };

  return (
    <form
      onSubmit={handleSend}
      className="shrink-0 border-t border-zinc-200/80 bg-white/95 px-2.5 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] backdrop-blur-sm dark:border-zinc-800 dark:bg-black/95 sm:px-6"
    >
      <input
        ref={imageInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp,image/gif"
        className="hidden"
        onChange={(event) => void handleImageSelected(event.target.files?.[0])}
      />
      {active && !draft && !recording && !voiceNotePreview && suggestions.length > 0 && (
        <div
          role="group"
          aria-label="Suggested conversation starters"
          className="mx-auto mb-2 flex max-w-3xl flex-wrap gap-2"
        >
          {suggestions.map((suggestion) => (
            <button
              key={suggestion}
              type="button"
              disabled={!active || sending}
              onClick={() => {
                setDraft(suggestion);
                onError(null);
                void handleSend(undefined, suggestion);
              }}
              className="min-h-10 rounded-full border border-zinc-200 bg-zinc-50 px-3.5 text-sm font-medium text-zinc-800 transition-colors hover:bg-zinc-100 disabled:cursor-not-allowed disabled:opacity-50 dark:border-orange-500/30 dark:bg-black dark:text-zinc-100 dark:hover:border-orange-400/60 dark:hover:bg-orange-950/40 cursor-pointer"
            >
              {suggestion}
            </button>
          ))}
        </div>
      )}
      {recording && (
        <div
          role="status"
          aria-live="polite"
          className="mx-auto mb-3 flex max-w-3xl flex-wrap items-center gap-3 rounded-xl border border-red-200 bg-red-50 px-3 py-2.5 text-red-800 dark:border-red-900/70 dark:bg-red-950/30 dark:text-red-200"
        >
          <span
            className="voice-recording-indicator h-2.5 w-2.5 shrink-0 rounded-full bg-red-500"
            aria-hidden="true"
          />
          <span className="shrink-0 text-xs font-semibold tabular-nums">
            Recording {String(Math.floor(recordingSeconds / 60)).padStart(2, '0')}:
            {String(recordingSeconds % 60).padStart(2, '0')}
          </span>
          <span
            className="voice-waveform flex min-w-[100px] flex-1 items-center gap-1"
            aria-hidden="true"
          >
            {Array.from({ length: 24 }, (_, index) => (
              <span
                key={index}
                className="voice-wave-bar"
                style={{
                  height: `${18 + ((index * 19) % 54)}%`,
                  animationDelay: `${-((index % 8) * 0.12)}s`,
                }}
              />
            ))}
          </span>
          <button
            type="button"
            onClick={finishVoiceRecording}
            className="min-h-9 rounded-lg bg-red-600 px-3 text-xs font-semibold text-white hover:bg-red-700 cursor-pointer"
          >
            Stop & Preview
          </button>
          <button
            type="button"
            onClick={cancelVoiceRecording}
            aria-label="Discard recording"
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-red-200 hover:bg-red-100 dark:border-red-800 dark:hover:bg-red-900/50 cursor-pointer"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      )}
      {voiceNotePreview && (
        <div className="mx-auto mb-3 flex max-w-3xl flex-wrap items-center gap-2.5 rounded-xl border border-zinc-200 bg-zinc-50 p-2.5 dark:border-zinc-800 dark:bg-black">
          <audio
            controls
            preload="metadata"
            src={voiceNotePreview.url}
            aria-label="Preview voice note"
            className="min-w-[180px] flex-1"
          />
          <button
            type="button"
            onClick={() => void sendVoiceNote()}
            disabled={mediaBusy}
            className="inline-flex min-h-10 items-center gap-1.5 rounded-lg bg-zinc-900 px-3.5 text-xs font-semibold text-white hover:bg-zinc-800 disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-white cursor-pointer"
          >
            <Send className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{mediaBusy ? 'Sending...' : 'Send voice note'}</span>
          </button>
          <button
            type="button"
            onClick={() => setVoiceNotePreview(null)}
            disabled={mediaBusy}
            aria-label="Discard voice note"
            className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-zinc-300 text-zinc-600 hover:bg-zinc-100 disabled:opacity-50 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800 cursor-pointer"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      )}
      <div       className="mx-auto flex w-full min-w-0 max-w-3xl items-center gap-1.5 sm:gap-2">
        <button
          type="button"
          onClick={() => imageInputRef.current?.click()}
          disabled={mediaBusy || recording || Boolean(voiceNotePreview)}
          aria-label="Share view-once image"
          className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-sky-200 bg-sky-50 text-sky-700 hover:bg-sky-100 dark:border-sky-900/70 dark:bg-sky-950/40 dark:text-sky-300 dark:hover:bg-sky-950/70 disabled:opacity-40 transition-colors cursor-pointer sm:h-11 sm:w-11"
        >
          <Camera className="h-4 w-4" aria-hidden="true" />
        </button>
        <button
          type="button"
          onClick={() => void handleVoiceButton()}
          disabled={mediaBusy || Boolean(voiceNotePreview)}
          aria-label={recording ? 'Stop recording voice note' : 'Record voice note'}
          className={`inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border transition-colors disabled:opacity-40 cursor-pointer sm:h-11 sm:w-11 ${
            recording
              ? 'border-red-300 bg-red-50 text-red-700 dark:border-red-800 dark:bg-red-950/40 dark:text-red-300'
              : 'border-violet-200 bg-violet-50 text-violet-700 hover:bg-violet-100 dark:border-violet-900/70 dark:bg-violet-950/40 dark:text-violet-300 dark:hover:bg-violet-950/70'
          }`}
        >
          {recording ? (
            <MicOff className="h-4 w-4" aria-hidden="true" />
          ) : (
            <Mic className="h-4 w-4" aria-hidden="true" />
          )}
        </button>
        {onSkip && (
          <button
            type="button"
            onClick={onSkip}
            aria-label="Skip this chat and find another"
            title="Skip this chat and find another"
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-orange-200 bg-orange-50 text-orange-700 transition-colors hover:bg-orange-100 dark:border-orange-900/70 dark:bg-orange-950/40 dark:text-orange-300 dark:hover:bg-orange-950/70 sm:h-11 sm:w-auto sm:gap-1.5 sm:px-3"
          >
            <SkipForward className="h-4 w-4" aria-hidden="true" />
            <span className="hidden sm:inline">Skip</span>
          </button>
        )}
        <div className="relative min-w-0 flex-1">
          <label htmlFor="chat-message-input" className="sr-only">
            Message
          </label>
          <textarea
            ref={composerRef}
            id="chat-message-input"
            rows={1}
            maxLength={MESSAGE_MAX_LEN}
            value={draft}
            onChange={(e) => {
              const val = e.target.value;
              setDraft(val);
              onError(null);
              onTyping(val.trim().length > 0);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                void handleSend();
              }
            }}
            placeholder={placeholder}
            className="block h-11 w-full min-h-11 max-h-32 box-border resize-none appearance-none rounded-xl border border-zinc-200 bg-zinc-50 px-2.5 py-2.5 leading-5 text-base text-zinc-900 placeholder:text-zinc-400 focus:border-zinc-400 focus:bg-white focus:outline-none dark:border-zinc-800 dark:bg-black dark:text-zinc-100 dark:placeholder:text-zinc-500 dark:focus:border-zinc-600 transition-colors sm:px-3.5"
          />
          <span className="pointer-events-none absolute right-3 bottom-2.5 font-mono text-[11px] tabular-nums text-zinc-400 dark:text-zinc-500">
            {draft.length}/{MESSAGE_MAX_LEN}
          </span>
        </div>

        <button
          type="submit"
          disabled={!draft.trim() || sending}
          aria-label="Send message"
          className="inline-flex h-10 w-10 shrink-0 items-center justify-center gap-1.5 rounded-xl bg-[#ed6508] px-2 text-sm font-semibold text-white hover:bg-[#cf4d00] disabled:opacity-40 transition-colors dark:bg-[#ff8738] dark:text-white dark:hover:bg-[#ffa45f] cursor-pointer sm:h-11 sm:w-auto sm:px-4"
        >
          <Send className="h-4 w-4" aria-hidden="true" />
          <span className="hidden sm:inline">Send</span>
        </button>
      </div>
      {(recording || voiceNotePreview || mediaBusy || helperHint) && (
        <div className="mx-auto mt-1.5 max-w-3xl text-[11px] text-zinc-500 dark:text-zinc-400">
          {recording
            ? 'Recording voice note — stop to preview, then send.'
            : voiceNotePreview
              ? 'Preview the voice note before sending, or discard it.'
              : mediaBusy
                ? 'Sending attachment...'
                : helperHint}
        </div>
      )}
    </form>
  );
};
