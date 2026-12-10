import React, {
  useEffect,
  useState,
  useRef
} from 'react';

import {
  Check,
  X,
  XCircle,
  Loader2,
  AlertCircle
} from 'lucide-react';

import { ModalPortal } from '../common/ModalPortal.jsx';

// ============================================================
// CONFIGURATION
// ============================================================

const MAX_COMMENT_LENGTH = 300;

const ACTION_LABELS = {
  approved: 'Approve',
  rejected: 'Reject'
};

const QUICK_COMMENT_CHIPS = {
  approved: [
    'Approved as requested',
    'Approved — team coverage confirmed',
    'Reviewed and forwarded'
  ],
  rejected: [
    'Insufficient staffing coverage',
    'Conflicting sprint deadline',
    'Please resubmit with details'
  ]
};

// ============================================================
// APPROVAL COMMENT MODAL
// ============================================================

export const ApprovalCommentModal = ({
  approval,
  action,
  isOpen,
  onClose,
  onConfirm,
  isSubmitting = false
}) => {

  // ==========================================================
  // STATE
  // ==========================================================

  const [comment, setComment] =
    useState('');

  const [error, setError] =
    useState('');

  const [submitting, setSubmitting] =
    useState(false);

  const submissionLock = useRef(false);

  const modalVersion = useRef(0);

  const normalizedAction = String(
    action || ''
  ).trim().toLowerCase();

  // ==========================================================
  // RESET MODAL STATE
  // ==========================================================

  useEffect(() => {

    modalVersion.current += 1;

    setComment('');

    setError('');

    if (!submissionLock.current) {
      setSubmitting(false);
    }

  }, [
    isOpen,
    approval?.id,
    normalizedAction
  ]);

  // ==========================================================
  // MODAL VALIDATION
  // ==========================================================

  if (
    !isOpen ||
    !approval ||
    !Object.prototype.hasOwnProperty.call(
      ACTION_LABELS,
      normalizedAction
    )
  ) {
    return null;
  }

  const trimmedComment =
    comment.trim();

  const busy =
    Boolean(isSubmitting) ||
    submitting;

  const label =
    ACTION_LABELS[normalizedAction];

  const isApproval =
    normalizedAction === 'approved';

  const isRejection =
    normalizedAction === 'rejected';

  const isCommentValid =
    trimmedComment.length > 0 &&
    trimmedComment.length <=
      MAX_COMMENT_LENGTH;

  const hasValidRequestId =
    approval.id !== null &&
    approval.id !== undefined &&
    String(approval.id).trim() !== '';

  const canSubmit =
    !busy &&
    isCommentValid &&
    hasValidRequestId &&
    typeof onConfirm === 'function';

  // ==========================================================
  // SAFE MODAL CLOSE
  // ==========================================================

  const handleClose = () => {

    if (
      busy ||
      submissionLock.current
    ) {
      return;
    }

    setComment('');

    setError('');

    onClose?.();
  };

  // ==========================================================
  // CONFIRM APPROVAL / REJECTION
  // ==========================================================

  const handleConfirm = async () => {

    // Prevent repeated submissions.

    if (
      busy ||
      submissionLock.current
    ) {
      return;
    }

    // Validate request ID.

    if (!hasValidRequestId) {

      setError(
        'Request ID is unavailable.'
      );

      return;
    }

    // Validate mandatory decision comment.

    if (!trimmedComment) {

      setError(
        isRejection
          ? 'A rejection reason is required.'
          : 'An approval comment is required.'
      );

      return;
    }

    // Validate comment length.

    if (
      trimmedComment.length >
      MAX_COMMENT_LENGTH
    ) {

      setError(
        `Comments cannot exceed ${MAX_COMMENT_LENGTH} characters.`
      );

      return;
    }

    // Validate approval service.

    if (
      typeof onConfirm !== 'function'
    ) {

      setError(
        'Approval service is unavailable.'
      );

      return;
    }

    const submissionVersion =
      modalVersion.current;

    submissionLock.current = true;

    setError('');

    setSubmitting(true);

    try {

      const result =
        await onConfirm(
          trimmedComment
        );

      // Support existing handlers that return
      // undefined on success, while detecting
      // explicit failure responses.

      if (
        result === false ||
        result?.success === false
      ) {

        throw new Error(
          result?.message ||
          `Unable to ${label.toLowerCase()} this request.`
        );
      }

      // Avoid updating an unrelated modal
      // if the selected request has changed.

      if (
        modalVersion.current ===
        submissionVersion
      ) {

        setComment('');

        setError('');

        onClose?.();
      }

    } catch (submitError) {

      if (
        modalVersion.current ===
        submissionVersion
      ) {

        setError(
          submitError instanceof Error

            ? submitError.message

            : `Unable to ${label.toLowerCase()} this request.`
        );
      }

    } finally {

      submissionLock.current = false;

      setSubmitting(false);
    }
  };

  // ==========================================================
  // MODAL UI
  // ==========================================================

  return (

    <ModalPortal
      onClose={handleClose}
      ariaLabelledby="approval-comment-title"
    >

      <section
        aria-busy={busy}
        className="
          w-full max-w-md
          max-h-[90vh] overflow-y-auto
          space-y-4 rounded-2xl
          border border-line
          bg-[var(--drawer-bg)] p-5 sm:p-6
          text-ink shadow-2xl
        "
      >

        {/* ====================================================
            MODAL HEADER
        ==================================================== */}

        <div className="
          flex items-start justify-between
          gap-3 border-b
          border-line pb-3.5
        ">

          <div className="
            flex min-w-0
            items-start gap-3
          ">

            <div
              className={`
                flex h-10 w-10 shrink-0
                items-center justify-center
                rounded-xl border
                ${isApproval ? 'text-good' : 'text-bad'}
              `}
              style={{
                backgroundColor: `color-mix(in srgb, ${isApproval ? 'var(--good)' : 'var(--bad)'} 14%, transparent)`,
                borderColor: `color-mix(in srgb, ${isApproval ? 'var(--good)' : 'var(--bad)'} 34%, transparent)`
              }}
            >

              {isApproval ? (

                <Check className="h-5 w-5" />

              ) : (

                <XCircle className="h-5 w-5" />

              )}

            </div>

            <div className="min-w-0">

              <h2
                id="approval-comment-title"
                className="
                  font-display text-base sm:text-lg
                  font-bold text-ink break-words
                "
              >

                {label}{' '}

                {approval.requestType ||
                  'request'}?

              </h2>

              <div className="
                mt-1 flex flex-wrap items-center
                gap-1.5 text-xs text-muted
              ">

                <span className="font-medium text-ink">
                  {approval.employeeName || 'Employee'}
                </span>

                <span aria-hidden="true">·</span>

                <span>
                  {approval.category || 'Approval'}
                </span>

                {approval.employeeId && (
                  <span className="
                    inline-flex items-center rounded-md
                    border border-line bg-surface2
                    px-1.5 py-0.5 text-[10.5px]
                    font-data font-semibold text-muted
                  ">
                    {approval.employeeId}
                  </span>
                )}

              </div>

            </div>

          </div>

          {/* CLOSE BUTTON */}

          <button
            type="button"

            onClick={handleClose}

            disabled={busy}

            className="
              shrink-0 rounded-lg border border-line
              bg-surface2 p-2 text-muted transition
              hover:border-accent/60 hover:text-ink
              disabled:opacity-50
              disabled:cursor-not-allowed
              cursor-pointer
            "

            aria-label="Close approval confirmation"
          >

            <X className="h-4 w-4" />

          </button>

        </div>

        {/* ====================================================
            DECISION INFORMATION
        ==================================================== */}

        <div
          className="
            flex items-start gap-2.5
            rounded-xl border
            p-3.5 text-xs leading-relaxed
          "
          style={{
            backgroundColor: `color-mix(in srgb, ${isApproval ? 'var(--good)' : 'var(--bad)'} 10%, transparent)`,
            borderColor: `color-mix(in srgb, ${isApproval ? 'var(--good)' : 'var(--bad)'} 30%, transparent)`
          }}
        >

          <AlertCircle className={`
            mt-0.5 h-4 w-4 shrink-0
            ${isApproval ? 'text-good' : 'text-bad'}
          `} />

          <div>

            {isApproval ? (

              <>

                <p className="font-semibold text-good">
                  Confirm Approval
                </p>

                <p className="mt-0.5 text-ink">

                  {approval.category ===
                    'Leave Approval'

                    ? 'This confirms your review. Final leave approval may still require HR approval.'

                    : 'Review the request details before confirming your approval.'}

                </p>

              </>

            ) : (

              <>

                <p className="font-semibold text-bad">
                  Confirm Rejection
                </p>

                <p className="mt-0.5 text-ink">

                  Provide a clear reason
                  for rejecting this request.

                </p>

              </>

            )}

          </div>

        </div>

        {/* ====================================================
            DECISION COMMENT
        ==================================================== */}

        <div>

          <label
            htmlFor="approval-decision-comment"

            className="
              block text-xs
              font-semibold text-ink
            "
          >

            {isRejection
              ? 'Rejection Reason'
              : 'Approval Comment'}

            <span className="
              ml-1 text-bad
            ">
              *
            </span>

          </label>

          <textarea
            id="approval-decision-comment"

            rows={3}

            maxLength={MAX_COMMENT_LENGTH}

            value={comment}

            disabled={busy}

            onChange={event => {

              setComment(
                event.target.value
              );

              setError('');
            }}

            placeholder={
              isRejection

                ? 'Enter the reason for rejecting this request...'

                : 'Enter your approval comment...'
            }

            className="
              mt-1.5 w-full resize-none
              rounded-xl border
              border-line
              bg-[var(--input-bg)] p-3
              text-sm text-ink
              placeholder:text-muted
              focus:border-accent
              focus:outline-none
              disabled:opacity-60
              disabled:cursor-not-allowed
            "

            aria-required="true"

            aria-invalid={Boolean(error)}

            aria-describedby="approval-comment-help"
          />

          {/* QUICK PICK CHIPS */}

          <div className="mt-2 flex flex-wrap items-center gap-1.5">
            {(QUICK_COMMENT_CHIPS[normalizedAction] || []).map(preset => (
              <button
                key={preset}
                type="button"
                disabled={busy}
                onClick={() => {
                  setComment(preset);
                  setError('');
                }}
                className="
                  rounded-full border border-line
                  bg-surface2 px-2.5 py-1
                  text-[11px] font-medium text-muted
                  transition hover:border-accent/60 hover:text-ink
                  disabled:opacity-50 cursor-pointer
                "
              >
                {preset}
              </button>
            ))}
          </div>

          {/* CHARACTER COUNT */}

          <div className="
            mt-1.5 flex items-center
            justify-between gap-2
          ">

            <span
              id="approval-comment-help"
              className="
                text-[11px] text-muted
              "
            >

              Decision comment is required.

            </span>

            <span className={`
              text-[11px]
              font-data tabular-nums

              ${comment.length >=
                MAX_COMMENT_LENGTH

                ? 'font-semibold text-warn'

                : 'text-muted'}
            `}>

              {comment.length}/
              {MAX_COMMENT_LENGTH}

            </span>

          </div>

        </div>

        {/* ====================================================
            INVALID REQUEST WARNING
        ==================================================== */}

        {!hasValidRequestId && (

          <div
            role="alert"

            className="
              flex items-start gap-2
              rounded-xl border
              border-bad/30
              bg-bad/10 p-3
              text-xs text-bad
            "
          >

            <AlertCircle className="
              h-4 w-4 shrink-0
            " />

            Request information is incomplete.
            This decision cannot be submitted.

          </div>

        )}

        {/* ====================================================
            ERROR MESSAGE
        ==================================================== */}

        {error && (

          <div
            role="alert"

            className="
              flex items-start gap-2
              rounded-xl border
              border-bad/30
              bg-bad/10 p-3
              text-xs text-bad
            "
          >

            <AlertCircle className="
              h-4 w-4 shrink-0
            " />

            <span className="break-words">

              {error}

            </span>

          </div>

        )}

        {/* ====================================================
            ACTION BUTTONS
        ==================================================== */}

        <div className="
          flex flex-wrap justify-end
          gap-2 border-t
          border-line pt-3.5
        ">

          {/* CANCEL BUTTON */}

          <button
            type="button"

            onClick={handleClose}

            disabled={busy}

            className="
              rounded-xl border
              border-line
              bg-surface2
              px-4 py-2 text-xs
              font-semibold text-ink
              transition hover:border-accent/60
              disabled:opacity-50
              disabled:cursor-not-allowed
              cursor-pointer
            "
          >

            Cancel

          </button>

          {/* CONFIRM BUTTON */}

          <button
            type="button"

            onClick={handleConfirm}

            disabled={!canSubmit}

            aria-busy={busy}

            className={`
              inline-flex items-center gap-1.5
              rounded-xl px-4 py-2
              text-xs font-bold transition shadow-sm
              disabled:cursor-not-allowed
              disabled:opacity-55
              cursor-pointer

              ${isApproval

                ? 'bg-accent text-on-accent hover:brightness-110'

                : 'bg-rose-600 text-white hover:bg-rose-700'}
            `}
          >

            {busy ? (

              <Loader2 className="
                h-3.5 w-3.5 animate-spin
              " />

            ) : isApproval ? (

              <Check className="
                h-3.5 w-3.5
              " />

            ) : (

              <XCircle className="
                h-3.5 w-3.5
              " />

            )}

            {busy

              ? 'Saving...'

              : `Confirm ${label}`}

          </button>

        </div>

      </section>

    </ModalPortal>

  );
};

export default ApprovalCommentModal;