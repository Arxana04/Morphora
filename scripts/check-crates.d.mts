export function allowed(expression: string | null): boolean;
export function problems(packages: { name: string; version: string; license: string | null; source: string | null }[], notices: string): string[];
