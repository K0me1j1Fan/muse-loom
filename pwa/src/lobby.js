/**
 * Illustrated cutaway house for the lobby. Pure inline SVG, no external assets.
 * Two floors stacked vertically; each room is a clickable ARIA button.
 */

const PALETTES = {
  euro: {
    wall: '#eadfce', wall2: '#ddcdb4', floor: '#b98a5a', floor2: '#a9794a',
    wood: '#6b4a2f', dark: '#4b3423', accent: '#b4791f', red: '#8f3b2e',
    light: '#fff8ea', glass: '#cfe3e6', stone: '#b9ad9a', shadow: 'rgba(0,0,0,0.10)',
  },
  chinese: {
    wall: '#efe3cc', wall2: '#e2d2b6', floor: '#9c6b45', floor2: '#8a5c3a',
    wood: '#5a3a28', dark: '#3f2a1e', accent: '#a63c2e', red: '#a63c2e',
    light: '#fff8ea', glass: '#d9e6df', stone: '#b9a98e', shadow: 'rgba(0,0,0,0.10)',
  },
};

const FLOORS = {
  1: [
    { route: 'codex', name: '设定档案馆', obj: 'shelf', x: 24, w: 156 },
    { route: 'rel', name: '关系会客厅', obj: 'sofa', x: 180, w: 160 },
    { route: 'write', name: '中央书厅', obj: 'desk', x: 340, w: 220, center: true },
    { route: 'timeline', name: '编年长廊', obj: 'clock', x: 560, w: 160 },
    { route: 'stairs', name: '楼梯间', obj: 'stairs', x: 720, w: 156 },
  ],
  2: [
    { route: 'codex', loose: true, name: '星尘阁', obj: 'telescope', x: 24, w: 170 },
    { route: 'trash', name: '储藏室', obj: 'chest', x: 194, w: 150 },
    { route: 'stairs', name: '楼梯厅', obj: 'stairs', x: 344, w: 180 },
    { route: 'settings', name: '控制室', obj: 'gear', x: 524, w: 160 },
    { route: 'write', name: '阁楼书房', obj: 'lamp', x: 684, w: 192 },
  ],
};

function windowArt(style, x, y, p) {
  if (style === 'chinese') {
    return `<g>
      <rect x="${x}" y="${y}" width="52" height="62" rx="3" fill="${p.light}" stroke="${p.red}" stroke-width="3"/>
      <path d="M${x + 8} ${y + 4}v54M${x + 20} ${y + 4}v54M${x + 32} ${y + 4}v54M${x + 44} ${y + 4}v54M${x + 4} ${y + 18}h44M${x + 4} ${y + 32}h44M${x + 4} ${y + 46}h44" stroke="${p.wood}" stroke-width="1.5" opacity="0.8"/>
    </g>`;
  }
  return `<g>
    <path d="M${x} ${y + 62}V${y + 20}a26 20 0 0 1 52 0v42z" fill="${p.glass}" stroke="${p.wood}" stroke-width="3"/>
    <path d="M${x + 26} ${y + 2}v60M${x + 2} ${y + 34}h48" stroke="${p.wood}" stroke-width="2" opacity="0.7"/>
  </g>`;
}

function lantern(style, x, y, p) {
  if (style === 'chinese') {
    return `<g><path d="M${x} ${y}h20" stroke="${p.dark}" stroke-width="2"/><rect x="${x + 2}" y="${y + 2}" width="16" height="20" rx="6" fill="${p.red}"/><path d="M${x + 10} ${y + 22}v8" stroke="${p.accent}" stroke-width="2"/></g>`;
  }
  return `<g><path d="M${x + 10} ${y}h2v10h-2z" fill="${p.dark}"/><path d="M${x + 2} ${y + 10}h20l-4 8h-12z" fill="${p.accent}"/><circle cx="${x + 6}" cy="${y + 8}" r="2.4" fill="${p.light}"/><circle cx="${x + 14}" cy="${y + 8}" r="2.4" fill="${p.light}"/></g>`;
}

