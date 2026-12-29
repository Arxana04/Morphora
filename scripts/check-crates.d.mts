export function allowed(expression: string | null): boolean;
export function problems(packages: { name: string; version: string; license: string | null; source: string | null }[], notices: string): string[];
export const UNCHANGED_MPL: string[];
export function desktopProblems(packages: { name: string; version: string; license: string | null; source: string | null }[], notices: string): string[];
