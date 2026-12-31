// Adapted from shadcn/ui (MIT), new-york-v4. See docs/LIFEBOOK-THIRD-PARTY.md.
import * as React from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { DayPicker, getDefaultClassNames, type DayButton } from 'react-day-picker';
import { ru } from 'react-day-picker/locale';
import { cn } from '@/lib/utils';
import { Button, buttonVariants } from './button';

const defaults = getDefaultClassNames();
const arrow = buttonVariants({ variant: 'ghost', size: 'icon', className: 'size-11 focus-visible:ring-2' });

export function Calendar({ classNames, ...props }: React.ComponentProps<typeof DayPicker>) {
  return <DayPicker
    locale={ru}
    weekStartsOn={1}
    showOutsideDays
    classNames={{
      root: cn('w-full min-w-0', defaults.root),
      months: cn('relative', defaults.months),
      month: cn('flex w-full flex-col gap-4', defaults.month),
      nav: cn('contents', defaults.nav),
      button_previous: cn(arrow, 'absolute top-0 left-0', defaults.button_previous),
      button_next: cn(arrow, 'absolute top-0 right-0', defaults.button_next),
      month_caption: cn('flex h-11 items-center justify-center px-11', defaults.month_caption),
      caption_label: cn('font-medium text-lg first-letter:uppercase', defaults.caption_label),
      month_grid: cn('w-full table-fixed border-collapse', defaults.month_grid),
      weekday: cn('pb-2 text-sm text-zinc-400 font-normal', defaults.weekday),
      day: cn('relative p-0.5 select-none', defaults.day),
      outside: cn('text-zinc-400', defaults.outside),
      disabled: cn('text-zinc-600', defaults.disabled),
      hidden: cn('invisible', defaults.hidden),
      ...classNames,
    }}
    components={{
      Chevron: ({ orientation }) => orientation === 'left' ? <ChevronLeft /> : <ChevronRight />,
      DayButton: CalendarDayButton,
    }}
    {...props}
  />;
}

function CalendarDayButton({ className, day, modifiers, children, ...props }: React.ComponentProps<typeof DayButton>) {
  const ref = React.useRef<HTMLButtonElement>(null);
  React.useEffect(() => {
    if (modifiers.focused) ref.current?.focus();
  }, [modifiers.focused]);
  return <Button ref={ref} variant="ghost" size="icon"
    data-day={day.date.toLocaleDateString('sv-SE')}
    className={cn('relative h-11 w-full rounded-lg text-base font-normal tabular-nums focus-visible:ring-2 active:bg-accent sm:h-12',
      modifiers.today && 'ring-1 ring-inset ring-zinc-500',
      modifiers.marked && 'bg-zinc-800 font-semibold',
      modifiers.selected && 'bg-zinc-100 text-zinc-950 hover:bg-white hover:text-zinc-950',
      className)} {...props}>
    {children}
    {modifiers.marked && <span aria-hidden="true" className={cn('absolute bottom-1.5 h-0.5 w-3 rounded-full',
      modifiers.selected ? 'bg-zinc-700' : 'bg-emerald-300')} />}
  </Button>;
}
