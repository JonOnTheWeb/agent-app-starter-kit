/**
 * src/renderer/components/layout/Shell.tsx
 *
 * The single-page layout: a sidebar listing every entry in `ROUTES`, a header naming the
 * active screen, and a scrollable content area that renders it. Rendered by `App` once
 * setup is complete. It holds no state of its own beyond what the router provides.
 */

import { ROUTES, useRoute } from '@/lib/router';
import { cn } from '@/lib/utils';

interface ShellProps {
  /** Display name from the manifest, shown at the top of the sidebar. */
  appName: string;
}

export default function Shell({ appName }: ShellProps) {
  const { route, navigate } = useRoute();
  const active = ROUTES.find((entry) => entry.id === route);
  const Screen = active?.component;

  return (
    <div className="flex h-screen">
      <aside className="flex w-56 shrink-0 flex-col border-r border-sidebar-border bg-sidebar text-sidebar-foreground">
        <div className="px-4 py-4 text-sm font-semibold">{appName}</div>
        <nav aria-label="Screens" className="flex flex-col gap-1 px-2">
          {ROUTES.map((entry) => {
            const Icon = entry.icon;
            const current = entry.id === route;
            return (
              <button
                key={entry.id}
                type="button"
                aria-current={current ? 'page' : undefined}
                onClick={() => navigate(entry.id)}
                className={cn(
                  'flex items-center gap-2 rounded-md px-3 py-2 text-left text-sm outline-none transition-colors focus-visible:ring-[3px] focus-visible:ring-ring/50',
                  current
                    ? 'bg-accent font-medium text-accent-foreground'
                    : 'text-muted-foreground hover:bg-accent/50 hover:text-foreground',
                )}
              >
                <Icon className="size-4" aria-hidden="true" />
                {entry.title}
              </button>
            );
          })}
        </nav>
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-14 shrink-0 items-center border-b px-6">
          <h1 className="text-base font-semibold">{active?.title ?? 'Not found'}</h1>
        </header>
        <main className="flex-1 overflow-y-auto p-6">
          {Screen === undefined ? (
            <p className="text-sm text-muted-foreground">
              No screen is registered for "{route}". Add an entry to ROUTES in src/renderer/lib/router.tsx.
            </p>
          ) : (
            <Screen />
          )}
        </main>
      </div>
    </div>
  );
}
