import { useEffect } from 'react';
import { motion } from 'motion/react';
import { Bookmark, Heart, Lock, LogIn, MessageSquare, X } from 'lucide-react';
import type { AppLanguage } from '../types/vibeatlas';
import type { EngagementAction } from '../lib/engagementAuth';
import { UI_STRINGS } from '../data/i18n';
import { playUiSound } from '../lib/soundEffects';

export interface AuthRequiredPromptState {
  action: EngagementAction;
  projectName?: string;
}

interface AuthRequiredModalProps {
  prompt: AuthRequiredPromptState | null;
  language: AppLanguage;
  onSignIn: () => void;
  onClose: () => void;
}

export function AuthRequiredModal({
  prompt,
  language,
  onSignIn,
  onClose,
}: AuthRequiredModalProps) {
  useEffect(() => {
    if (!prompt) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [prompt, onClose]);

  if (!prompt) return null;

  const copy = UI_STRINGS[language].authGate;
  const isLike = prompt.action === 'like' || prompt.action === 'comment_like';
  const isComment = prompt.action === 'comment';
  const title =
    prompt.action === 'like'
      ? copy.likeTitle
      : prompt.action === 'comment'
        ? copy.commentTitle
        : prompt.action === 'comment_like'
          ? copy.commentLikeTitle
          : copy.bookmarkTitle;
  const body =
    prompt.action === 'like'
      ? copy.likeBody
      : prompt.action === 'comment'
        ? copy.commentBody
        : prompt.action === 'comment_like'
          ? copy.commentLikeBody
          : copy.bookmarkBody;

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.15 }}
      data-testid="auth-required-dialog"
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-required-title"
      className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/65 p-4 backdrop-blur-[2px]"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          playUiSound('close');
          onClose();
        }
      }}
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.95, y: 10 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ type: 'spring', stiffness: 380, damping: 28 }}
        className="w-full max-w-md overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900"
      >
        <div className="flex items-start justify-between gap-3 border-b border-slate-100 px-5 py-4 dark:border-slate-800">
          <div className="flex items-center gap-3">
            <span
              className={`inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border ${
                isLike
                  ? 'border-rose-200 bg-rose-50 text-rose-600 dark:border-rose-900/70 dark:bg-rose-950/60 dark:text-rose-300'
                  : isComment
                    ? 'border-blue-200 bg-blue-50 text-blue-700 dark:border-blue-900/70 dark:bg-blue-950/60 dark:text-blue-300'
                    : 'border-sky-200 bg-sky-50 text-sky-700 dark:border-sky-900/70 dark:bg-sky-950/60 dark:text-sky-300'
              }`}
            >
              {isLike ? (
                <Heart className="h-5 w-5 fill-current" aria-hidden="true" />
              ) : isComment ? (
                <MessageSquare className="h-5 w-5" aria-hidden="true" />
              ) : (
                <Bookmark className="h-5 w-5 fill-current" aria-hidden="true" />
              )}
            </span>
            <div>
              <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-700 dark:text-amber-300">
                <Lock className="h-3 w-3" aria-hidden="true" />
                <span>{copy.signInRequiredTooltip}</span>
              </span>
              <h2
                id="auth-required-title"
                className="mt-0.5 text-base font-bold text-slate-900 dark:text-white"
              >
                {title}
              </h2>
            </div>
          </div>

          <button
            type="button"
            aria-label={copy.cancelButton}
            onClick={() => {
              playUiSound('close');
              onClose();
            }}
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-slate-200 text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-800 dark:border-slate-700 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-200"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="space-y-4 px-5 py-4">
          {prompt.projectName && (
            <div className="rounded-xl border border-slate-200/80 bg-slate-50 px-3.5 py-2.5 text-xs dark:border-slate-800 dark:bg-slate-950/70">
              <span className="text-slate-500 dark:text-slate-400">
                {copy.projectContextPrefix}:{' '}
              </span>
              <span className="font-semibold text-slate-900 dark:text-white">
                {prompt.projectName}
              </span>
            </div>
          )}

          <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-300">{body}</p>
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-100 bg-slate-50/70 px-5 py-3.5 dark:border-slate-800 dark:bg-slate-950/60">
          <button
            type="button"
            data-testid="auth-gate-cancel-btn"
            onClick={() => {
              playUiSound('close');
              onClose();
            }}
            className="inline-flex h-9 items-center rounded-xl border border-slate-300 bg-white px-4 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            {copy.cancelButton}
          </button>
          <button
            type="button"
            data-testid="auth-gate-signin-btn"
            onClick={() => {
              playUiSound('tap');
              onClose();
              onSignIn();
            }}
            className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-blue-700 px-4 text-xs font-semibold text-white shadow-sm transition-colors hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500"
          >
            <LogIn className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{copy.signInButton}</span>
          </button>
        </div>
      </motion.div>
    </motion.div>
  );
}
