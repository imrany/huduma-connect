import {AnimatePresence, motion, useReducedMotion} from 'motion/react';
import React, {
  forwardRef,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  getMarkdownClosingSuggestion,
  parseInlineEditorSegments,
  type InlineEditorSegment,
  type InlineEditorStyle,
} from '../../lib/markdown.tsx';

export interface MarkdownComposerProps {
  value: string;
  onValueChange: (value: string, selectionStart: number) => void;
  onKeyDown?: (e: React.KeyboardEvent<HTMLTextAreaElement>) => void;
  onPaste?: (e: React.ClipboardEvent<HTMLTextAreaElement>) => void;
  placeholder?: string;
  disabled?: boolean;
  rows?: number;
  'aria-label'?: string;
  /** Layout, border, and background classes applied to the outer container. */
  wrapperClassName?: string;
  /** Typography, padding, and min/max height classes shared identically by textarea and mirror. */
  inputClassName?: string;
  /** Base text color applied to the mirror backdrop. */
  textColorClassName?: string;
  /** Placeholder text color applied to the mirror backdrop when empty. */
  placeholderClassName?: string;
  /** Automatically resizes the textarea height up to this max height in pixels. */
  autoResizeMaxHeight?: number;
  /** Enables Ctrl/Cmd+B/I/E/Shift+X formatting shortcuts. Defaults to true. */
  enableShortcuts?: boolean;
  /** Periodically rotates the empty placeholder through animated inline formatting tips. */
  showFormatTips?: boolean;
}

