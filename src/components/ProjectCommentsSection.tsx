import { useMemo, useState, type FormEvent } from 'react';
import { motion } from 'motion/react';
import { Heart, LogIn, MessageSquare, Send, Trash2 } from 'lucide-react';
import type { User } from 'firebase/auth';
import type { AppLanguage, CatalogProject, ProjectCommentRecord } from '../types/vibeatlas';
import { UI_STRINGS } from '../data/i18n';
import {
  canUserDeleteComment,
  computeDisplayCommentLikesCount,
  MAX_COMMENT_LENGTH,
  sortProjectComments,
  validateCommentBody,
  type CommentSortOption,
} from '../lib/projectComments';
import { playUiSound } from '../lib/soundEffects';

interface ProjectCommentsSectionProps {
  project: Pick<CatalogProject, 'id' | 'slug' | 'name' | 'ownerUid'>;
  language: AppLanguage;
  user: User | null;
  isAdmin?: boolean;
  comments: ReadonlyArray<ProjectCommentRecord>;
  likedCommentIds: ReadonlySet<string>;
  firestoreLikedCommentIds: ReadonlySet<string>;
  optimisticCommentLikes?: ReadonlyMap<string, boolean>;
  variant?: 'card' | 'modal';
  onCreateComment: (project: Pick<CatalogProject, 'id' | 'slug' | 'name'>, body: string) => Promise<void>;
  onDeleteComment: (commentId: string) => Promise<void>;
  onToggleCommentLike: (comment: ProjectCommentRecord) => void;
  onSignIn: () => void;
  onRequireAuthForComment?: (projectName: string) => void;
}

function formatCommentDate(iso: string): string {
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return '';
  return new Date(ms).toISOString().slice(0, 10);
}

