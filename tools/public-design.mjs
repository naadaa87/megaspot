// Public layout only. Keep generated pages aligned with the manually maintained pages.
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';

const assets = new Map();
function tag(file) {
  if (!assets.has(file)) {
    const data = readFileSync(new URL('../assets/' + file, import.meta.url));
    const version = createHash('sha256').update(data).digest('hex').slice(0, 12);
    const url = '/assets/' + file + '?v=' + version;
    assets.set(file, file.endsWith('.css') ? '<link rel="stylesheet" href="' + url + '">' : '<script src="' + url + '" defer></script>');
  }
  return assets.get(file);
}

const venue = /^spaces\/megaspot-gundae(?:-2)?\/$/;
const rates = /^spaces\/megaspot-gundae(?:-2)?\/pricing\/$/;
const profiles = [
  [/^$/, 'home-design'], [venue,'venue-live'],
  [/^(inquiry|reservation-calendar)\/$/, 'reserve-live'], [rates,'reserve-live'],
  [/^(catering|reception|cocktail)\/$/, 'food-live']
];
const covers = [
  [/^guide\/$/, 'views/v06.jpg'], [/^cases\/$/, 'events/2026-12-18-air-yearend/photo-06.webp'],
  [/^(planning|mc|event-guide)\/$/, 'events/2026-12-24-hanatour-mingling-v2/photo-07.webp'],
  [/^(club|community|meetups)\/$/, 'events/2026-12-18-gsis-gala-v2/photo-06.webp'],
  [/^(about|help)\/$/, 'views/v08.jpg'], [/^(visit|privacy|terms)\/$/, 'views/v09.jpg'],
  [/^family\/$/, 'views/v10.jpg'], [/^advertise\/$/, 'events/20261127-table-lighting/photo-08-retouched.webp'],
  [/^(purpose|venues|contents|host|products)\/$/, 'views/v01.jpg'],
  [/^(venues|purpose)\/[^/]+\/$/, 'views/v10.jpg']
];
export function publicDesign(file, html) {
  if (html.includes('/assets/css/public-design.css?') || !html.includes('/assets/css/site.css?') ||
      !/^(?:index|404|.+\/index)\.html$/.test(file) || /^(admin|arrival|tools|functions)\//.test(file) || /\/3d\//.test(file)) return html;
  const path = file.replace(/index\.html$/, '');
  // Authentication, private workspaces and transaction screens keep their existing layout.
  if (/^(?:host\/(?:center|login|register)|invite\/manage|login|signup|mypage|community\/my|meetups\/manage|planning\/status|contract|confirm|docs|order|unsubscribe|parking\/purchase|my-booking|spaces\/(?:booking|listing))\//.test(path)) return html;
  const profile = profiles.find(([pattern]) => pattern.test(path))?.[1];
  const editorial = !profile && !/^(?:booking|payment|contract|order|confirm|deposit|docs|invite|feedback|parking\/purchase|unsubscribe|my-booking|login|signup|mypage|spaces\/booking)(?:\/|$)/.test(path);
  const names = ['css/public-design.css'];
  if (editorial) names.push('css/public-pages.css');
  if (profile) names.push('css/' + profile + '.css', 'js/pages/' + profile + '.js');
  if (['','univ/','inquiry/'].includes(path) || venue.test(path) || rates.test(path)) names.push('js/pages/university-benefit.js');
  const classes = editorial ? 'ms-live ms-native' : 'ms-live';
  html = html.replace(/<body\b[^>]*>/, body => body.includes('class="') ?
    body.replace(/class="([^"]*)"/, 'class="$1 ' + classes + '"') : body.replace('<body','<body class="' + classes + '"'));
  const cover = covers.find(([pattern]) => pattern.test(path))?.[1];
  if (cover) html = html.replace(/(<section class="(?:page-hero|hl-hero|cm-hero)[^"]*)"(?![^>]*style=)/, '$1 n-cover" style="--n-img:url(/assets/img/' + cover + ')"');
  return html.replace('</head>', names.map(tag).join('\n') + '\n</head>');
}
