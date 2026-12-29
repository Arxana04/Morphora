import type { Performance2D, Values } from '@character-studio/puppet';

export interface CastMember {
  file: string;
  label?: string;
  title?: string;
  greeting?: boolean;
  /** Optional normalized crown and sole positions. Align casts drawn with different margins. */
  body?: { top: number; bottom: number };
  pose?: Values;
  take?: Performance2D;
  /** Upper arm lift in degrees that returns a drawn T-pose. Undefined for unknown drawing poses. */
  tPose?: number;
}

export function pageData(file: Uint8Array, fields: Omit<CastMember, 'file'>): CastMember {
  const blocks: string[] = [];
  // 24 KiB is a multiple of 3. No base64 padding until the very last block.
  for (let i = 0; i < file.length; i += 24576) blocks.push(btoa(String.fromCharCode(...file.subarray(i, i + 24576))));
  return { ...fields, file: blocks.join('') };
}

export function renderPage(template: string, members: CastMember[]) {
  if (!members.length || members.length > 2) throw Error('The stage needs one or two characters.');
  // The data is inert even when a project name contains a closing script tag.
  return template.replace('<!--CAST-->', () => JSON.stringify(members).replaceAll('<', '\\u003c'));
}
