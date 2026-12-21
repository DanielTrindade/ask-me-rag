import { t, type Locale } from '@/lib/i18n';

const githubUrl =
  process.env.NEXT_PUBLIC_GITHUB_URL?.trim() || 'https://github.com/DanielTrindade';
const linkedinUrl = process.env.NEXT_PUBLIC_LINKEDIN_URL?.trim();
const resumeUrl = process.env.NEXT_PUBLIC_RESUME_URL?.trim();

export function ProfileActions({ locale }: { locale: Locale }) {
  const links = [
    { url: githubUrl, label: 'GitHub' },
    { url: linkedinUrl, label: 'LinkedIn' },
    { url: resumeUrl, label: t(locale, 'profile.resume') },
  ];

  return (
    <nav className="profile-actions" aria-label={t(locale, 'profile.actionsLabel')}>
      {links.map(({ url, label }) => url && (
        <a key={label} href={url} target="_blank" rel="noreferrer">
          {label}
          <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="M5 19 19 5M6 5h13v13" />
          </svg>
        </a>
      ))}
    </nav>
  );
}
