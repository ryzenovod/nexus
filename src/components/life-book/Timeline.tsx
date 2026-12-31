import type { ReactNode } from 'react';

// Adapted from timDeHof/shadcn-timeline (MIT). Single rail for narrow reading layouts.
export function Timeline({ children }: { children: ReactNode }) {
  return <ol className="relative flex flex-col gap-6">{children}</ol>;
}

export function TimelineItem({ title, description, icon }: {
  title: string;
  description: string;
  icon: ReactNode;
}) {
  return (
    <li className="group relative grid grid-cols-[2rem_minmax(0,1fr)] items-start gap-4">
      <div aria-hidden="true" className="flex flex-col items-center">
        <div className="relative z-10 flex size-8 items-center justify-center rounded-full bg-muted text-zinc-200">
          {icon}
        </div>
        <div className="absolute bottom-[-1.5rem] top-8 w-px bg-zinc-800 group-last:hidden" />
      </div>
      <div className="min-w-0 pt-1">
        <h4 className="font-medium leading-tight text-zinc-100">{title}</h4>
        <p className="mt-1 break-words text-sm leading-6 text-zinc-400">{description}</p>
      </div>
    </li>
  );
}
