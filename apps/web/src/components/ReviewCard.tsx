'use client';

import { useState } from 'react';
import { Chip } from '@/components/Chip';
import { Stars } from '@/components/Stars';
import { api, ApiError } from '@/lib/api';
import { timeAgo } from '@/lib/labels';

export interface ReviewItem {
  id: string;
  reviewerName: string | null;
  reviewerPhotoUrl: string | null;
  rating: number;
  comment: string | null;
  reviewedAt: string;
  replyComment: string | null;
  repliedAt: string | null;
  replySource: 'google' | 'app' | 'auto' | null;
  sentiment: string | null;
  topics: string[] | null;
  staffMentioned: string[] | null;
  locationName: string;
  canPost: boolean;
  draft: string | null;
}

const LANGS = [
  ['en', 'English'],
  ['hinglish', 'Hinglish'],
  ['hi', 'हिंदी'],
] as const;

export function ReviewCard({
  review,
  showBranch,
  onChange,
  highlight = false,
}: {
  review: ReviewItem;
  showBranch: boolean;
  onChange: () => void;
  highlight?: boolean;
}) {
  const [expanded, setExpanded] = useState(false);
  const [text, setText] = useState(review.draft ?? '');
  const [open, setOpen] = useState(!!review.draft);
  const [busy, setBusy] = useState<'draft' | 'post' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [lang, setLang] = useState<string | null>(null);

  async function draft(language?: string) {
    setBusy('draft');
    setError(null);
    setOpen(true);
    try {
      const d = await api<{ text: string; language: string }>(`/reviews/${review.id}/draft`, { body: language ? { language } : {} });
      setText(d.text);
      setLang(d.language);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Couldn’t write a draft.');
    } finally {
      setBusy(null);
    }
  }

  async function post() {
    setBusy('post');
    setError(null);
    try {
      await api(`/reviews/${review.id}/reply`, { body: { text } });
      setOpen(false);
      onChange();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Couldn’t post the reply.');
    } finally {
      setBusy(null);
    }
  }

  async function copy() {
    await navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  const bad = review.rating <= 2;
  const urgent = bad && !review.replyComment;
  const long = (review.comment?.length ?? 0) > 360;
  const name = review.reviewerName ?? 'Anonymous';

  return (
    <article
      id={`review-${review.id}`}
      className={`panel relative overflow-hidden p-4 sm:p-5 ${highlight ? 'ring-2 ring-marigold' : ''}`}
    >
      {urgent && <span className="absolute inset-y-0 left-0 w-1 bg-chilli" aria-hidden="true" />}
      <header className="flex items-start gap-3">
        {review.reviewerPhotoUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={review.reviewerPhotoUrl} alt="" className="size-10 shrink-0 rounded-full object-cover" referrerPolicy="no-referrer" />
        ) : (
          <span className={`grid size-10 shrink-0 place-items-center rounded-full text-base font-bold ${avatarTone(name)}`} aria-hidden="true">
            {initials(name)}
          </span>
        )}
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
            <p className="truncate font-semibold leading-tight">{name}</p>
            <span className="flex items-center gap-2">
              <Stars value={review.rating} size={16} />
              {urgent && <Chip tone="bad">Needs attention</Chip>}
            </span>
          </div>
          <p className="mt-0.5 text-sm text-slate">
            {timeAgo(review.reviewedAt)}
            {showBranch && <>, {review.locationName}</>}
          </p>
        </div>
      </header>

      {review.comment ? (
        <div className="mt-3 sm:pl-[3.25rem]">
          <p className={`max-w-prose whitespace-pre-line ${long && !expanded ? 'line-clamp-4' : ''}`}>{review.comment}</p>
          {long && (
            <button className="mt-1 text-sm font-semibold text-ink underline underline-offset-4" onClick={() => setExpanded((e) => !e)}>
              {expanded ? 'Show less' : 'Read more'}
            </button>
          )}
        </div>
      ) : (
        <p className="mt-3 text-sm text-slate italic sm:pl-[3.25rem]">Left a rating without text.</p>
      )}

      {(review.topics?.length || review.staffMentioned?.length) ? (
        <p className="mt-3 flex flex-wrap gap-1.5 sm:pl-[3.25rem]">
          {review.topics?.map((t) => (
            <Chip key={t} tone={review.sentiment === 'negative' ? 'bad' : review.sentiment === 'positive' ? 'good' : 'muted'}>
              {t.replace(/_/g, ' ')}
            </Chip>
          ))}
          {review.staffMentioned?.map((s) => (
            <Chip key={s} tone="info">
              Staff: {s}
            </Chip>
          ))}
        </p>
      ) : null}

      <div className="mt-4 sm:pl-[3.25rem]">
        {review.replyComment ? (
          <div className="rounded-[var(--radius-field)] bg-leaf-soft/60 px-4 py-3">
            <p className="flex items-center gap-1.5 text-sm font-semibold text-leaf">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M5 12l5 5L20 7" />
              </svg>
              {review.replySource === 'auto' ? 'Auto-replied' : review.replySource === 'google' ? 'Replied on Google' : 'You replied'}
              {review.repliedAt && <span className="font-normal text-slate">, {timeAgo(review.repliedAt)}</span>}
            </p>
            <p className="mt-1 whitespace-pre-line text-sm">{review.replyComment}</p>
          </div>
        ) : !open ? (
          <div className="flex flex-wrap items-center gap-2">
            <button className="btn-primary py-2 text-sm" onClick={() => draft()} disabled={busy !== null}>
              <svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                <path d="M12 2l1.8 5.2L19 9l-5.2 1.8L12 16l-1.8-5.2L5 9l5.2-1.8zM19 14l.9 2.1L22 17l-2.1.9L19 20l-.9-2.1L16 17l2.1-.9z" />
              </svg>
              Draft reply with AI
            </button>
            <button className="btn-ghost text-sm" onClick={() => setOpen(true)}>
              Write it myself
            </button>
          </div>
        ) : (
          <div className="rounded-[var(--radius-field)] border border-line bg-paper p-3 sm:p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label htmlFor={`reply-${review.id}`} className="text-sm font-semibold">
                Your reply
              </label>
              <div className="inline-flex rounded-full border border-line bg-card p-0.5" role="group" aria-label="Rewrite in">
                {LANGS.map(([v, l]) => (
                  <button
                    key={v}
                    type="button"
                    disabled={busy !== null}
                    onClick={() => draft(v)}
                    aria-pressed={lang === v}
                    className={`rounded-full px-2.5 py-0.5 text-xs font-semibold transition-colors ${lang === v ? 'bg-brand text-on-brand shadow-sm' : 'text-slate hover:text-ink'}`}
                  >
                    {l}
                  </button>
                ))}
              </div>
            </div>
            <textarea
              id={`reply-${review.id}`}
              className={`field mt-2 min-h-28 ${busy === 'draft' ? 'animate-pulse' : ''}`}
              value={busy === 'draft' ? 'Writing a reply…' : text}
              onChange={(e) => setText(e.target.value)}
              disabled={busy === 'draft'}
              maxLength={4096}
            />
            <div className="mt-1 text-right text-xs text-slate tabular-nums">{text.length} / 4096</div>
            {error && (
              <p role="alert" className="mt-1 text-sm text-chilli">
                {error}
              </p>
            )}
            <div className="mt-2 flex flex-wrap items-center gap-2">
              {review.canPost ? (
                <button className="btn-primary py-2 text-sm" onClick={post} disabled={busy !== null || !text.trim()}>
                  {busy === 'post' ? 'Posting…' : 'Post reply on Google'}
                </button>
              ) : (
                <span className="text-sm text-slate">Link this branch to Google to post from here.</span>
              )}
              <button className="btn-secondary py-2 text-sm" onClick={copy} disabled={!text.trim()}>
                {copied ? 'Copied' : 'Copy'}
              </button>
              <button className="btn-ghost ml-auto text-sm" onClick={() => setOpen(false)}>
                Cancel
              </button>
            </div>
          </div>
        )}
      </div>
    </article>
  );
}

// Each pair passes 4.5:1 contrast in light and dark themes.
const AVATAR_TONES = ['bg-marigold-soft text-[#92400e] dark:text-marigold', 'bg-leaf-soft text-leaf', 'bg-brand-soft text-brand-ink', 'bg-paper text-ink'];

function avatarTone(name: string) {
  let h = 0;
  for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return AVATAR_TONES[h % AVATAR_TONES.length];
}

function initials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] ?? '?') + (parts.length > 1 ? (parts.at(-1)?.[0] ?? '') : '')).toUpperCase();
}
