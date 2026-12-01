import { useEffect, useState } from 'react';
import { Check, Copy, Link2, Share2, X } from 'lucide-react';
import type { AppLanguage, CatalogProject } from '../types/vibeatlas';
import { UI_STRINGS } from '../data/i18n';
import { playUiSound } from '../lib/soundEffects';
import {
  buildProjectShareUrl,
  buildPromotionCopy,
  buildQuickTweetTemplate,
  buildTweetIntentUrl,
} from '../lib/submissionPromotion';

interface ProjectShareInlinePanelProps {
  project: CatalogProject;
  language: AppLanguage;
  initialCopiedLink?: boolean;
  onClose: () => void;
}

export async function copyShareTextSafely(text: string): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fallback below
    }
  }
  if (typeof document === 'undefined') return false;
  try {
    const el = document.createElement('textarea');
    el.value = text;
    el.setAttribute('readonly', '');
    el.style.position = 'fixed';
    el.style.opacity = '0';
    document.body.appendChild(el);
    el.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(el);
    return ok;
  } catch {
    return false;
  }
}

export function ProjectShareInlinePanel({
  project,
  language,
  initialCopiedLink = false,
  onClose,
}: ProjectShareInlinePanelProps) {
  const copy = UI_STRINGS[language].submittedProjects;
  const [copiedState, setCopiedState] = useState<'none' | 'link' | 'pitch'>(
    initialCopiedLink ? 'link' : 'none'
  );

  useEffect(() => {
    if (initialCopiedLink) {
      setCopiedState('link');
    }
  }, [initialCopiedLink, project.id]);

  useEffect(() => {
    if (copiedState === 'none') return;
    const timer = window.setTimeout(() => setCopiedState('none'), 2200);
    return () => window.clearTimeout(timer);
  }, [copiedState]);

  const baseUrl = typeof window !== 'undefined' ? window.location.href : 'https://vibeatlas.app';
  const shareUrl = buildProjectShareUrl(baseUrl, project.slug);
  const promoPitch = buildPromotionCopy(project, language, shareUrl, 'community');
  const tweetHref = buildTweetIntentUrl(buildQuickTweetTemplate(project, language, shareUrl));
  const canUseWebShare =
    typeof navigator !== 'undefined' && typeof navigator.share === 'function';

  const handleNativeShare = async () => {
    if (!canUseWebShare) return;
    try {
      await navigator.share({
        title: project.name,
        text: language === 'ko' && project.taglineKo ? project.taglineKo : project.tagline,
        url: shareUrl,
      });
      playUiSound('sparkle');
    } catch {
      // User dismissed or browser disallowed share sheet; non-fatal
    }
  };

  return (
    <div
      data-testid={`card-share-panel-${project.slug}`}
      className="border-t border-slate-200/80 bg-slate-50/85 p-4 dark:border-slate-800 dark:bg-slate-950/75"
    >
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-900 dark:text-white">
          <Share2 className="h-3.5 w-3.5 text-blue-700 dark:text-sky-400" aria-hidden="true" />
          <span>{copy.shareLinkLabel}</span>
        </span>
        <button
          type="button"
          aria-label={copy.shareClose}
          onClick={() => {
            playUiSound('tap');
            onClose();
          }}
          className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-200"
        >
          <X className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </div>

      <div className="mt-2.5 flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 dark:border-slate-800 dark:bg-slate-900">
        <Link2 className="h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden="true" />
        <input
          type="text"
          readOnly
          aria-label={copy.shareLinkLabel}
          data-testid={`card-share-url-input-${project.slug}`}
          value={shareUrl}
          onFocus={(e) => e.currentTarget.select()}
          className="min-w-0 flex-1 bg-transparent font-mono text-[11px] text-slate-700 focus:outline-none dark:text-slate-300"
        />
      </div>

      <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          data-testid={`card-share-copy-link-${project.slug}`}
          onClick={async () => {
            await copyShareTextSafely(shareUrl);
            playUiSound('sparkle');
            setCopiedState('link');
          }}
          className="inline-flex h-8 items-center gap-1 rounded-xl border border-slate-300 bg-white px-2.5 text-[11px] font-semibold text-slate-800 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800"
        >
          {copiedState === 'link' ? (
            <Check className="h-3 w-3 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
          ) : (
            <Link2 className="h-3 w-3" aria-hidden="true" />
          )}
          <span>{copiedState === 'link' ? copy.shareCopied : copy.shareCopyLink}</span>
        </button>

        <button
          type="button"
          data-testid={`card-share-copy-pitch-${project.slug}`}
          onClick={async () => {
            await copyShareTextSafely(promoPitch);
            playUiSound('sparkle');
            setCopiedState('pitch');
          }}
          className="inline-flex h-8 items-center gap-1 rounded-xl border border-slate-300 bg-white px-2.5 text-[11px] font-medium text-slate-700 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
        >
          {copiedState === 'pitch' ? (
            <Check className="h-3 w-3 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
          ) : (
            <Copy className="h-3 w-3" aria-hidden="true" />
          )}
          <span>{copiedState === 'pitch' ? copy.shareCopied : copy.shareCopyPitch}</span>
        </button>

        <a
          href={tweetHref}
          target="_blank"
          rel="noopener noreferrer"
          data-testid={`card-share-x-link-${project.slug}`}
          onClick={() => playUiSound('tap')}
          className="inline-flex h-8 items-center gap-1 rounded-xl border border-blue-200 bg-blue-50 px-2.5 text-[11px] font-semibold text-blue-800 transition-colors hover:bg-blue-100 dark:border-blue-800 dark:bg-blue-950/60 dark:text-blue-200 dark:hover:bg-blue-900/60"
        >
          <span>{copy.sharePostX}</span>
        </a>

        {canUseWebShare && (
          <button
            type="button"
            data-testid={`card-share-native-${project.slug}`}
            onClick={() => void handleNativeShare()}
            className="inline-flex h-8 items-center gap-1 rounded-xl border border-slate-300 bg-white px-2.5 text-[11px] font-medium text-slate-700 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <Share2 className="h-3 w-3" aria-hidden="true" />
            <span>{copy.shareNative}</span>
          </button>
        )}
      </div>
    </div>
  );
}
