'use client';

import { useChat } from '@ai-sdk/react';
import { DefaultChatTransport } from 'ai';
import { type Ref, useEffect, useMemo, useRef, useState } from 'react';
import { AppBrand } from '@/components/brand/app-brand';
import { useToast } from '@/components/ui/toast';
import {
  isPublicChatStatus,
  parsePublicChatStatusMessage,
  publicChatFetch,
  PublicChatRequestError,
  type PortfolioUIMessage,
  type PublicChatStatus,
  type PublicChatStatusKind,
} from '@/lib/chat-types';
import {
  CHAT_CONVERSATION_ID_KEY,
  CHAT_SESSION_KEY,
  LOCALE_STORAGE_KEY,
  createChatConversationId,
  parseStoredMessages,
  restoreOrCreateConversationId,
} from '@/lib/chat-session';
import { pickFollowUps } from '@/lib/follow-ups';
import { t, type Locale } from '@/lib/i18n';
import { DistributedFlow } from './distributed-flow';
import { Message } from './message';
import { ProfileActions } from './profile-actions';
import { RecruiterLanding, StackMark } from './recruiter-landing';

function publicStatusMessage(locale: Locale, kind: PublicChatStatusKind) {
  if (kind === 'temporarily_limited') return t(locale, 'chat.degraded.limited');
  if (kind === 'disabled') return t(locale, 'chat.degraded.disabled');
  if (kind === 'conversation_busy') return t(locale, 'chat.degraded.busy');
  if (kind === 'partial') return t(locale, 'chat.degraded.partial');
  if (kind === 'cache_hit') return t(locale, 'chat.degraded.cacheHit');
  if (kind === 'deterministic_fallback') return t(locale, 'chat.degraded.fallback');
  return t(locale, 'chat.degraded.unavailable');
}

function messagePublicStatus(message: PortfolioUIMessage): PublicChatStatus | null {
  for (const part of message.parts) {
    if (part.type === 'data-chat-status' && isPublicChatStatus(part.data)) {
      return part.data;
    }
  }
  return null;
}

