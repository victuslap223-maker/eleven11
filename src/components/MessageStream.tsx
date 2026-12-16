import React, { useEffect, useRef } from 'react';
import { Eye, EyeOff, Mic, RotateCcw, UserCheck } from 'lucide-react';
import { formatTime } from '../shared/chatLogic';
import type { ChatMessageItem } from '../types/chat';

interface MessageStreamProps {
  messages: ChatMessageItem[];
  partnerName: string;
  partnerTyping: boolean;
  emptyTitle?: string;
  emptySubtitle?: string;
  onViewImage: (message: ChatMessageItem) => void;
}

const VoiceMessage: React.FC<{ message: ChatMessageItem }> = ({ message }) => {
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const replay = () => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.currentTime = 0;
    void audio.play();
  };

  return (
    <div className="w-full min-w-0">
      <div className="flex items-center gap-2 text-xs font-semibold">
        <Mic className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span>{message.isSelf ? 'Voice message sent' : 'Incoming voice message'}</span>
      </div>
      <audio
        ref={audioRef}
        controls
        preload="metadata"
        src={message.content}
        aria-label={`${message.isSelf ? 'Your' : `${message.senderName}'s`} voice message`}
        className="mt-2 w-full"
      >
        Your browser does not support audio playback.
      </audio>
      <div className="mt-2 flex items-center gap-2">
        <button
          type="button"
          onClick={replay}
          className="inline-flex min-h-8 items-center gap-1.5 rounded-lg border border-current/20 px-2.5 text-xs font-medium opacity-85 transition hover:opacity-100 cursor-pointer"
        >
          <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
          Replay
        </button>
      </div>
    </div>
  );
};

export const MessageStream: React.FC<MessageStreamProps> = ({
  messages,
  partnerName,
  partnerTyping,
  emptyTitle = 'Start the conversation',
  emptySubtitle = 'Messages stay private and auto-delete after 30 minutes.',
  onViewImage,
}) => {
  const endRef = useRef<HTMLDivElement | null>(null);
  const hasConversationMessages = messages.some((message) => message.kind !== 'system');

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, partnerTyping]);

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-4">
      {!hasConversationMessages && (
        <div className="my-8 flex flex-col items-center justify-center px-6 py-8 text-center sm:my-12">
          <p className="mt-4 font-display text-lg font-semibold text-zinc-900 dark:text-zinc-100">
            {emptyTitle}
          </p>
          <p className="mt-2 max-w-sm text-sm leading-relaxed text-zinc-500 dark:text-zinc-400">
            {emptySubtitle}
          </p>
        </div>
      )}

      {messages.map((msg) => {
        if (msg.kind === 'system') {
          return (
            <div
              key={msg.id}
              className="my-2 flex items-center justify-center animate-elevn-fade-up"
            >
              <span className="inline-flex items-center gap-2 rounded-full border border-zinc-200/80 bg-white/80 px-3 py-1 text-xs text-zinc-600 shadow-2xs dark:border-zinc-800 dark:bg-black dark:text-zinc-400">
                <UserCheck
                  className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400"
                  aria-hidden="true"
                />
                <span>{msg.content}</span>
              </span>
            </div>
          );
        }

        return (
          <div
            key={msg.id}
            className={`flex flex-col animate-elevn-fade-up ${
              msg.isSelf ? 'items-end' : 'items-start'
            }`}
          >
            <div className="mb-1 flex items-center gap-2 px-1 text-[11px] text-zinc-500 dark:text-zinc-400">
              <span className="font-medium text-zinc-700 dark:text-zinc-300">
                {msg.isSelf ? 'You' : msg.senderName}
              </span>
              <span aria-hidden="true">·</span>
              <time className="font-mono tabular-nums">{formatTime(msg.createdAt)}</time>
            </div>

            <div
              className={`max-w-[90%] sm:max-w-[72%] rounded-2xl px-4 py-3 text-base leading-7 whitespace-pre-wrap break-words shadow-2xs ${
                msg.isSelf
                  ? 'rounded-br-sm bg-zinc-900 text-white dark:bg-[#ed6508] dark:text-white'
                  : 'rounded-bl-sm border border-zinc-200/90 bg-white text-zinc-900 dark:border-zinc-800 dark:bg-black dark:text-zinc-100'
              }`}
            >
              {msg.kind === 'image' ? (
                msg.mediaExpired ? (
                  <span className="inline-flex items-center gap-2 text-xs opacity-75">
                    <EyeOff className="h-4 w-4" aria-hidden="true" />
                    Image viewed and expired
                  </span>
                ) : msg.isSelf ? (
                  <div>
                    <img
                      src={msg.content}
                      alt="Shared view-once image"
                      className="max-h-64 max-w-full rounded-lg object-contain"
                    />
                    <span className="mt-1.5 block text-[11px] opacity-75">View once</span>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => onViewImage(msg)}
                    className="inline-flex items-center gap-2 font-medium hover:underline cursor-pointer"
                  >
                    <Eye className="h-4 w-4" aria-hidden="true" />
                    View image once
                  </button>
                )
              ) : msg.kind === 'audio' ? (
                <VoiceMessage message={msg} />
              ) : (
                msg.content
              )}
            </div>
          </div>
        );
      })}

      {partnerTyping && (
        <div
          data-testid="typing-indicator"
          role="status"
          aria-live="polite"
          className="flex items-start px-1 pt-1 animate-elevn-fade-up"
        >
          <span className="sr-only">{partnerName} is typing</span>
          <span
            aria-hidden="true"
            className="inline-flex min-h-11 items-center gap-1.5 rounded-[1.4rem] rounded-bl-md border border-zinc-200 bg-white px-4 shadow-sm dark:border-zinc-800 dark:bg-black"
          >
            <span className="h-2 w-2 rounded-full bg-orange-500 animate-typing-dot" />
            <span
              className="h-2 w-2 rounded-full bg-orange-500 animate-typing-dot"
              style={{ animationDelay: '0.15s' }}
            />
            <span
              className="h-2 w-2 rounded-full bg-orange-500 animate-typing-dot"
              style={{ animationDelay: '0.3s' }}
            />
          </span>
        </div>
      )}

      <div ref={endRef} />
    </div>
  );
};