export function ProjectCommentsSection({
  project,
  language,
  user,
  isAdmin = false,
  comments,
  likedCommentIds,
  firestoreLikedCommentIds,
  optimisticCommentLikes,
  variant = 'card',
  onCreateComment,
  onDeleteComment,
  onToggleCommentLike,
  onSignIn,
  onRequireAuthForComment,
}: ProjectCommentsSectionProps) {
  const copy = UI_STRINGS[language].submittedProjects;
  const authCopy = UI_STRINGS[language].authGate;

  const [draft, setDraft] = useState('');
  const [sort, setSort] = useState<CommentSortOption>('newest');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const sortedComments = useMemo(
    () => sortProjectComments(comments, sort),
    [comments, sort]
  );

  const trimmedLength = draft.trim().length;
  const isOverLimit = trimmedLength > MAX_COMMENT_LENGTH;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (!user) {
      playUiSound('tap');
      if (onRequireAuthForComment) {
        onRequireAuthForComment(project.name);
      } else {
        onSignIn();
      }
      return;
    }

    const validation = validateCommentBody(draft);
    if (!validation.ok) {
      setErrorMsg(
        validation.reason === 'too_long' ? copy.commentErrorTooLong : copy.commentErrorEmpty
      );
      return;
    }

    setSubmitting(true);
    try {
      await onCreateComment(project, validation.body);
      setDraft('');
      playUiSound('sparkle');
    } catch (err) {
      setErrorMsg(err instanceof Error && err.message ? err.message : copy.commentErrorFailed);
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (commentId: string) => {
    if (confirmDeleteId !== commentId) {
      playUiSound('tap');
      setConfirmDeleteId(commentId);
      return;
    }
    setDeletingId(commentId);
    try {
      await onDeleteComment(commentId);
      setConfirmDeleteId(null);
      playUiSound('tap');
    } catch {
      setErrorMsg(copy.commentErrorFailed);
    } finally {
      setDeletingId(null);
    }
  };

  const containerClass =
    variant === 'modal'
      ? 'rounded-2xl border border-slate-200 bg-slate-50/70 p-4 sm:p-5 dark:border-slate-800 dark:bg-slate-900/70'
      : 'border-t border-slate-200/80 bg-slate-50/85 p-4 dark:border-slate-800 dark:bg-slate-950/75';

  return (
    <section
      data-testid={`project-comments-section-${project.slug}`}
      aria-label={copy.commentsHeading}
      className={containerClass}
    >
      {/* Header & Sort Controls */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <MessageSquare
            className="h-4 w-4 shrink-0 text-blue-700 dark:text-sky-400"
            aria-hidden="true"
          />
          <h4 className="text-xs font-bold text-slate-900 sm:text-sm dark:text-white">
            {copy.commentsHeading}
          </h4>
          <span
            data-testid={`project-comments-count-${project.slug}`}
            className="font-mono text-xs font-semibold tabular-nums text-slate-500 dark:text-slate-400"
          >
            ({sortedComments.length})
          </span>
        </div>

        <div className="inline-flex items-center rounded-lg border border-slate-200 bg-white p-0.5 dark:border-slate-800 dark:bg-slate-900">
          <button
            type="button"
            data-testid={`comments-sort-newest-${project.slug}`}
            aria-pressed={sort === 'newest'}
            onClick={() => {
              playUiSound('tap');
              setSort('newest');
            }}
            className={`rounded-md px-2 py-1 text-[11px] font-medium transition-colors ${
              sort === 'newest'
                ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
            }`}
          >
            {copy.commentsSortNewest}
          </button>
          <button
            type="button"
            data-testid={`comments-sort-top-${project.slug}`}
            aria-pressed={sort === 'most_liked'}
            onClick={() => {
              playUiSound('tap');
              setSort('most_liked');
            }}
            className={`rounded-md px-2 py-1 text-[11px] font-medium transition-colors ${
              sort === 'most_liked'
                ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
            }`}
          >
            {copy.commentsSortTop}
          </button>
        </div>
      </div>

      {/* Comment Composer */}
      <form onSubmit={handleSubmit} className="mt-3 space-y-2">
        {user ? (
          <>
            <textarea
              data-testid={`comment-input-${project.slug}`}
              aria-label={copy.commentsHeading}
              rows={variant === 'modal' ? 3 : 2}
              value={draft}
              onChange={(e) => {
                setDraft(e.target.value);
                if (errorMsg) setErrorMsg(null);
              }}
              placeholder={copy.commentPlaceholder}
              disabled={submitting}
              className="w-full resize-y rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs leading-relaxed text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none disabled:opacity-60 sm:text-sm dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:focus:border-sky-400"
            />
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span
                className={`font-mono text-[11px] tabular-nums ${
                  isOverLimit
                    ? 'font-semibold text-rose-600 dark:text-rose-400'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                {trimmedLength} / {MAX_COMMENT_LENGTH}
              </span>
              <button
                type="submit"
                data-testid={`comment-submit-btn-${project.slug}`}
                disabled={submitting || isOverLimit}
                className="inline-flex h-8 items-center gap-1.5 rounded-xl bg-blue-600 px-3 text-xs font-semibold text-white transition-colors hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Send className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{submitting ? copy.commentSubmitting : copy.commentSubmit}</span>
              </button>
            </div>
          </>
        ) : (
          <div
            data-testid={`comment-signin-prompt-${project.slug}`}
            className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-dashed border-slate-300 bg-white px-3 py-2.5 dark:border-slate-700 dark:bg-slate-900"
          >
            <p className="text-xs text-slate-600 dark:text-slate-300">{copy.commentSignInHint}</p>
            <button
              type="button"
              data-testid={`comment-signin-btn-${project.slug}`}
              onClick={() => {
                playUiSound('tap');
                if (onRequireAuthForComment) {
                  onRequireAuthForComment(project.name);
                } else {
                  onSignIn();
                }
              }}
              className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-xl bg-slate-900 px-3 text-xs font-semibold text-white transition-colors hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-slate-200"
            >
              <LogIn className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{authCopy.signInButton}</span>
            </button>
          </div>
        )}

        {errorMsg && (
          <p
            role="alert"
            data-testid={`comment-error-${project.slug}`}
            className="text-xs font-medium text-rose-600 dark:text-rose-400"
          >
            {errorMsg}
          </p>
        )}
      </form>

      {/* Comment List */}
      <div className="mt-3 space-y-2.5">
        {sortedComments.length === 0 ? (
          <p
            data-testid={`comments-empty-${project.slug}`}
            className="rounded-xl border border-slate-200/80 bg-white/80 px-3.5 py-4 text-center text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-900/70 dark:text-slate-400"
          >
            {copy.commentEmpty}
          </p>
        ) : (
          sortedComments.map((comment) => {
            const isLiked = likedCommentIds.has(comment.id);
            const displayLikesCount = computeDisplayCommentLikesCount({
              commentId: comment.id,
              baseLikesCount: comment.likesCount,
              firestoreLikedCommentIds,
              optimisticCommentLikes,
              user,
            });
            const canDelete = canUserDeleteComment(comment, user?.uid, isAdmin);
            const isMakerAuthor = Boolean(project.ownerUid && comment.authorUid === project.ownerUid);
            const dateLabel = formatCommentDate(comment.createdAtIso);

            return (
              <div
                key={comment.id}
                data-testid={`comment-item-${comment.id}`}
                className="rounded-xl border border-slate-200/90 bg-white p-3 dark:border-slate-800 dark:bg-slate-900"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex min-w-0 flex-wrap items-center gap-1.5 text-xs">
                    <span className="truncate font-semibold text-slate-900 dark:text-white">
                      {comment.authorName}
                    </span>
                    {isMakerAuthor && (
                      <span className="rounded border border-amber-300 bg-amber-50 px-1.5 py-0.5 text-[10px] font-bold text-amber-800 dark:border-amber-800/80 dark:bg-amber-950/60 dark:text-amber-300">
                        {copy.commentMakerBadge}
                      </span>
                    )}
                    {dateLabel && (
                      <>
                        <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">
                          ·
                        </span>
                        <time
                          dateTime={comment.createdAtIso}
                          className="font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400"
                        >
                          {dateLabel}
                        </time>
                      </>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5">
                    <motion.button
                      type="button"
                      whileTap={{ scale: 0.88 }}
                      data-testid={`comment-like-btn-${comment.id}`}
                      aria-pressed={isLiked}
                      aria-label={`${copy.commentLikeAction}: ${comment.authorName}`}
                      onClick={() => onToggleCommentLike(comment)}
                      className={`inline-flex h-7 items-center gap-1 rounded-lg border px-2 font-mono text-[11px] font-semibold tabular-nums transition-colors ${
                        isLiked
                          ? 'border-rose-200 bg-rose-50 text-rose-600 dark:border-rose-900 dark:bg-rose-950/50 dark:text-rose-300'
                          : 'border-slate-200 bg-white text-slate-600 hover:bg-rose-50/50 hover:text-rose-600 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300 dark:hover:bg-slate-800'
                      }`}
                    >
                      <Heart
                        className={`h-3 w-3 ${isLiked ? 'fill-current' : ''}`}
                        aria-hidden="true"
                      />
                      <span data-testid={`comment-like-count-${comment.id}`}>
                        {displayLikesCount}
                      </span>
                    </motion.button>

                    {canDelete && (
                      <button
                        type="button"
                        data-testid={`comment-delete-btn-${comment.id}`}
                        disabled={deletingId === comment.id}
                        onClick={() => void handleDelete(comment.id)}
                        className={`inline-flex h-7 items-center gap-1 rounded-lg border px-2 text-[11px] font-medium transition-colors ${
                          confirmDeleteId === comment.id
                            ? 'border-rose-300 bg-rose-600 text-white hover:bg-rose-700 dark:border-rose-700'
                            : 'border-slate-200 bg-white text-slate-500 hover:border-rose-200 hover:bg-rose-50 hover:text-rose-600 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-rose-300'
                        }`}
                      >
                        <Trash2 className="h-3 w-3" aria-hidden="true" />
                        <span>
                          {confirmDeleteId === comment.id
                            ? copy.commentDeleteConfirm
                            : copy.commentDeleteAction}
                        </span>
                      </button>
                    )}
                  </div>
                </div>

                <p className="mt-1.5 whitespace-pre-wrap break-words text-xs leading-relaxed text-slate-700 sm:text-[13px] dark:text-slate-200">
                  {comment.body}
                </p>
              </div>
            );
          })
        )}
      </div>
    </section>
  );
}
