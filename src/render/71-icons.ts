// 71 圖示：SF Symbols 風格線條 SVG（24×24 viewBox、stroke-width 2、圓頭圓角）
export type IconName =
  | 'pause'
  | 'play'
  | 'speed'
  | 'soundOn'
  | 'soundOff'
  | 'fit'
  | 'drop'
  | 'coin'
  | 'orange'
  | 'crown'
  | 'lock'
  | 'gear'
  | 'flag'
  | 'book'
  | 'tower'
  | 'map'
  | 'leaf'
  | 'chevL'
  | 'chevR'
  | 'chat';

const SVG_BASE = 'viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"';

const PATHS: Record<IconName, string> = {
  pause: '<line x1="8" y1="5" x2="8" y2="19"/><line x1="16" y1="5" x2="16" y2="19"/>',
  play: '<polygon points="6,4 20,12 6,20" fill="currentColor" stroke="none"/>',
  speed: '<polygon points="4,6 12,12 4,18"/><polygon points="12,6 20,12 12,18"/>',
  soundOn: '<polygon points="11,5 6,9 2,9 2,15 6,15 11,19"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/><path d="M18.5 5.5a9 9 0 0 1 0 13"/>',
  soundOff: '<polygon points="11,5 6,9 2,9 2,15 6,15 11,19"/><line x1="22" y1="9" x2="16" y2="15"/><line x1="16" y1="9" x2="22" y2="15"/>',
  fit: '<polyline points="15,3 21,3 21,9"/><polyline points="9,21 3,21 3,15"/><line x1="21" y1="3" x2="14" y2="10"/><line x1="3" y1="21" x2="10" y2="14"/>',
  coin: '<circle cx="12" cy="12" r="9" fill="#ffd60a" stroke="#c98a12"/><circle cx="12" cy="12" r="5.5" fill="none" stroke="#c98a12" stroke-width="1.6"/><path d="M12 9v6" stroke="#c98a12" stroke-width="1.8"/>',
  drop: '<path d="M12 2.5C12 2.5 5.5 10 5.5 14.5a6.5 6.5 0 0 0 13 0C18.5 10 12 2.5 12 2.5z" fill="#64d2ff" stroke="#64d2ff"/>',
  orange: '<circle cx="12" cy="13.5" r="7.5" fill="#ff9f0a" stroke="#ff9f0a"/><path d="M12 6c0-2 1.5-3.5 4-3.5-0.5 2-2 3.5-4 3.5z" fill="#30d158" stroke="#30d158"/>',
  crown: '<path d="M3 18h18l-1.5-10-4.5 4-3-6-3 6-4.5-4L3 18z"/><line x1="4" y1="21" x2="20" y2="21"/>',
  lock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/>',
  flag: '<path d="M4 21V4"/><path d="M4 4h12l-2 4 2 4H4"/>',
  book: '<path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/>',
  tower: '<path d="M12 2L9 7h6l-3-5z"/><path d="M9 7l-1.5 13h9L15 7"/><line x1="6" y1="20" x2="18" y2="20"/>',
  map: '<polygon points="3,6 9,3 15,6 21,3 21,18 15,21 9,18 3,21"/><line x1="9" y1="3" x2="9" y2="18"/><line x1="15" y1="6" x2="15" y2="21"/>',
  leaf: '<path d="M11 20A7 7 0 0 1 9.8 6.1C15.5 5 17 4.48 19 2c1 2 2 4.18 2 8 0 5.5-4.78 10-10 10Z"/><path d="M2 21c0-3 1.85-5.36 5.08-6C9.5 14.52 12 13 13 12"/>',
  chevL: '<polyline points="15,6 9,12 15,18"/>',
  chevR: '<polyline points="9,6 15,12 9,18"/>',
  chat: '<path d="M21 12a8 8 0 0 1-11.6 7.1L4 20.5l1.4-4.9A8 8 0 1 1 21 12z"/><line x1="8.5" y1="10.5" x2="15.5" y2="10.5"/><line x1="8.5" y1="14" x2="13" y2="14"/>',
};

export function icon(name: IconName, px = 18): string {
  return `<svg class="svg-ico" ${SVG_BASE} width="${px}" height="${px}">${PATHS[name]}</svg>`;
}