function deskArt(style, cx, p) {
  const baseY = 236;
  return `<g>
    <ellipse cx="${cx}" cy="298" rx="96" ry="8" fill="${p.shadow}"/>
    <rect x="${cx - 74}" y="${baseY}" width="148" height="12" rx="3" fill="${p.wood}"/>
    <rect x="${cx - 66}" y="${baseY + 12}" width="8" height="44" fill="${p.dark}"/>
    <rect x="${cx + 58}" y="${baseY + 12}" width="8" height="44" fill="${p.dark}"/>
    <path d="M${cx - 48} ${baseY + 8}L${cx - 4} ${baseY - 12}L${cx - 4} ${baseY + 4}L${cx - 48} ${baseY + 22}Z" fill="${p.light}" stroke="${p.dark}" stroke-width="1.2"/>
    <path d="M${cx + 48} ${baseY + 8}L${cx + 4} ${baseY - 12}L${cx + 4} ${baseY + 4}L${cx + 48} ${baseY + 22}Z" fill="${p.light}" stroke="${p.dark}" stroke-width="1.2"/>
    <path d="M${cx} ${baseY - 12}v16" stroke="${p.dark}" stroke-width="1.2"/>
    <path d="M${cx - 34} ${baseY + 6}h22M${cx + 12} ${baseY + 6}h22" stroke="${p.stone}" stroke-width="1" opacity="0.7"/>
    <path d="M${cx - 34} ${baseY - 4}h64" stroke="${p.accent}" stroke-width="2"/>
    <rect x="${cx + 34}" y="${baseY - 22}" width="24" height="14" rx="5" fill="${style === 'chinese' ? p.red : p.accent}"/>
    <path d="M${cx + 46} ${baseY - 8}v8" stroke="${p.dark}" stroke-width="2"/>
    <rect x="${cx - 92}" y="${baseY + 4}" width="18" height="34" rx="4" fill="${p.wood}"/>
    <path d="M${cx - 96} ${baseY + 4}q10 -14 26 0" fill="none" stroke="${p.wood}" stroke-width="4"/>
  </g>`;
}

function shelfArt(style, cx, p) {
  return `<g>
    <rect x="${cx - 46}" y="150" width="92" height="96" rx="3" fill="${p.wood}"/>
    <rect x="${cx - 40}" y="156" width="80" height="22" fill="${p.dark}" opacity="0.35"/>
    <rect x="${cx - 40}" y="184" width="80" height="22" fill="${p.dark}" opacity="0.25"/>
    <rect x="${cx - 40}" y="212" width="80" height="22" fill="${p.dark}" opacity="0.3"/>
    <g fill="${p.accent}"><rect x="${cx - 36}" y="160" width="7" height="16"/><rect x="${cx - 26}" y="162" width="6" height="14" fill="${p.red}"/><rect x="${cx - 17}" y="159" width="8" height="17" fill="${p.light}"/><rect x="${cx - 6}" y="163" width="5" height="13"/><rect x="${cx + 3}" y="160" width="7" height="16" fill="${p.red}"/></g>
    <g fill="${p.light}"><rect x="${cx - 36}" y="190" width="6" height="14"/><rect x="${cx - 27}" y="188" width="8" height="16" fill="${p.accent}"/><rect x="${cx - 16}" y="191" width="6" height="13"/></g>
    <g fill="${p.accent}"><rect x="${cx - 36}" y="218" width="8" height="15" fill="${p.red}"/><rect x="${cx - 25}" y="220" width="6" height="13"/><rect x="${cx - 16}" y="217" width="7" height="16" fill="${p.light}"/></g>
  </g>`;
}

function sofaArt(style, cx, p) {
  return `<g>
    <ellipse cx="${cx}" cy="298" rx="66" ry="7" fill="${p.shadow}"/>
    <rect x="${cx - 58}" y="236" width="116" height="46" rx="10" fill="${style === 'chinese' ? p.red : p.accent}" opacity="0.85"/>
    <rect x="${cx - 64}" y="228" width="24" height="54" rx="8" fill="${p.wood}"/>
    <rect x="${cx + 40}" y="228" width="24" height="54" rx="8" fill="${p.wood}"/>
    <rect x="${cx - 30}" y="252" width="24" height="18" rx="5" fill="${p.light}" opacity="0.8"/>
    <rect x="${cx + 6}" y="252" width="24" height="18" rx="5" fill="${p.light}" opacity="0.8"/>
    <circle cx="${cx + 54}" cy="246" r="10" fill="${p.light}" stroke="${p.dark}" stroke-width="1.3"/>
    <path d="M${cx + 54} 236v10l7 4" stroke="${p.dark}" stroke-width="1.3"/>
  </g>`;
}