export function Chat() {
  const [locale, setLocale] = useState<Locale>('pt');
  const [input, setInput] = useState('');
  const [publicStatus, setPublicStatus] = useState<PublicChatStatus | null>(null);
  const [hasHydrated, setHasHydrated] = useState(false);
  const editor = useRef<HTMLTextAreaElement>(null);
  const transcript = useRef<HTMLDivElement>(null);
  const followLatest = useRef(true);
  const submitLockRef = useRef(false);
  const [conversationId, setConversationId] = useState(createChatConversationId);
  const transport = useMemo(
    () =>
      new DefaultChatTransport<PortfolioUIMessage>({
        api: '/api/chat',
        fetch: publicChatFetch,
        headers: () => ({
          'accept-language': locale === 'pt' ? 'pt-BR' : 'en',
        }),
        prepareSendMessagesRequest({ messages, body }) {
          return { body: { ...body, conversationId, messages } };
        },
      }),
    [conversationId, locale],
  );
  const toast = useToast();
  const { messages, sendMessage, regenerate, setMessages, status, stop } =
    useChat<PortfolioUIMessage>({
      transport,
      onError: (error) => {
        const nextStatus = error instanceof PublicChatRequestError
          ? {
              kind: error.failure.error,
              retryable: error.failure.retryable,
              resetAt: error.failure.resetAt,
            } satisfies PublicChatStatus
          : parsePublicChatStatusMessage(error.message) ?? {
              kind: 'temporarily_unavailable',
              retryable: true,
            } satisfies PublicChatStatus;
        setPublicStatus(nextStatus);
        toast(publicStatusMessage(locale, nextStatus.kind));
      },
      onFinish: ({ message, isAbort }) => {
        if (!isAbort) return;
        const text = message.parts.reduce(
          (value, part) => (part.type === 'text' ? value + part.text : value),
          '',
        );
        if (text.trim()) setPublicStatus({ kind: 'partial', retryable: false });
      },
    });
  const busy = status === 'submitted' || status === 'streaming';
  const hasMessages = messages.length > 0;
  const lastMessage = messages[messages.length - 1];

  useEffect(() => {
    if (!busy) submitLockRef.current = false;
  }, [busy]);

  useEffect(() => {
    const frame = window.requestAnimationFrame(() => {
      try {
        const savedLocale = window.localStorage.getItem(LOCALE_STORAGE_KEY);
        if (savedLocale === 'pt' || savedLocale === 'en') setLocale(savedLocale);

        const conversationId = restoreOrCreateConversationId(
          window.sessionStorage.getItem(CHAT_CONVERSATION_ID_KEY),
        );
        setConversationId(conversationId);
        window.sessionStorage.setItem(CHAT_CONVERSATION_ID_KEY, conversationId);

        const savedMessages = window.sessionStorage.getItem(CHAT_SESSION_KEY);
        if (savedMessages) {
          const restored = parseStoredMessages(savedMessages);
          if (restored) setMessages(restored);
          else window.sessionStorage.removeItem(CHAT_SESSION_KEY);
        }
      } catch {
        return;
      } finally {
        setHasHydrated(true);
      }
    });

    return () => window.cancelAnimationFrame(frame);
  }, [setMessages]);

  useEffect(() => {
    if (!hasHydrated) return;
    try {
      window.sessionStorage.setItem(CHAT_CONVERSATION_ID_KEY, conversationId);
    } catch {
      // Storage can be unavailable in privacy-restricted contexts.
    }
  }, [conversationId, hasHydrated]);

  useEffect(() => {
    document.documentElement.lang = locale === 'pt' ? 'pt-BR' : 'en';
    if (hasHydrated) {
      try {
        window.localStorage.setItem(LOCALE_STORAGE_KEY, locale);
      } catch {
        // Storage can be unavailable in privacy-restricted contexts.
      }
    }
  }, [hasHydrated, locale]);

  useEffect(() => {
    if (!hasHydrated || busy) return;
    const timer = window.setTimeout(() => {
      try {
        if (messages.length === 0) {
          window.sessionStorage.removeItem(CHAT_SESSION_KEY);
          return;
        }
        window.sessionStorage.setItem(CHAT_SESSION_KEY, JSON.stringify(messages));
      } catch {
        // Keep the chat usable if the browser storage quota is exhausted.
      }
    }, 250);

    return () => window.clearTimeout(timer);
  }, [busy, hasHydrated, messages]);

  const sentQuestions: string[] = [];
  for (const message of messages) {
    if (message.role !== 'user') continue;
    sentQuestions.push(
      message.parts.reduce(
        (text, part) => (part.type === 'text' ? text + part.text : text),
        '',
      ),
    );
  }

  const followUpSuggestions = pickFollowUps(sentQuestions, locale);

  function submitPrompt(value: string) {
    const text = value.trim();
    if (!text || busy || submitLockRef.current) return;
    followLatest.current = true;
    submitLockRef.current = true;
    setPublicStatus(null);
    setInput('');
    void sendMessage({ text }).finally(() => {
      submitLockRef.current = false;
    });
  }

  function startNewConversation() {
    if (busy) stop();
    setMessages([]);
    editor.current?.focus();
    setInput('');
    setPublicStatus(null);
    submitLockRef.current = false;
    const conversationId = createChatConversationId();
    setConversationId(conversationId);
    try {
      window.sessionStorage.removeItem(CHAT_SESSION_KEY);
      window.sessionStorage.setItem(CHAT_CONVERSATION_ID_KEY, conversationId);
    } catch {
      // The in-memory identifier remains valid for this page lifetime.
    }
  }

  function retryLastQuestion(messageId?: string) {
    if (busy || !publicStatus?.retryable) return;
    setPublicStatus(null);
    void regenerate(messageId ? { messageId } : undefined);
  }

  useEffect(() => {
    const panel = transcript.current;
    if (!panel || !followLatest.current) return;
    const questions = panel.querySelectorAll<HTMLElement>('.interview-question');
    const latest = questions.item(questions.length - 1);
    panel.scrollTop = latest ? latest.offsetTop - 20 : panel.scrollHeight;
  }, [messages, busy, publicStatus]);

  return (
    <main className="interview" data-started={hasMessages}>
      <aside className="interview-profile">
        <h1>Daniel <span>Trindade</span></h1>
        <p>{t(locale, 'chat.role')}</p>
        <ProfileActions locale={locale} />
        <DistributedFlow locale={locale} />
      </aside>
      <section className="interview-room" aria-label={t(locale, 'chat.panelTitle')}>
        <header className="interview-toolbar">
          {hasMessages ? (
            <button type="button" className="interview-reset" onClick={startNewConversation}>
              <svg width="18" height="18" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                <path d="M12 4v16M4 12h16" />
              </svg>
              {t(locale, 'chat.newConversation')}
            </button>
          ) : (
            <span className="interview-brand"><AppBrand kind="mark" />{t(locale, 'chat.portfolio')}</span>
          )}
          <div className="portfolio-languages">
            {(['pt', 'en'] as const).map((language) => (
              <button
                type="button"
                key={language}
                lang={language}
                aria-label={language === 'pt' ? 'Português' : 'English'}
                aria-pressed={locale === language}
                onClick={() => setLocale(language)}
              >
                {language.toUpperCase()}
              </button>
            ))}
          </div>
        </header>
        {hasMessages ? (
          <div
            className="interview-transcript"
            role="log"
            aria-label={t(locale, 'chat.panelTitle')}
            ref={transcript}
            onScroll={({ currentTarget }) => {
              followLatest.current = currentTarget.scrollHeight - currentTarget.clientHeight - currentTarget.scrollTop < 64;
            }}
          >
            {messages.map((message) => {
              const partial = message === lastMessage && publicStatus?.kind === 'partial';
              return (
                <Message
                  key={message.id}
                  role={message.role}
                  locale={locale}
                  isStreaming={busy && message === lastMessage && message.role === 'assistant'}
                  status={messagePublicStatus(message) ?? (partial ? publicStatus : null)}
                >
                  {message.parts.map((part) => part.type === 'text' ? part.text : '').join('')}
                </Message>
              );
            })}
            <ChatActions
              busy={busy}
              lastMessage={lastMessage}
              publicStatus={publicStatus}
              locale={locale}
              retryLastQuestion={retryLastQuestion}
              followUpSuggestions={followUpSuggestions}
              submitPrompt={submitPrompt}
            />
          </div>
        ) : (
          <RecruiterLanding locale={locale} onSubmitPrompt={submitPrompt} />
        )}
        <ChatComposer
          editor={editor}
          locale={locale}
          input={input}
          setInput={setInput}
          busy={busy}
          hasMessages={hasMessages}
          submitPrompt={submitPrompt}
          stop={stop}
        />
      </section>
    </main>
  );
}

