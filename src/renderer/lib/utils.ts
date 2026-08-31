/**
 * src/renderer/lib/utils.ts
 *
 * The `cn` helper every shadcn component uses to merge Tailwind class names. Conflicting
 * utilities resolve in favour of the later argument, which is what lets a caller override
 * a component's defaults with a `className` prop.
 */

import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}
