export const exportExtensions = {
  ped: '.ped',
  GA4GH: '.json',
  invitae: '.xml',
  canrisk: '.txt',
  svg: '.svg',
  png: '.png',
  pdf: '.pdf'
} as const;

const extensions: string[] = Object.values(exportExtensions);

// The format selector owns the extension, even when pasting a complete file name.
export function exportBaseName(value: string): string {
  let name = value.replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').trim().replace(/[. ]+$/, '');
  while (name) {
    const dot = name.lastIndexOf('.');
    if (dot < 0 || !extensions.includes(name.slice(dot).toLowerCase())) break;
    name = name.slice(0, dot).replace(/[. ]+$/, '');
  }
  name = name.replace(/^[. ]+/, '');
  // Windows reserves these names even when followed by a file extension.
  return /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\.|$)/i.test(name) ? '_' + name : name;
}
