import { cookTimersWanted } from '#lib/server/cook-timers.ts';
import { features } from '#lib/server/features.ts';
import type { LayoutServerLoad } from './$types';

export const load: LayoutServerLoad = ({ locals }) => ({ user: locals.user, ui: locals.uiLang, features: features(), reportTimers: !!locals.user && cookTimersWanted() });
