import {AnimatePresence, motion} from 'motion/react';
import React, {useEffect, useRef} from 'react';
import {Terminal} from 'lucide-react';
import {FAST_TRANSITION} from '../../lib/motion.ts';
import {
  Dialog,
  DialogBody,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '../ui/dialog.tsx';

export type SlashCommandCategory = 'navigation' | 'chat' | 'desk' | 'admin';

export interface SlashCommandDef {
  id: string;
  /** Primary command name without leading slash (e.g. "desk"). */
  name: string;
  aliases?: ReadonlyArray<string>;
  /** Optional usage argument hint shown next to /name (e.g. "[room]" or "[query]"). */
  argHint?: string;
  /** Concise single-line description shown in palette & /help. */
  description: string;
  category: SlashCommandCategory;
  keywords?: ReadonlyArray<string>;
  /** Role badge label shown softly on restricted commands (e.g. "Staff", "Admin", "Partner"). */
  roleBadge?: string;
  icon: React.ReactNode;
  /**
   * When true, pressing Tab (or selecting with empty inline arg when `supportsArgAutocomplete` is set)
   * fills `/name ` into the composer instead of immediately running with empty args.
   */
  prefersArgFill?: boolean;
  /** Run the command with optional trailing argument text. */
  execute: (args: string) => void | Promise<void>;
}

export interface SlashArgOption {
  id: string;
  label: string;
  sublabel?: string;
  badge?: string;
  icon?: React.ReactNode;
  onSelect: () => void;
}

export interface SlashTrigger {
  mode: 'command' | 'arg';
  commandName: string;
  query: string;
}

export const SLASH_CATEGORY_LABELS: Record<SlashCommandCategory, string> = {
  navigation: 'Navigation & Discovery',
  chat: 'Chat & Utilities',
  desk: 'Desk Officer Tools',
  admin: 'Admin, Room & Partner',
};

export const SLASH_CATEGORY_ORDER: ReadonlyArray<SlashCommandCategory> = [
  'navigation',
  'chat',
  'desk',
  'admin',
];

const ARG_AUTOCOMPLETE_COMMANDS = new Set([
  'desk',
  'goto',
  'room',
  'dm',
  'message',
  'pm',
  'priority',
  'queue',
  'as',
  'theme',
  'share-event',
  'event',
  'reply',
  'canned',
  'snippet',
]);

/**
 * Detects Discord-style slash commands at the start of the composer:
 * - `/foo` (while typing the command name on the first line) -> mode 'command'
 * - `/desk passport` or `/dm john` -> mode 'arg'
 */
export function detectSlashTrigger(
  text: string,
  caretIndex: number | null,
): SlashTrigger | null {
  if (!text.startsWith('/')) return null;
  const pos = typeof caretIndex === 'number' ? caretIndex : text.length;
  // Keep slash popup scoped to the first line so multiline pasted URLs/paths don't hijack typing
  const firstNewline = text.indexOf('\n');
  if (firstNewline !== -1 && pos > firstNewline) return null;

  const firstLine = firstNewline === -1 ? text : text.slice(0, firstNewline);
  const cmdOnlyMatch = /^\/([^\s]*)$/.exec(firstLine);
  if (cmdOnlyMatch) {
    return {
      mode: 'command',
      commandName: (cmdOnlyMatch[1] || '').toLowerCase(),
      query: (cmdOnlyMatch[1] || '').toLowerCase(),
    };
  }

  const withArgMatch = /^\/([a-zA-Z0-9_-]+)\s+(.*)$/.exec(firstLine);
  if (withArgMatch) {
    const cmdName = withArgMatch[1].toLowerCase();
    if (ARG_AUTOCOMPLETE_COMMANDS.has(cmdName)) {
      return {
        mode: 'arg',
        commandName: cmdName,
        query: withArgMatch[2] || '',
      };
    }
  }

  return null;
}

export function filterSlashCommands(
  commands: ReadonlyArray<SlashCommandDef>,
  rawQuery: string,
): SlashCommandDef[] {
  const q = rawQuery.trim().toLowerCase();
  if (!q) return [...commands];

  const scored: Array<{cmd: SlashCommandDef; rank: number}> = [];
  for (const cmd of commands) {
    const nameLower = cmd.name.toLowerCase();
    const aliases = (cmd.aliases || []).map((a) => a.toLowerCase());
    const keywords = (cmd.keywords || []).map((k) => k.toLowerCase());
    const descLower = cmd.description.toLowerCase();

    if (nameLower === q) {
      scored.push({cmd, rank: 0});
    } else if (nameLower.startsWith(q)) {
      scored.push({cmd, rank: 1});
    } else if (aliases.some((a) => a === q)) {
      scored.push({cmd, rank: 2});
    } else if (aliases.some((a) => a.startsWith(q))) {
      scored.push({cmd, rank: 3});
    } else if (nameLower.includes(q) || aliases.some((a) => a.includes(q))) {
      scored.push({cmd, rank: 4});
    } else if (keywords.some((k) => k.includes(q)) || descLower.includes(q)) {
      scored.push({cmd, rank: 5});
    }
  }

  scored.sort((a, b) => a.rank - b.rank || a.cmd.name.localeCompare(b.cmd.name));
  return scored.map((entry) => entry.cmd);
}

/**
 * Resolves a raw submitted composer string like `/events` or `/shrug hello` against available
 * commands. Returns `{command, args}` if matched, or `null` otherwise.
 */
export function matchSubmittedSlashCommand(
  rawText: string,
  commands: ReadonlyArray<SlashCommandDef>,
): {command: SlashCommandDef; args: string} | null {
  const trimmed = rawText.trim();
  if (!trimmed.startsWith('/')) return null;
  const match = /^\/([a-zA-Z0-9_-]+)(?:\s+([\s\S]*))?$/.exec(trimmed);
  if (!match) return null;
  const token = match[1].toLowerCase();
  const args = (match[2] || '').trim();
  const cmd = commands.find(
    (c) =>
      c.name.toLowerCase() === token ||
      (c.aliases || []).some((alias) => alias.toLowerCase() === token),
  );
  if (!cmd) return null;
  return {command: cmd, args};
}

interface SlashCommandPaletteProps {
  open: boolean;
  mode: 'command' | 'arg';
  headerTitle: string;
  commands: ReadonlyArray<SlashCommandDef>;
  argOptions?: ReadonlyArray<SlashArgOption>;
  highlightIdx: number;
  emptyLabel?: string;
  accentColor?: string;
  onSelectCommand: (cmd: SlashCommandDef) => void;
  onSelectArgOption?: (option: SlashArgOption) => void;
}

export const SlashCommandPalette: React.FC<SlashCommandPaletteProps> = ({
  open,
  mode,
  headerTitle,
  commands,
  argOptions = [],
  highlightIdx,
  emptyLabel = 'No matching command. Try /help.',
  accentColor = '#DC2626',
  onSelectCommand,
  onSelectArgOption,
}) => {
  const listRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open || !listRef.current) return;
    const activeEl = listRef.current.querySelector<HTMLElement>('[data-slash-active="true"]');
    if (activeEl) {
      activeEl.scrollIntoView({block: 'nearest'});
    }
  }, [open, highlightIdx, mode, commands.length, argOptions.length]);

  const itemCount = mode === 'command' ? commands.length : argOptions.length;

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{opacity: 0, y: 6}}
          animate={{opacity: 1, y: 0}}
          exit={{opacity: 0, y: 4}}
          transition={FAST_TRANSITION}
          role="listbox"
          aria-label={headerTitle}
          className="absolute bottom-full left-0 right-0 z-30 mb-2 overflow-hidden rounded-lg border border-neutral-200 bg-white shadow-xl dark:border-neutral-700 dark:bg-neutral-900"
        >
          <div className="flex items-center justify-between border-b border-neutral-100 bg-neutral-50 px-3.5 py-2 text-xs font-semibold text-neutral-600 dark:border-neutral-800 dark:bg-neutral-950 dark:text-neutral-400">
            <span className="flex items-center gap-1.5">
              <Terminal className="h-3.5 w-3.5" style={{color: accentColor}} />
              <span>{headerTitle}</span>
            </span>
            <span className="hidden font-mono text-[10px] font-normal text-neutral-400 sm:inline">
              ↑↓ navigate · {mode === 'command' ? 'Tab fill · ' : ''}Enter select · Esc close
            </span>
          </div>

          <div ref={listRef} className="max-h-64 overflow-y-auto p-1">
            {itemCount === 0 ? (
              <div className="px-3 py-3 text-xs text-neutral-500 dark:text-neutral-400">
                {emptyLabel}
              </div>
            ) : mode === 'command' ? (
              commands.map((cmd, idx) => {
                const isSelected = idx === highlightIdx;
                return (
                  <button
                    key={cmd.id}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    data-slash-active={isSelected ? 'true' : undefined}
                    onMouseDown={(ev) => {
                      ev.preventDefault();
                      onSelectCommand(cmd);
                    }}
                    className={`flex w-full items-center justify-between gap-3 rounded-md px-2.5 py-2 text-left transition ${
                      isSelected
                        ? 'bg-neutral-100 dark:bg-neutral-800'
                        : 'hover:bg-neutral-50 dark:hover:bg-neutral-800/60'
                    }`}
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <span
                        className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-neutral-200 bg-neutral-50 text-neutral-700 dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-200"
                        aria-hidden
                      >
                        {cmd.icon}
                      </span>
                      <div className="min-w-0">
                        <div className="flex items-baseline gap-1.5">
                          <span
                            className="font-mono text-xs font-bold"
                            style={{color: accentColor}}
                          >
                            /{cmd.name}
                          </span>
                          {cmd.argHint && (
                            <span className="font-mono text-[11px] text-neutral-400 dark:text-neutral-500">
                              {cmd.argHint}
                            </span>
                          )}
                          {cmd.aliases && cmd.aliases.length > 0 && (
                            <span className="hidden font-mono text-[10px] text-neutral-400 sm:inline dark:text-neutral-500">
                              ({cmd.aliases.map((a) => `/${a}`).join(', ')})
                            </span>
                          )}
                        </div>
                        <p className="truncate text-xs text-neutral-600 dark:text-neutral-300">
                          {cmd.description}
                        </p>
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-2">
                      {cmd.roleBadge && (
                        <span className="font-mono text-[10px] font-semibold uppercase tracking-wide text-neutral-500 dark:text-neutral-400">
                          {cmd.roleBadge}
                        </span>
                      )}
                    </div>
                  </button>
                );
              })
            ) : (
              argOptions.map((option, idx) => {
                const isSelected = idx === highlightIdx;
                return (
                  <button
                    key={option.id}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    data-slash-active={isSelected ? 'true' : undefined}
                    onMouseDown={(ev) => {
                      ev.preventDefault();
                      onSelectArgOption?.(option);
                    }}
                    className={`flex w-full items-center justify-between gap-3 rounded-md px-2.5 py-2 text-left transition ${
                      isSelected
                        ? 'bg-neutral-100 dark:bg-neutral-800'
                        : 'hover:bg-neutral-50 dark:hover:bg-neutral-800/60'
                    }`}
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      {option.icon && <span className="shrink-0">{option.icon}</span>}
                      <div className="min-w-0">
                        <div className="truncate text-sm font-semibold text-black dark:text-white">
                          {option.label}
                        </div>
                        {option.sublabel && (
                          <div className="truncate text-xs text-neutral-500 dark:text-neutral-400">
                            {option.sublabel}
                          </div>
                        )}
                      </div>
                    </div>
                    {option.badge && (
                      <span className="shrink-0 font-mono text-[11px] text-neutral-500 dark:text-neutral-400">
                        {option.badge}
                      </span>
                    )}
                  </button>
                );
              })
            )}
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};

