import { createContext, useContext } from 'react';
import type { ModuleNavItem } from './moduleTypes';

/** The sidebar entries the signed-in person is allowed to see (set by AppLayout). */
export const NavContext = createContext<ModuleNavItem[]>([]);
export const useVisibleNav = () => useContext(NavContext);