function clockArt(style, cx, p) {
  return `<g>
    <circle cx="${cx}" cy="188" r="38" fill="${p.light}" stroke="${p.wood}" stroke-width="5"/>
    <circle cx="${cx}" cy="188" r="30" fill="none" stroke="${p.stone}" stroke-width="1.2"/>
    <path d="M${cx} 188V168M${cx} 188l14 9" stroke="${p.dark}" stroke-width="2.4" stroke-linecap="round"/>
    <circle cx="${cx}" cy="188" r="3" fill="${p.accent}"/>
    <path d="M${cx} 226v34" stroke="${p.dark}" stroke-width="2"/>
    <circle cx="${cx}" cy="266" r="9" fill="${p.accent}"/>
  </g>`;
}

function telescopeArt(style, cx, p) {
  return `<g>
    <path d="M${cx - 30} 284l20 -88M${cx + 30} 284l-20 -88M${cx} 284v-86" stroke="${p.dark}" stroke-width="4"/>
    <path d="M${cx - 40} 178l80 -26 8 20-80 26z" fill="${p.wood}" stroke="${p.dark}" stroke-width="2"/>
    <rect x="${cx + 30}" y="158" width="18" height="14" fill="${p.accent}" transform="rotate(-18 ${cx + 30} 158)"/>
    <circle cx="${cx - 44}" cy="196" r="3" fill="${p.light}"/>
  </g>`;
}

function chestArt(style, cx, p) {
  return `<g>
    <ellipse cx="${cx}" cy="298" rx="52" ry="6" fill="${p.shadow}"/>
    <rect x="${cx - 46}" y="226" width="92" height="64" rx="4" fill="${p.wood}"/>
    <path d="M${cx - 46} 226q46 -26 92 0" fill="${p.dark}"/>
    <rect x="${cx - 8}" y="238" width="16" height="20" rx="3" fill="${p.accent}"/>
    <path d="M${cx - 46} 254h92" stroke="${p.dark}" stroke-width="3" opacity="0.5"/>
  </g>`;
}

function gearArt(style, cx, p) {
  return `<g>
    <circle cx="${cx - 26}" cy="216" r="26" fill="none" stroke="${p.wood}" stroke-width="8"/>
    <circle cx="${cx - 26}" cy="216" r="7" fill="${p.accent}"/>
    <circle cx="${cx + 24}" cy="244" r="18" fill="none" stroke="${p.wood}" stroke-width="6"/>
    <circle cx="${cx + 24}" cy="244" r="5" fill="${p.red}"/>
    <path d="M${cx - 26} 190v-14M${cx - 26} 242v14M${cx - 52} 216h-14M${cx} 216h14" stroke="${p.dark}" stroke-width="4" stroke-linecap="round"/>
  </g>`;
}

function lampArt(style, cx, p) {
  return `<g>
    <rect x="${cx - 52}" y="240" width="104" height="10" rx="3" fill="${p.wood}"/>
    <rect x="${cx - 44}" y="250" width="8" height="40" fill="${p.dark}"/>
    <rect x="${cx + 36}" y="250" width="8" height="40" fill="${p.dark}"/>
    <path d="M${cx} 240v-34" stroke="${p.dark}" stroke-width="3"/>
    <path d="M${cx - 20} 206q20 -22 40 0z" fill="${style === 'chinese' ? p.red : p.accent}"/>
    <circle cx="${cx}" cy="216" r="5" fill="${p.light}"/>
  </g>`;
}

function stairsArt(style, cx, p) {
  let steps = '';
  for (let i = 0; i < 7; i += 1) {
    steps += `<rect x="${cx - 58 + i * 12}" y="${284 - i * 14}" width="74" height="14" fill="${i % 2 ? p.wood : p.floor2}"/><rect x="${cx - 58 + i * 12}" y="${284 - i * 14}" width="74" height="3" fill="${p.light}" opacity="0.25"/>`;
  }
  return `<g>${steps}<path d="M${cx - 66} 288h130" stroke="${p.dark}" stroke-width="3" opacity="0.4"/></g>`;
}

function objectArt(obj, style, cx, p) {
  if (obj === 'desk') return deskArt(style, cx, p);
  if (obj === 'shelf') return shelfArt(style, cx, p);
  if (obj === 'sofa') return sofaArt(style, cx, p);
  if (obj === 'clock') return clockArt(style, cx, p);
  if (obj === 'telescope') return telescopeArt(style, cx, p);
  if (obj === 'chest') return chestArt(style, cx, p);
  if (obj === 'gear') return gearArt(style, cx, p);
  if (obj === 'lamp') return lampArt(style, cx, p);
  if (obj === 'stairs') return stairsArt(style, cx, p);
  return '';
}

