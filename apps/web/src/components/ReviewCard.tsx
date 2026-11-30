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

export function ReviewCard({ review, showBranch, onChange }: { review: ReviewItem; showBranch: boolean; onChange: () => void }) {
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
  return (
    <article className={`panel p-4 sm:p-5 ${bad && !review.replyComment ? 'border-l-4 border-l-chilli' : ''}`} id={`review-${review.id}`}>
      <header className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex items-center gap-3">
          {review.reviewerPhotoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={review.reviewerPhotoUrl} alt="" className="size-9 rounded-full" referrerPolicy="no-referrer" />
          ) : (
            <span className="grid size-9 place-items-center rounded-full bg-paper font-bold text-slate" aria-hidden="true">
              {(review.reviewerName ?? '?')[0]}
            </span>
          )}
          <div>
            <p className="font-semibold leading-tight">{review.reviewerName ?? 'Anonymous'}</p>
            <p className="text-sm text-slate">
              {timeAgo(review.reviewedAt)}
              {showBranch && `, ${review.locationName}`}
            </p>
          </div>
        </div>
        <Stars value={review.rating} size={18} />
      </header>

      {review.comment ? (
        <p className="mt-3 max-w-prose whitespace-pre-line">{review.comment}</p>
      ) : (
        <p className="mt-3 text-slate">Rating only, no text.</p>
      )}

      {(review.topics?.length || review.staffMentioned?.length) && (
        <p className="mt-2 flex flex-wrap gap-1.5">
          {review.topics?.map((t) => (
            <Chip key={t} tone="muted">
              {t.replace('_', ' ')}
            </Chip>
          ))}
          {review.staffMentioned?.map((s) => (
            <Chip key={s} tone="info">
              {s}
            </Chip>
          ))}
        </p>
      )}

      {review.replyComment ? (
        <div className="mt-4 border-l-2 border-leaf pl-3">
          <p className="text-sm font-semibold text-leaf">
            {review.replySource === 'auto' ? 'Auto-replied' : review.replySource === 'google' ? 'Replied on Google' : 'Replied'}{' '}
            {review.repliedAt && timeAgo(review.repliedAt)}
          </p>
          <p className="whitespace-pre-line text-sm">{review.replyComment}</p>
        </div>
      ) : !open ? (
        <div className="mt-4 flex flex-wrap gap-2">
          <button className="btn-primary py-2 text-sm" onClick={() => draft()} disabled={busy !== null}>
            Draft reply with AI
          </button>
          <button className="btn-ghost text-sm" onClick={() => setOpen(true)}>
            Write it myself
          </button>
        </div>
      ) : (
        <div className="mt-4 rounded-[var(--radius-field)] bg-paper p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label htmlFor={`reply-${review.id}`} className="text-sm font-semibold">
              Your reply
            </label>
            <div className="flex gap-1" role="group" aria-label="Rewrite in">
              {LANGS.map(([v, l]) => (
                <button
                  key={v}
                  type="button"
                  disabled={busy !== null}
                  onClick={() => draft(v)}
                  aria-pressed={lang === v}
                  className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${lang === v ? 'bg-ink text-white' : 'border border-line bg-card text-slate hover:text-ink'}`}
                >
                  {l}
                </button>
              ))}
            </div>
          </div>
          <textarea
            id={`reply-${review.id}`}
            className="field mt-2 min-h-28"
            value={busy === 'draft' ? 'Writing…' : text}
            onChange={(e) => setText(e.target.value)}
            disabled={busy === 'draft'}
            maxLength={4096}
          />
          {error && (
            <p role="alert" className="mt-2 text-sm text-chilli">
              {error}
            </p>
          )}
          <div className="mt-3 flex flex-wrap items-center gap-2">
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
            <button className="btn-ghost text-sm" onClick={() => setOpen(false)}>
              Close
            </button>
          </div>
        </div>
      )}
    </article>
  );
}
