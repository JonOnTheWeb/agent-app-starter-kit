/**
 * src/renderer/components/ui/skeleton.tsx
 *
 * Vendored from shadcn/ui (new-york style), adapted to the Tailwind 4 tokens in globals.css.
 * Editable source. Size it with `className`; it has no dimensions of its own.
 */

import type { ComponentProps } from 'react';

import { cn } from '@/lib/utils';

export function Skeleton({ className, ...props }: ComponentProps<'div'>) {
  return (
    <div
      data-slot="skeleton"
      aria-hidden="true"
      className={cn('animate-pulse rounded-md bg-accent', className)}
      {...props}
    />
  );
}
