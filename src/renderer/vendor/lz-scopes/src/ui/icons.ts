// @ts-nocheck -- vendort aus larszu/lz-scopes, dort geprueft (scripts/lz-scopes-vendor.mjs)
// Small stroke icons for the application chrome. The parent button owns the accessible name.
const paths = {
  sidebar: 'M4 3.5h12a1.5 1.5 0 0 1 1.5 1.5v10a1.5 1.5 0 0 1-1.5 1.5H4A1.5 1.5 0 0 1 2.5 15V5A1.5 1.5 0 0 1 4 3.5Z M7 4v12',
  settings: 'M8 2h4l.5 2 1.4.8 2-.6 2 3.5-1.6 1.5v1.6l1.6 1.5-2 3.5-2-.6-1.4.8-.5 2H8l-.5-2-1.4-.8-2 .6-2-3.5 1.6-1.5V9.2L2.1 7.7l2-3.5 2 .6 1.4-.8Z M13 10a3 3 0 1 1-6 0 3 3 0 1 1 6 0Z',
  expand: 'M3 8V3h5m4 0h5v5m0 4v5h-5m-4 0H3v-5',
  solo: 'M4 8V4h4m4 12h4v-4M7 13l6-6m-4 0h4v4',
  pause: 'M7 4v12M13 4v12',
  play: 'M6 4l10 6-10 6Z',
  help: 'M17.5 10a7.5 7.5 0 1 1-15 0 7.5 7.5 0 1 1 15 0ZM7.6 7.5C8 5 12.5 5.3 12.5 8c0 1.8-2.5 1.7-2.5 3.4m0 2.4v.2',
  close: 'M5 5l10 10M5 15 15 5',
  down: 'M5.5 8l4.5 4.5L14.5 8',
  pin: 'M11 3l6 6-3 1-3 4-5-5 4-3 1-3ZM8.5 11.5 3 17',
  link: 'M8 6.5 10.5 4a3.9 3.9 0 0 1 5.5 5.5L13.5 12M7 13l6-6M12 13.5 9.5 16A3.9 3.9 0 0 1 4 10.5L6.5 8',
  group: 'M3 4h14v12H3z M9 4v12m0-6h8',
  move: 'M6 16V4L3 7m3-3 3 3m5-3v12l-3-3m3 3 3-3',
  devices: 'M3 5h10v10H3z M13 9l4-3v8l-4-3',
  network: 'M8 2h4v4H8z M3 14h4v4H3z M13 14h4v4h-4z M10 6v4M5 14v-4h10v4',
  files: 'M2.5 5a1 1 0 0 1 1-1H8l2 2h6.5a1 1 0 0 1 1 1v8a1 1 0 0 1-1 1h-13a1 1 0 0 1-1-1Z M3 8h14',
  test: 'M3 9v2M6.5 6v8M10 3v14m3.5-11v8M17 8v4',
};
export type IconName = keyof typeof paths;
export function symbolIcon(name: IconName) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('class', 'ui-icon');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('viewBox', '0 0 20 20');
  const path = document.createElementNS(ns, 'path');
  path.setAttribute('d', paths[name]);
  svg.append(path);
  return svg;
}