const FORMAT_TIPS: ReadonlyArray<{id: string; content: React.ReactNode}> = [
  {
    id: 'bold',
    content: (
      <>
        Try <span className="font-mono text-[0.9em] opacity-85">**hey**</span> for{' '}
        <span className="font-semibold text-neutral-600/85 dark:text-neutral-300/80">hey</span>
        <span className="hidden opacity-80 sm:inline"> · Tab to close</span>
      </>
    ),
  },
  {
    id: 'italic',
    content: (
      <>
        Try <span className="font-mono text-[0.9em] opacity-85">*hey*</span> for{' '}
        <span className="italic text-neutral-600/85 dark:text-neutral-300/80">hey</span>
        <span className="hidden opacity-80 sm:inline"> · Tab to close</span>
      </>
    ),
  },
  {
    id: 'strike',
    content: (
      <>
        Try <span className="font-mono text-[0.9em] opacity-85">~~hey~~</span> for{' '}
        <span className="line-through text-neutral-600/85 dark:text-neutral-300/80">hey</span>
      </>
    ),
  },
  {
    id: 'code',
    content: (
      <>
        Try <span className="font-mono text-[0.9em] opacity-85">`code`</span> for{' '}
        <span className="rounded bg-neutral-200/70 px-1 font-mono text-[0.85em] text-neutral-700/85 dark:bg-neutral-800/80 dark:text-neutral-300/80">
          code
        </span>
      </>
    ),
  },
  {
    id: 'bold-italic',
    content: (
      <>
        Try <span className="font-mono text-[0.9em] opacity-85">***hey***</span> for{' '}
        <span className="font-semibold italic text-neutral-600/85 dark:text-neutral-300/80">
          hey
        </span>
      </>
    ),
  },
  {
    id: 'quote',
    content: (
      <>
        Start with <span className="font-mono text-[0.9em] opacity-85">&gt; </span> to quote a line
      </>
    ),
  },
  {
    id: 'list',
    content: (
      <>
        Start with <span className="font-mono text-[0.9em] opacity-85">- </span> for a bullet list
      </>
    ),
  },
  {
    id: 'codeblock',
    content: (
      <>
        Use <span className="font-mono text-[0.9em] opacity-85">```</span> for a code block
      </>
    ),
  },
  {
    id: 'slash',
    content: (
      <>
        Start with <span className="font-mono text-[0.9em] opacity-85">/</span> for quick commands
      </>
    ),
  },
];

const INITIAL_IDLE_MS = 5500;
const REST_IDLE_MS = 11000;
const TIP_VISIBLE_MS = 3800;
const TIPS_PER_BURST = 2;

/**
 * Returns metric-preserving classes for inline editor segments so the transparent
 * native textarea caret stays pixel-aligned with the visible mirror text.
 * Bold uses a 0.45px text-shadow instead of font-weight change to avoid glyph-width drift.
 */
function segmentClassName(style: InlineEditorStyle): string {
  const classes: string[] = [];
  if (style.dim) {
    classes.push('text-neutral-400/75 dark:text-neutral-500/75');
    if (style.codeBlock) classes.push('bg-neutral-200/55 dark:bg-neutral-800/65');
    return classes.join(' ');
  }
  if (style.code) {
    classes.push('rounded-[3px] bg-neutral-200/80 text-red-700 dark:bg-neutral-800 dark:text-red-300');
  } else if (style.codeBlock) {
    classes.push('bg-neutral-200/55 dark:bg-neutral-800/65');
  }
  if (style.bold || style.heading) {
    classes.push('[text-shadow:0.45px_0_0_currentColor]');
  }
  if (style.italic) {
    classes.push('italic');
  }
  if (style.strike) {
    classes.push('line-through decoration-current');
  }
  if (style.link) {
    classes.push(
      'text-sky-700 underline decoration-sky-700/35 underline-offset-2 dark:text-sky-400 dark:decoration-sky-400/40',
    );
  } else if (style.quote) {
    classes.push('text-neutral-600 dark:text-neutral-400');
  }
  return classes.join(' ');
}

function renderMirrorSegments(
  segments: InlineEditorSegment[],
  ghostCaret: number | null,
  ghostText: string | null,
): React.ReactNode[] {
  const nodes: React.ReactNode[] = [];
  let offset = 0;
  let ghostInserted = false;

  const pushGhost = () => {
    if (!ghostText || ghostInserted) return;
    nodes.push(
      <span key="ghost" className="text-neutral-400/70 dark:text-neutral-500/70">
        {ghostText}
      </span>,
    );
    ghostInserted = true;
  };

  for (let i = 0; i < segments.length; i++) {
    const seg = segments[i];
    const segStart = offset;
    const segEnd = offset + seg.text.length;
    const cls = segmentClassName(seg.style);

    if (ghostCaret !== null && !ghostInserted && ghostCaret >= segStart && ghostCaret <= segEnd) {
      const splitAt = ghostCaret - segStart;
      const left = seg.text.slice(0, splitAt);
      const right = seg.text.slice(splitAt);
      if (left) {
        nodes.push(cls ? <span key={`s${i}l`} className={cls}>{left}</span> : <React.Fragment key={`s${i}l`}>{left}</React.Fragment>);
      }
      pushGhost();
      if (right) {
        nodes.push(cls ? <span key={`s${i}r`} className={cls}>{right}</span> : <React.Fragment key={`s${i}r`}>{right}</React.Fragment>);
      }
    } else {
      nodes.push(cls ? <span key={`s${i}`} className={cls}>{seg.text}</span> : <React.Fragment key={`s${i}`}>{seg.text}</React.Fragment>);
    }
    offset = segEnd;
  }

  if (ghostCaret !== null && !ghostInserted && ghostCaret === offset) {
    pushGhost();
  }

  return nodes;
}

export const MarkdownComposer = forwardRef<HTMLTextAreaElement, MarkdownComposerProps>(
  function MarkdownComposer(
    {
      value,
      onValueChange,
      onKeyDown,
      onPaste,
      placeholder,
      disabled = false,
      rows = 1,
      'aria-label': ariaLabel,
      wrapperClassName = 'min-w-0 flex-1',
      inputClassName = 'max-h-32 min-h-[36px] px-2 py-2 text-[15px] leading-[1.4]',
      textColorClassName = 'text-black dark:text-neutral-100',
      placeholderClassName = 'text-neutral-500 dark:text-neutral-400',
      autoResizeMaxHeight,
      enableShortcuts = true,
      showFormatTips = false,
    },
    forwardedRef,
  ) {
    const prefersReducedMotion = useReducedMotion();
    const innerRef = useRef<HTMLTextAreaElement | null>(null);
    const mirrorRef = useRef<HTMLDivElement | null>(null);
    const pendingSelectionRef = useRef<{start: number; end: number} | null>(null);
    const nextTipIndexRef = useRef(0);
    const hasShownBurstRef = useRef(false);

    const [focused, setFocused] = useState(false);
    const [activeTipIndex, setActiveTipIndex] = useState<number | null>(null);
    const [selection, setSelection] = useState<{start: number; end: number}>({
      start: value.length,
      end: value.length,
    });
    const [dismissedAt, setDismissedAt] = useState<number | null>(null);

    const setRefs = useCallback(
      (node: HTMLTextAreaElement | null) => {
        innerRef.current = node;
        if (typeof forwardedRef === 'function') {
          forwardedRef(node);
        } else if (forwardedRef) {
          forwardedRef.current = node;
        }
      },
      [forwardedRef],
    );

    const syncMirrorLayout = useCallback(() => {
      const el = innerRef.current;
      const mirror = mirrorRef.current;
      if (!el || !mirror) return;
      // Match clientWidth so appearing/disappearing scrollbars never skew line wrapping.
      mirror.style.width = `${el.clientWidth}px`;
      mirror.scrollTop = el.scrollTop;
      mirror.scrollLeft = el.scrollLeft;
    }, []);

    useEffect(() => {
      const el = innerRef.current;
      if (!el || typeof ResizeObserver === 'undefined') return;
      const ro = new ResizeObserver(syncMirrorLayout);
      ro.observe(el);
      return () => ro.disconnect();
    }, [syncMirrorLayout]);

    useLayoutEffect(() => {
      const el = innerRef.current;
      if (!el) return;

      if (autoResizeMaxHeight !== undefined) {
        // Keep an empty box at one line so long placeholders never stretch the bar.
        el.style.height = '';
        if (value) {
          el.style.height = `${Math.min(el.scrollHeight, autoResizeMaxHeight)}px`;
        }
      }

      if (pendingSelectionRef.current) {
        const {start, end} = pendingSelectionRef.current;
        pendingSelectionRef.current = null;
        if (document.activeElement === el) {
          el.setSelectionRange(start, end);
        }
      }

      if (document.activeElement === el) {
        const curStart = el.selectionStart ?? el.value.length;
        const curEnd = el.selectionEnd ?? curStart;
        setSelection((prev) =>
          prev.start === curStart && prev.end === curEnd ? prev : {start: curStart, end: curEnd},
        );
      }

      syncMirrorLayout();
    }, [value, autoResizeMaxHeight, syncMirrorLayout]);

    const isEmpty = value.length === 0;

    useEffect(() => {
      if (!showFormatTips || !isEmpty || disabled || !placeholder) {
        setActiveTipIndex(null);
        return;
      }

      // Show the normal placeholder first (and after each burst), then rotate through a short
      // burst of formatting tips before returning to the normal placeholder.
      let cancelled = false;
      let timer: number | undefined;
      let burstRemaining = 0;

      setActiveTipIndex(null);

      const scheduleNext = (delayMs: number) => {
        timer = window.setTimeout(() => {
          if (cancelled) return;
          if (typeof document !== 'undefined' && document.hidden) {
            scheduleNext(TIP_VISIBLE_MS);
            return;
          }
          if (burstRemaining > 0) {
            const idx = nextTipIndexRef.current % FORMAT_TIPS.length;
            nextTipIndexRef.current = (idx + 1) % FORMAT_TIPS.length;
            burstRemaining -= 1;
            setActiveTipIndex(idx);
            scheduleNext(TIP_VISIBLE_MS);
          } else {
            hasShownBurstRef.current = true;
            setActiveTipIndex(null);
            burstRemaining = TIPS_PER_BURST;
            scheduleNext(REST_IDLE_MS);
          }
        }, delayMs);
      };

      burstRemaining = TIPS_PER_BURST;
      scheduleNext(hasShownBurstRef.current ? REST_IDLE_MS : INITIAL_IDLE_MS);

      return () => {
        cancelled = true;
        if (timer !== undefined) window.clearTimeout(timer);
      };
    }, [showFormatTips, isEmpty, disabled, placeholder]);

    const readSelection = useCallback(() => {
      const el = innerRef.current;
      if (!el) return;
      const start = el.selectionStart ?? el.value.length;
      const end = el.selectionEnd ?? start;
      setSelection((prev) => (prev.start === start && prev.end === end ? prev : {start, end}));
    }, []);

    const segments = useMemo(() => parseInlineEditorSegments(value), [value]);

    const collapsedCaret =
      focused && !disabled && selection.start === selection.end
        ? Math.min(selection.start, value.length)
        : null;

    const rawSuggestion = useMemo(() => {
      if (collapsedCaret === null) return null;
      return getMarkdownClosingSuggestion(value, collapsedCaret);
    }, [value, collapsedCaret]);

    const activeSuggestion =
      rawSuggestion && dismissedAt !== collapsedCaret ? rawSuggestion : null;

    const applyEdit = useCallback(
      (nextValue: string, nextStart: number, nextEnd: number) => {
        pendingSelectionRef.current = {start: nextStart, end: nextEnd};
        setSelection({start: nextStart, end: nextEnd});
        setDismissedAt(null);
        onValueChange(nextValue, nextEnd);
      },
      [onValueChange],
    );

    const wrapSelection = useCallback(
      (delim: string) => {
        const el = innerRef.current;
        if (!el) return;
        const start = el.selectionStart ?? value.length;
        const end = el.selectionEnd ?? start;
        const len = delim.length;

        // Toggle off if the selection is already wrapped with the same delimiter.
        if (
          start >= len &&
          value.slice(start - len, start) === delim &&
          value.slice(end, end + len) === delim
        ) {
          const next = value.slice(0, start - len) + value.slice(start, end) + value.slice(end + len);
          applyEdit(next, start - len, end - len);
          return;
        }

        const selected = value.slice(start, end);
        const next = `${value.slice(0, start)}${delim}${selected}${delim}${value.slice(end)}`;
        applyEdit(next, start + len, end + len);
      },
      [value, applyEdit],
    );

    const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
      // Parent runs first so @mention popups and dialog shortcuts take priority.
      onKeyDown?.(e);
      if (e.defaultPrevented || e.nativeEvent.isComposing || disabled) return;

      if (
        e.key === 'Tab' &&
        !e.shiftKey &&
        !e.ctrlKey &&
        !e.metaKey &&
        !e.altKey &&
        activeSuggestion &&
        collapsedCaret !== null
      ) {
        e.preventDefault();
        const next =
          value.slice(0, collapsedCaret) + activeSuggestion + value.slice(collapsedCaret);
        const nextCaret = collapsedCaret + activeSuggestion.length;
        applyEdit(next, nextCaret, nextCaret);
        return;
      }

      if (e.key === 'Escape' && activeSuggestion && collapsedCaret !== null) {
        e.preventDefault();
        setDismissedAt(collapsedCaret);
        return;
      }

      if (enableShortcuts && (e.ctrlKey || e.metaKey) && !e.altKey) {
        const lower = e.key.toLowerCase();
        if (lower === 'b' && !e.shiftKey) {
          e.preventDefault();
          wrapSelection('**');
        } else if (lower === 'i' && !e.shiftKey) {
          e.preventDefault();
          wrapSelection('*');
        } else if (lower === 'e' && !e.shiftKey) {
          e.preventDefault();
          wrapSelection('`');
        } else if (lower === 'x' && e.shiftKey) {
          e.preventDefault();
          wrapSelection('~~');
        }
      }
    };

    const showGhost = Boolean(activeSuggestion && collapsedCaret !== null);
    const needsTrailingSpacer =
      value.length > 0 && value.endsWith('\n') && !(showGhost && collapsedCaret === value.length);

    return (
      <div className={`relative ${wrapperClassName}`}>
        <div
          ref={mirrorRef}
          aria-hidden="true"
          className={`pointer-events-none absolute inset-y-0 left-0 overflow-hidden whitespace-pre-wrap break-words ${inputClassName} ${textColorClassName}`}
        >
          {value.length === 0 ? (
            placeholder ? (
              showFormatTips ? (
                <span className="relative block overflow-hidden">
                  <AnimatePresence mode="wait" initial={false}>
                    <motion.span
                      key={activeTipIndex === null ? `ph:${placeholder}` : `tip:${FORMAT_TIPS[activeTipIndex].id}`}
                      initial={prefersReducedMotion ? {opacity: 0} : {opacity: 0, y: 7}}
                      animate={prefersReducedMotion ? {opacity: 1} : {opacity: 1, y: 0}}
                      exit={prefersReducedMotion ? {opacity: 0} : {opacity: 0, y: -7}}
                      transition={{
                        duration: prefersReducedMotion ? 0.18 : 0.26,
                        ease: [0.22, 1, 0.36, 1],
                      }}
                      className={`block truncate ${placeholderClassName}`}
                    >
                      {activeTipIndex === null ? placeholder : FORMAT_TIPS[activeTipIndex].content}
                    </motion.span>
                  </AnimatePresence>
                </span>
              ) : (
                <span className={`block truncate ${placeholderClassName}`}>{placeholder}</span>
              )
            ) : null
          ) : (
            <>
              {renderMirrorSegments(
                segments,
                showGhost ? collapsedCaret : null,
                showGhost ? activeSuggestion : null,
              )}
              {needsTrailingSpacer ? '\u200B' : null}
            </>
          )}
        </div>
        <textarea
          ref={setRefs}
          rows={rows}
          value={value}
          disabled={disabled}
          aria-label={ariaLabel}
          placeholder=""
          onPaste={onPaste}
          onScroll={syncMirrorLayout}
          onFocus={() => {
            setFocused(true);
            readSelection();
            syncMirrorLayout();
          }}
          onBlur={() => {
            setFocused(false);
            setDismissedAt(null);
          }}
          onSelect={readSelection}
          onKeyUp={readSelection}
          onClick={readSelection}
          onKeyDown={handleKeyDown}
          onChange={(e) => {
            const nextVal = e.target.value;
            const nextCaret = e.target.selectionStart ?? nextVal.length;
            setSelection({start: nextCaret, end: e.target.selectionEnd ?? nextCaret});
            setDismissedAt(null);
            onValueChange(nextVal, nextCaret);
          }}
          className={`relative z-10 block w-full resize-none overflow-y-auto border-0 bg-transparent text-transparent caret-black selection:bg-sky-500/25 focus:outline-none disabled:cursor-not-allowed dark:caret-white ${inputClassName}`}
        />
      </div>
    );
  },
);
