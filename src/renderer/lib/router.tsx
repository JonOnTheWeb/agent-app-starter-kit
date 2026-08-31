/**
 * src/renderer/lib/router.tsx
 *
 * The in-app router. There is one window and a handful of screens, so a URL router would
 * be more machinery than the problem needs: the active screen is a string in React state,
 * shared through a context. The sidebar reads `ROUTES` to draw its entries and the shell
 * renders whichever component is active.
 *
 * Adding a screen is two steps: create a component under `src/renderer/screens/`, then
 * add one entry to `ROUTES` below. See `.claude/skills/add-screen/SKILL.md`.
 */

import { FlaskConical, LayoutDashboard, ShieldCheck, type LucideIcon } from 'lucide-react';
import { createContext, useContext, useState, type ComponentType, type ReactNode } from 'react';

import Dashboard from '@/screens/Dashboard';
import Example from '@/screens/Example';
import Permissions from '@/screens/Permissions';

export type Route = 'dashboard' | 'permissions' | 'example';

export interface RouteDefinition {
  id: Route;
  /** Shown in the sidebar entry and as the header of the screen. */
  title: string;
  icon: LucideIcon;
  component: ComponentType;
}

const ROUTES: readonly RouteDefinition[] = [
  { id: 'dashboard', title: 'Dashboard', icon: LayoutDashboard, component: Dashboard },
  { id: 'permissions', title: 'Permissions', icon: ShieldCheck, component: Permissions },
  { id: 'example', title: 'Example', icon: FlaskConical, component: Example },
];

interface RouterState {
  route: Route;
  navigate: (route: Route) => void;
}

const RouterContext = createContext<RouterState | null>(null);

function RouterProvider({ children }: { children: ReactNode }) {
  const [route, setRoute] = useState<Route>('dashboard');
  return <RouterContext.Provider value={{ route, navigate: setRoute }}>{children}</RouterContext.Provider>;
}

function useRoute(): RouterState {
  const state = useContext(RouterContext);
  if (state === null) {
    throw new Error('useRoute must be called inside RouterProvider.');
  }
  return state;
}

// The table and the hook live beside the provider on purpose, so the whole routing
// pattern is one short file. The cost is that editing this file triggers a full reload
// in development rather than a hot swap, which is what the disabled rule warns about.
// eslint-disable-next-line react-refresh/only-export-components
export { ROUTES, RouterProvider, useRoute };