interface SlashCommandsHelpDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  commands: ReadonlyArray<SlashCommandDef>;
  accentColor?: string;
  onRunOrFill: (cmd: SlashCommandDef) => void;
}

export const SlashCommandsHelpDialog: React.FC<SlashCommandsHelpDialogProps> = ({
  open,
  onOpenChange,
  commands,
  accentColor = '#DC2626',
  onRunOrFill,
}) => {
  return (
    <Dialog open={open} onOpenChange={onOpenChange} maxWidthClassName="max-w-xl">
      <DialogHeader onClose={() => onOpenChange(false)}>
        <DialogTitle className="flex items-center gap-2">
          <Terminal className="h-4 w-4" style={{color: accentColor}} />
          <span>Slash Commands</span>
        </DialogTitle>
        <DialogDescription>
          Type <span className="font-mono font-semibold text-black dark:text-white">/</span> in the
          message box to filter and run shortcuts tailored to your role. Click any command below to
          try it now.
        </DialogDescription>
      </DialogHeader>
      <DialogBody className="max-h-[68vh] space-y-5 overflow-y-auto">
        {SLASH_CATEGORY_ORDER.map((category) => {
          const group = commands.filter((c) => c.category === category);
          if (group.length === 0) return null;
          return (
            <section key={category} className="space-y-2">
              <h3 className="text-[11px] font-bold uppercase tracking-wider text-neutral-500 dark:text-neutral-400">
                {SLASH_CATEGORY_LABELS[category]}
              </h3>
              <div className="divide-y divide-neutral-100 rounded-lg border border-neutral-200 dark:divide-neutral-800 dark:border-neutral-800">
                {group.map((cmd) => (
                  <button
                    key={cmd.id}
                    type="button"
                    onClick={() => {
                      onOpenChange(false);
                      onRunOrFill(cmd);
                    }}
                    className="flex w-full items-center justify-between gap-3 px-3 py-2.5 text-left transition first:rounded-t-lg last:rounded-b-lg hover:bg-neutral-50 dark:hover:bg-neutral-900"
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <span
                        className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-neutral-200 bg-neutral-50 text-neutral-700 dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-200"
                        aria-hidden
                      >
                        {cmd.icon}
                      </span>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-baseline gap-1.5">
                          <span
                            className="font-mono text-xs font-bold"
                            style={{color: accentColor}}
                          >
                            /{cmd.name}
                          </span>
                          {cmd.argHint && (
                            <span className="font-mono text-[11px] text-neutral-400 dark:text-neutral-500">
                              {cmd.argHint}
                            </span>
                          )}
                          {cmd.aliases && cmd.aliases.length > 0 && (
                            <span className="font-mono text-[10px] text-neutral-400 dark:text-neutral-500">
                              aka {cmd.aliases.map((a) => `/${a}`).join(', ')}
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-neutral-600 dark:text-neutral-300">
                          {cmd.description}
                        </p>
                      </div>
                    </div>
                    {cmd.roleBadge && (
                      <span className="shrink-0 font-mono text-[10px] font-semibold uppercase tracking-wide text-neutral-500 dark:text-neutral-400">
                        {cmd.roleBadge}
                      </span>
                    )}
                  </button>
                ))}
              </div>
            </section>
          );
        })}
      </DialogBody>
    </Dialog>
  );
};
