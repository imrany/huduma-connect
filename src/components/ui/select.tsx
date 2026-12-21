import {Check, ChevronDown, Search, X} from 'lucide-react';
import React, {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {createPortal} from 'react-dom';
import {cn} from '../../lib/utils.ts';

interface ParsedOption {
  value: string;
  label: string;
  searchText: string;
  disabled: boolean;
  group?: string;
}

export interface SelectProps
  extends Omit<React.SelectHTMLAttributes<HTMLSelectElement>, 'children'> {
  children?: React.ReactNode;
  placeholder?: string;
  searchPlaceholder?: string;
  emptyMessage?: string;
  searchable?: boolean;
}

function extractText(node: React.ReactNode): string {
  if (node == null || typeof node === 'boolean') return '';
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(extractText).join('');
  if (React.isValidElement<{children?: React.ReactNode}>(node)) {
    return extractText(node.props.children);
  }
  return '';
}

function parseOptions(children: React.ReactNode, currentGroup?: string): ParsedOption[] {
  const result: ParsedOption[] = [];
  React.Children.forEach(children, (child) => {
    if (!React.isValidElement(child)) return;

    if (child.type === React.Fragment) {
      const fragProps = child.props as {children?: React.ReactNode};
      result.push(...parseOptions(fragProps.children, currentGroup));
      return;
    }

    if (child.type === 'optgroup') {
      const groupProps = child.props as {label?: string; children?: React.ReactNode};
      result.push(...parseOptions(groupProps.children, groupProps.label));
      return;
    }

    if (child.type === 'option') {
      const optProps = child.props as React.OptionHTMLAttributes<HTMLOptionElement> & {
        children?: React.ReactNode;
      };
      const labelText = extractText(optProps.children).trim();
      const rawValue = optProps.value !== undefined ? String(optProps.value) : labelText;
      const displayLabel = labelText || rawValue;
      result.push({
        value: rawValue,
        label: displayLabel,
        searchText: `${displayLabel} ${rawValue} ${currentGroup ?? ''}`.toLowerCase(),
        disabled: Boolean(optProps.disabled),
        group: currentGroup,
      });
    }
  });
  return result;
}

interface PopoverCoords {
  top?: number;
  bottom?: number;
  left: number;
  width: number;
  maxHeight: number;
  openUpward: boolean;
}

function computePopoverCoords(triggerEl: HTMLElement): PopoverCoords {
  const rect = triggerEl.getBoundingClientRect();
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const margin = 12;
  const gap = 6;
  const desiredWidth = Math.min(Math.max(rect.width, 228), Math.max(vw - margin * 2, 180));
  let left = rect.left;
  if (left + desiredWidth > vw - margin) {
    left = Math.max(margin, vw - margin - desiredWidth);
  }
  if (left < margin) left = margin;

  const spaceBelow = vh - rect.bottom - gap - margin;
  const spaceAbove = rect.top - gap - margin;
  const openUpward = spaceBelow < 220 && spaceAbove > spaceBelow;
  const availableSpace = Math.max(140, Math.min(340, openUpward ? spaceAbove : spaceBelow));

  if (openUpward) {
    return {
      bottom: vh - rect.top + gap,
      left,
      width: desiredWidth,
      maxHeight: availableSpace,
      openUpward: true,
    };
  }
  return {
    top: rect.bottom + gap,
    left,
    width: desiredWidth,
    maxHeight: availableSpace,
    openUpward: false,
  };
}

function getWrapperWidthClass(className?: string): string {
  if (!className) return 'w-full';
  const tokens = className.split(/\s+/);
  const hasAutoWidth = tokens.some((t) => /^(?:[a-z0-9-]+:)?w-(?:auto|fit|max|min)$/.test(t));
  if (hasAutoWidth) {
    return 'inline-block max-w-full';
  }
  return 'w-full';
}

export const Select = React.forwardRef<HTMLButtonElement, SelectProps>(
  (
    {
      children,
      className,
      value,
      defaultValue,
      onChange,
      disabled = false,
      required = false,
      name,
      id,
      title,
      placeholder,
      searchPlaceholder = 'Search options…',
      emptyMessage = 'No matching options found.',
      searchable = true,
      autoFocus,
      style,
      'aria-label': ariaLabel,
      'aria-labelledby': ariaLabelledBy,
      'aria-describedby': ariaDescribedBy,
      'aria-invalid': ariaInvalid,
      onBlur,
      onFocus,
    },
    ref,
  ) => {
    const generatedId = useId();
    const listboxId = `${generatedId}-listbox`;
    const isControlled = value !== undefined;

    const options = useMemo(() => parseOptions(children), [children]);

    const [internalValue, setInternalValue] = useState<string>(() => {
      if (defaultValue !== undefined) return String(defaultValue);
      return options[0]?.value ?? '';
    });

    const currentValue = isControlled ? String(value ?? '') : internalValue;

    const [open, setOpen] = useState(false);
    const [search, setSearch] = useState('');
    const [activeIndex, setActiveIndex] = useState<number>(-1);
    const [coords, setCoords] = useState<PopoverCoords | null>(null);

    const containerRef = useRef<HTMLDivElement | null>(null);
    const triggerRef = useRef<HTMLButtonElement | null>(null);
    const popoverRef = useRef<HTMLDivElement | null>(null);
    const searchInputRef = useRef<HTMLInputElement | null>(null);
    const optionRefs = useRef<Array<HTMLButtonElement | null>>([]);

    const setRefs = useCallback(
      (node: HTMLButtonElement | null) => {
        triggerRef.current = node;
        if (typeof ref === 'function') {
          ref(node);
        } else if (ref) {
          (ref as React.MutableRefObject<HTMLButtonElement | null>).current = node;
        }
      },
      [ref],
    );

    const selectedOption = useMemo(
      () => options.find((opt) => opt.value === currentValue) ?? null,
      [options, currentValue],
    );

    const filteredOptions = useMemo(() => {
      const q = search.trim().toLowerCase();
      if (!q) return options;
      return options.filter((opt) => opt.searchText.includes(q));
    }, [options, search]);

    const updatePosition = useCallback(() => {
      if (!triggerRef.current) return;
      setCoords(computePopoverCoords(triggerRef.current));
    }, []);

    useLayoutEffect(() => {
      if (!open) return;
      updatePosition();
    }, [open, updatePosition, filteredOptions.length]);

    useEffect(() => {
      if (!open) return;

      const handleOutside = (event: MouseEvent | TouchEvent) => {
        const target = event.target as Node | null;
        if (!target) return;
        if (containerRef.current?.contains(target)) return;
        if (popoverRef.current?.contains(target)) return;
        setOpen(false);
      };

      const handleKeyCapture = (event: KeyboardEvent) => {
        if (event.key === 'Escape') {
          event.preventDefault();
          event.stopPropagation();
          setOpen(false);
          triggerRef.current?.focus();
        }
      };

      const handleScrollOrResize = () => updatePosition();

      document.addEventListener('mousedown', handleOutside);
      document.addEventListener('touchstart', handleOutside);
      window.addEventListener('keydown', handleKeyCapture, true);
      window.addEventListener('resize', handleScrollOrResize);
      window.addEventListener('scroll', handleScrollOrResize, true);
      return () => {
        document.removeEventListener('mousedown', handleOutside);
        document.removeEventListener('touchstart', handleOutside);
        window.removeEventListener('keydown', handleKeyCapture, true);
        window.removeEventListener('resize', handleScrollOrResize);
        window.removeEventListener('scroll', handleScrollOrResize, true);
      };
    }, [open, updatePosition]);

    useEffect(() => {
      if (open) {
        const selectedIdx = filteredOptions.findIndex(
          (opt) => opt.value === currentValue && !opt.disabled,
        );
        const firstEnabledIdx = filteredOptions.findIndex((opt) => !opt.disabled);
        setActiveIndex(selectedIdx >= 0 ? selectedIdx : firstEnabledIdx);
        window.setTimeout(() => {
          if (searchable) {
            searchInputRef.current?.focus({preventScroll: true});
          }
        }, 16);
      } else {
        setSearch('');
        setActiveIndex(-1);
        setCoords(null);
      }
    }, [open]);

    useEffect(() => {
      if (!open) return;
      const firstEnabled = filteredOptions.findIndex((opt) => !opt.disabled);
      setActiveIndex(firstEnabled);
    }, [search]);

    useEffect(() => {
      if (!open || activeIndex < 0) return;
      const el = optionRefs.current[activeIndex];
      el?.scrollIntoView({block: 'nearest'});
    }, [open, activeIndex]);

    const commitSelection = useCallback(
      (nextValue: string) => {
        if (!isControlled) {
          setInternalValue(nextValue);
        }
        if (onChange) {
          const fakeTarget = {
            value: nextValue,
            name: name ?? '',
            id: id ?? '',
            type: 'select-one',
          } as unknown as HTMLSelectElement;
          const syntheticEvent = {
            target: fakeTarget,
            currentTarget: fakeTarget,
            preventDefault: () => {},
            stopPropagation: () => {},
          } as React.ChangeEvent<HTMLSelectElement>;
          onChange(syntheticEvent);
        }
        setOpen(false);
        triggerRef.current?.focus({preventScroll: true});
      },
      [isControlled, onChange, name, id],
    );

    const moveActive = useCallback(
      (direction: 1 | -1) => {
        if (filteredOptions.length === 0) return;
        let idx = activeIndex;
        for (let step = 0; step < filteredOptions.length; step += 1) {
          idx = (idx + direction + filteredOptions.length) % filteredOptions.length;
          if (!filteredOptions[idx].disabled) {
            setActiveIndex(idx);
            return;
          }
        }
      },
      [filteredOptions, activeIndex],
    );

    const handleTriggerKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>) => {
      if (disabled) return;
      if (
        event.key === 'ArrowDown' ||
        event.key === 'ArrowUp' ||
        event.key === 'Enter' ||
        event.key === ' '
      ) {
        event.preventDefault();
        setOpen(true);
      }
    };

    const handleSearchKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
      if (event.key === 'ArrowDown') {
        event.preventDefault();
        moveActive(1);
      } else if (event.key === 'ArrowUp') {
        event.preventDefault();
        moveActive(-1);
      } else if (event.key === 'Enter') {
        event.preventDefault();
        const target =
          activeIndex >= 0 && filteredOptions[activeIndex] && !filteredOptions[activeIndex].disabled
            ? filteredOptions[activeIndex]
            : filteredOptions.find((opt) => !opt.disabled);
        if (target) {
          commitSelection(target.value);
        }
      } else if (event.key === 'Tab') {
        setOpen(false);
      }
    };

    const displayText = selectedOption?.label ?? placeholder ?? '';
    const isPlaceholderShown = !selectedOption || (selectedOption.value === '' && Boolean(placeholder));
    const listMaxHeight = Math.max(100, (coords?.maxHeight ?? 280) - (searchable ? 56 : 8));
    const showGroupHeaders = options.some((o) => Boolean(o.group));
    const wrapperWidthClass = getWrapperWidthClass(className);

    return (
      <div ref={containerRef} className={cn('relative min-w-0', wrapperWidthClass)}>
        {required && (
          <input
            tabIndex={-1}
            aria-hidden="true"
            required
            name={name}
            value={currentValue}
            onChange={() => {}}
            className="pointer-events-none absolute inset-x-0 bottom-0 h-0 opacity-0"
          />
        )}
        {name && !required && <input type="hidden" name={name} value={currentValue} />}

        <button
          ref={setRefs}
          id={id}
          type="button"
          title={title}
          autoFocus={autoFocus}
          disabled={disabled}
          role="combobox"
          aria-expanded={open}
          aria-haspopup="listbox"
          aria-controls={listboxId}
          aria-label={ariaLabel}
          aria-labelledby={ariaLabelledBy}
          aria-describedby={ariaDescribedBy}
          aria-invalid={ariaInvalid}
          style={style}
          onClick={() => {
            if (!disabled) setOpen((prev) => !prev);
          }}
          onKeyDown={handleTriggerKeyDown}
          onFocus={onFocus as unknown as React.FocusEventHandler<HTMLButtonElement>}
          onBlur={onBlur as unknown as React.FocusEventHandler<HTMLButtonElement>}
          className={cn(
            'flex w-full items-center justify-between gap-2 rounded-lg border border-neutral-300 bg-white px-3.5 py-2.5 text-left text-sm text-black transition hover:border-neutral-400 focus:border-red-600 focus:outline-none focus:ring-2 focus:ring-red-600/15 disabled:cursor-not-allowed disabled:bg-neutral-50 disabled:opacity-60 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-100 dark:hover:border-neutral-500 dark:disabled:bg-neutral-800',
            open && 'border-red-600 ring-2 ring-red-600/15 dark:border-red-500',
            className,
          )}
        >
          <span
            className={cn(
              'min-w-0 flex-1 truncate',
              isPlaceholderShown && 'text-neutral-400 dark:text-neutral-500',
            )}
          >
            {displayText || '\u00A0'}
          </span>
          <ChevronDown
            className={cn(
              'h-4 w-4 shrink-0 text-neutral-400 transition-transform dark:text-neutral-500',
              open && 'rotate-180 text-red-600 dark:text-red-400',
            )}
            aria-hidden="true"
          />
        </button>

        {open &&
          coords &&
          typeof document !== 'undefined' &&
          createPortal(
            <div
              ref={popoverRef}
              onClick={(e) => e.stopPropagation()}
              onMouseDown={(e) => e.stopPropagation()}
              style={{
                position: 'fixed',
                top: coords.top,
                bottom: coords.bottom,
                left: coords.left,
                width: coords.width,
                zIndex: 9999,
              }}
              className="overflow-hidden rounded-xl border border-neutral-200 bg-white shadow-lg dark:border-neutral-800 dark:bg-neutral-900"
            >
              {searchable && (
                <div className="border-b border-neutral-200 bg-neutral-50 p-2 dark:border-neutral-800 dark:bg-neutral-950">
                  <div className="relative">
                    <Search
                      className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-neutral-400 dark:text-neutral-500"
                      aria-hidden="true"
                    />
                    <input
                      ref={searchInputRef}
                      type="search"
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      onKeyDown={handleSearchKeyDown}
                      placeholder={searchPlaceholder}
                      aria-label={searchPlaceholder}
                      className="w-full rounded-lg border border-neutral-300 bg-white py-1.5 pr-7 pl-8 text-xs text-black placeholder-neutral-400 focus:border-red-600 focus:outline-none focus:ring-2 focus:ring-red-600/15 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-100 dark:placeholder-neutral-500"
                    />
                    {search && (
                      <button
                        type="button"
                        onClick={() => {
                          setSearch('');
                          searchInputRef.current?.focus();
                        }}
                        aria-label="Clear search"
                        className="absolute top-1/2 right-2 -translate-y-1/2 rounded p-0.5 text-neutral-400 hover:text-black dark:hover:text-white"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                  {(search.trim().length > 0 || options.length > 6) && (
                    <div className="mt-1 flex items-center justify-end px-0.5 text-[10px] font-medium text-neutral-500 dark:text-neutral-400">
                      <span className="font-mono tabular-nums">
                        {filteredOptions.length} of {options.length}
                      </span>
                    </div>
                  )}
                </div>
              )}

              <div
                id={listboxId}
                role="listbox"
                aria-label={ariaLabel}
                style={{maxHeight: listMaxHeight}}
                className="divide-y divide-neutral-100 overflow-y-auto dark:divide-neutral-800/80"
              >
                {filteredOptions.length === 0 ? (
                  <div className="px-3.5 py-5 text-center text-xs text-neutral-500 dark:text-neutral-400">
                    {search.trim() ? `No option matches “${search.trim()}”.` : emptyMessage}
                  </div>
                ) : (
                  filteredOptions.map((opt, idx) => {
                    const isSelected = opt.value === currentValue;
                    const isActive = idx === activeIndex;
                    const prevGroup = idx > 0 ? filteredOptions[idx - 1].group : undefined;
                    const showHeader = showGroupHeaders && opt.group && opt.group !== prevGroup;

                    return (
                      <React.Fragment key={`${opt.group ?? 'default'}::${opt.value}::${idx}`}>
                        {showHeader && (
                          <div className="bg-neutral-50 px-3 py-1 text-[10px] font-semibold uppercase tracking-wide text-neutral-500 dark:bg-neutral-950 dark:text-neutral-400">
                            {opt.group}
                          </div>
                        )}
                        <button
                          ref={(el) => {
                            optionRefs.current[idx] = el;
                          }}
                          type="button"
                          role="option"
                          aria-selected={isSelected}
                          disabled={opt.disabled}
                          onMouseEnter={() => {
                            if (!opt.disabled) setActiveIndex(idx);
                          }}
                          onClick={() => {
                            if (!opt.disabled) commitSelection(opt.value);
                          }}
                          className={cn(
                            'flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-xs transition',
                            opt.disabled && 'cursor-not-allowed opacity-45',
                            isSelected
                              ? 'bg-red-50/75 font-semibold text-black dark:bg-red-950/40 dark:text-white'
                              : isActive
                                ? 'bg-neutral-100/80 text-black dark:bg-neutral-800 dark:text-white'
                                : 'bg-white text-neutral-800 hover:bg-neutral-50 dark:bg-neutral-900 dark:text-neutral-200 dark:hover:bg-neutral-800',
                          )}
                        >
                          <span className="min-w-0 flex-1 break-words">{opt.label}</span>
                          {isSelected && (
                            <Check
                              className="h-3.5 w-3.5 shrink-0 text-red-600 dark:text-red-400"
                              aria-hidden="true"
                            />
                          )}
                        </button>
                      </React.Fragment>
                    );
                  })
                )}
              </div>
            </div>,
            document.body,
          )}
      </div>
    );
  },
);
Select.displayName = 'Select';
