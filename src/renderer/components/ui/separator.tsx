/**
 * src/renderer/components/ui/separator.tsx
 *
 * Vendored from shadcn/ui (new-york style), adapted to the Tailwind 4 tokens in globals.css.
 * Editable source. A decorative `div` rather than the Radix primitive.
 */

import type { ComponentProps } from 'react';

import { cn } from '@/lib/utils';

interface SeparatorProps extends ComponentProps<'div'> {
  orientation?: 'horizontal' | 'vertical';
}

export function Separator({ className, orientation = 'horizontal', ...props }: SeparatorProps) {
  return (
    <div
      data-slot="separator"
      role="none"
      className={cn('shrink-0 bg-border', orientation === 'horizontal' ? 'h-px w-full' : 'h-full w-px', className)}
      {...props}
    />
  );
}