function floorSvg(floor, style, stats) {
  const p = PALETTES[style] || PALETTES.euro;
  const rooms = FLOORS[floor];
  const parts = [];
  parts.push(`<defs><pattern id="boards-${floor}" width="54" height="16" patternUnits="userSpaceOnUse"><rect width="54" height="16" fill="${p.floor}"/><rect y="7" width="54" height="1" fill="${p.floor2}" opacity="0.5"/><rect x="24" width="1" height="16" fill="${p.floor2}" opacity="0.25"/></pattern></defs>`);
  parts.push(`<rect x="14" y="46" width="872" height="266" rx="8" fill="${p.wall}"/>`);
  for (const room of rooms) {
    const cx = room.x + room.w / 2;
    const stat = room.route === 'codex' ? (room.loose ? stats.loose + ' 个' : stats.entities + ' 个')
      : room.route === 'rel' ? stats.relations + ' 条'
      : room.route === 'timeline' ? stats.events + ' 个'
      : room.route === 'write' ? (room.center ? stats.docs + ' 篇' : '续写')
      : room.route === 'trash' ? stats.trash + ' 件'
      : room.route === 'settings' ? '设置' : '上下楼';
    parts.push(`<g class="room-art" aria-hidden="true">
      <rect class="room-bg" x="${room.x}" y="46" width="${room.w}" height="266" fill="${p.wall2}" opacity="${room.center ? 0.7 : 0.35}"/>
      <rect x="${room.x}" y="288" width="${room.w}" height="24" fill="url(#boards-${floor})"/>
      <path d="M${room.x} 46v266" stroke="${p.dark}" stroke-width="3" opacity="0.35"/>
      ${windowArt(style, cx - 26, 92, p)}
      ${lantern(style, cx + 34, 64, p)}
      ${objectArt(room.obj, style, cx, p)}
      <path d="M${cx - 20} 312v-28q20 -18 40 0v28z" fill="${p.dark}" opacity="0.55"/>
      <rect x="${cx - Math.max(38, room.name.length * 7 + 14)}" y="70" width="${Math.max(76, room.name.length * 14 + 12)}" height="20" rx="10" fill="${p.light}" opacity="0.92" stroke="${p.wood}" stroke-width="1"/>
      <text x="${cx}" y="84" text-anchor="middle" font-size="11" font-weight="650" fill="${p.dark}">${room.name}</text>
      <text x="${cx}" y="104" text-anchor="middle" font-size="9" fill="${p.dark}" opacity="0.65">${stat}</text>
      <rect class="room-hit-area" x="${room.x}" y="46" width="${room.w}" height="266" fill="transparent"/>
    </g>`);
  }
  parts.push(`<rect x="14" y="312" width="872" height="20" rx="4" fill="${p.wood}"/>`);
  parts.push(`<text x="30" y="332" font-size="13" font-weight="700" fill="${p.light}">${floor}F</text>`);
  const overlay = rooms.map((room) => {
    const left = (room.x / 900) * 100;
    const top = (46 / 350) * 100;
    const width = (room.w / 900) * 100;
    const height = (266 / 350) * 100;
    return `<button class="room-hit" data-room="${room.route}"${room.loose ? ' data-loose="1"' : ''} aria-label="${room.name}" title="${room.name}" style="left:${left}%;top:${top}%;width:${width}%;height:${height}%"></button>`;
  }).join('');
  return `<div class="floor-wrap">
    <div class="floor-heading"><span class="floor-chip">${floor}F</span>${floor === 1 ? '创作层' : '阁楼层'}</div>
    <div class="floor-block">
      <svg class="floor-scene" viewBox="0 0 900 350" role="img" aria-label="${floor} 楼房间平面">${parts.join('')}</svg>
      <div class="room-overlay">${overlay}</div>
    </div>
  </div>`;
}

export function lobbyScene({ style = 'euro', stats = {} }) {
  const safe = {
    docs: stats.docs || 0, entities: stats.entities || 0, relations: stats.relations || 0,
    events: stats.events || 0, loose: stats.loose || 0, trash: stats.trash || 0,
  };
  return `<div class="house-scene" data-style="${style}">
    ${floorSvg(2, style, safe)}
    <div class="floor-connector"><span>楼梯相连 ↑↓</span></div>
    ${floorSvg(1, style, safe)}
  </div>`;
}
