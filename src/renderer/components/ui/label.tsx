/**
 * src/renderer/components/ui/label.tsx
 *
 * Vendored from shadcn/ui (new-york style), adapted to the Tailwind 4 tokens in globals.css.
 * Editable source. A plain `label` element rather than the Radix wrapper.
 */

import type { ComponentProps } from 'react';

import { cn } from '@/lib/utils';

export function Label({ className, ...props }: ComponentProps<'label'>) {
  return (
    <label
      data-slot="label"
      className={cn(
        'flex items-center gap-2 text-sm leading-none font-medium select-none peer-disabled:cursor-not-allowed peer-disabled:opacity-50',
        className,
      )}
      {...props}
    />
  );
}
