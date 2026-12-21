import { useState } from 'react';
import { t, type Locale } from '@/lib/i18n';

const topics = {
  profile: {
    icon: 'M3 7h18v14H3z M8 7V4h8v3 M3 12q9 4 18 0 M12 13v3',
    questions: ['prompt.profile', 'followup.collaboration', 'followup.growth'],
  },
  impact: {
    icon: 'M3 6a1 1 0 0 1 1-1h5l3 3h8a1 1 0 0 1 1 1v10H3z M3 11h18',
    questions: ['prompt.impact', 'followup.recentProject', 'followup.challenge'],
  },
  stack: {
    icon: 'm7 6-6 6 6 6m10-12 6 6-6 6M14 4l-4 16',
    questions: ['prompt.stack', 'followup.fullStack', 'followup.data'],
  },
};

type Topic = keyof typeof topics;

export function StackMark() {
  return (
    <svg className="stack-mark" viewBox="0 0 40 40" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinejoin="round" strokeLinecap="round" aria-hidden="true">
      <path d="m3 12 17-9 17 9-17 9z" fill="currentColor" fillOpacity=".1" />
      <path d="m3 20 17 9 17-9M3 28l17 9 17-9" />
    </svg>
  );
}

export function RecruiterLanding({ locale, onSubmitPrompt }: {
  locale: Locale;
  onSubmitPrompt: (prompt: string) => void;
}) {
  const [selected, setSelected] = useState<Topic>('profile');

  return (
    <section className="interview-intro" aria-labelledby="interview-heading">
      <StackMark />
      <h2 id="interview-heading">{t(locale, 'chat.welcome')}</h2>
      <p>{t(locale, 'chat.emptyBody')}</p>
      <div className="interview-topics" role="group" aria-label={t(locale, 'chat.suggestionsLabel')}>
        {(Object.keys(topics) as Topic[]).map((topic) => (
          <button key={topic} type="button" aria-pressed={topic === selected} onClick={() => setSelected(topic)}>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" aria-hidden="true">
              <path d={topics[topic].icon} />
            </svg>
            {t(locale, `chat.promptCategory.${topic}`)}
          </button>
        ))}
      </div>
      <div className="interview-options" key={selected} aria-live="polite">
        {topics[selected].questions.map((key) => {
          const question = t(locale, `chat.${key}`);
          return (
            <button key={key} type="button" onClick={() => onSubmitPrompt(question)}>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
                <path d="M5 4v9h15m-5-5 5 5-5 5" />
              </svg>
              {question}
            </button>
          );
        })}
      </div>
    </section>
  );
}
