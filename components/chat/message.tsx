import { memo } from 'react';
import { AssistantMarkdown } from './assistant-markdown';
import { StackMark } from './recruiter-landing';
import type { PublicChatStatus } from '@/lib/chat-types';
import { t, type Locale } from '@/lib/i18n';

type MessageProps = {
  role: string;
  children: string;
  locale: Locale;
  isStreaming?: boolean;
  status?: PublicChatStatus | null;
};

export const Message = memo(function Message({
  role, children, locale, isStreaming, status,
}: MessageProps) {
  if (role === 'user') {
    return <p className="interview-question" aria-label={t(locale, 'chat.you')}>{children}</p>;
  }

  return (
    <article className="interview-answer">
      <h2><StackMark />{t(locale, 'chat.assistant')}</h2>
      <AssistantMarkdown isStreaming={isStreaming}>{children}</AssistantMarkdown>
      {status && (
        <p className="interview-note" role="status">
          {t(locale, status.kind === 'partial' ? 'chat.degraded.partial'
            : status.kind === 'cache_hit' ? 'chat.degraded.cacheHit' : 'chat.degraded.fallback')}
        </p>
      )}
    </article>
  );
});