type ChatComposerProps = {
  editor: Ref<HTMLTextAreaElement>;
  locale: Locale;
  input: string;
  setInput: (input: string) => void;
  busy: boolean;
  hasMessages: boolean;
  submitPrompt: (question: string) => void;
  stop: () => void;
};

function ChatComposer({
  editor, locale, input, setInput, busy, hasMessages, submitPrompt, stop,
}: ChatComposerProps) {
  return (
    <footer className="interview-footer">
      <form
        className="interview-composer"
        aria-label={t(locale, 'chat.composerLabel')}
        onSubmit={(event) => {
          event.preventDefault();
          submitPrompt(input);
        }}
      >
        <textarea
          ref={editor}
          rows={1}
          aria-label={t(locale, 'chat.inputLabel')}
          placeholder={t(locale, 'chat.placeholder')}
          value={input}
          readOnly={busy}
          onChange={(event) => setInput(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
              event.preventDefault();
              submitPrompt(input);
            }
          }}
        />
        {busy ? (
          <button key="stop" type="button" aria-label={t(locale, 'chat.stop')} onClick={() => stop()}>
            <svg viewBox="0 0 24 24" width="21" height="21" fill="currentColor" aria-hidden="true">
              <rect x="5" y="5" width="14" height="14" rx="2" />
            </svg>
          </button>
        ) : (
          <button key="send" type="submit" aria-label={t(locale, 'chat.send')} disabled={!input.trim()}>
            <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
              <path d="M12 20V4m-7 7 7-7 7 7" />
            </svg>
          </button>
        )}
      </form>
      {!hasMessages && <p>{t(locale, 'chat.telemetryNotice')}</p>}
    </footer>
  );
}

type ChatActionsProps = {
  busy: boolean;
  lastMessage?: PortfolioUIMessage;
  publicStatus: PublicChatStatus | null;
  locale: Locale;
  retryLastQuestion: (messageId?: string) => void;
  followUpSuggestions: string[];
  submitPrompt: (question: string) => void;
};

function ChatActions({
  busy, lastMessage, publicStatus, locale, retryLastQuestion, followUpSuggestions, submitPrompt,
}: ChatActionsProps) {
  if (busy) {
    return lastMessage?.role === 'user'
      ? <p className="interview-thinking"><StackMark />{t(locale, 'chat.thinking')}</p>
      : null;
  }

  if (publicStatus) {
    const messageId = lastMessage?.role === 'assistant' ? lastMessage.id : undefined;
    return (
      <div className="interview-error" role="status">
        {lastMessage?.role === 'user' && publicStatusMessage(locale, publicStatus.kind)}
        {publicStatus.retryable && (
          <button type="button" onClick={() => retryLastQuestion(messageId)}>
            {t(locale, 'chat.retry')}
          </button>
        )}
      </div>
    );
  }

  if (lastMessage?.role !== 'assistant' || !followUpSuggestions.length) return null;

  return (
    <section className="interview-followups">
      <h3>{t(locale, 'chat.followupTitle')}</h3>
      {followUpSuggestions.map((question) => (
        <button key={question} type="button" onClick={() => submitPrompt(question)}>{question}</button>
      ))}
    </section>
  );
}
