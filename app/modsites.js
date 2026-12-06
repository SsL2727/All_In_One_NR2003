'use strict';
// Mod download sites page (modsites.html). The list lives here, in the main process, and the page opens a site by its id only:
// nothing the page sends can make AIO open an address that is not on this list.

const CATEGORIES = [
  ['hubs', 'Mod hubs & archives', 'Big download sites with cars, tracks, tools and more in one place.'],
  ['cars', 'Car mods & carsets', 'Car mods, carsets, trucks and number packs.'],
  ['paint', 'Paint schemes, templates & effects', 'Paint schemes, paint templates and visual effects.'],
  ['tracks', 'Tracks', 'Track downloads and track lists.'],
  ['tools', 'Tools & utilities', 'Programs that work alongside NR2003.'],
  ['guides', 'Guides', 'How-to guides for installing mods.'],
  ['community', 'Forums, leagues & social', 'Forums, online leagues and social pages with mod links.'],
  ['dash', 'Dashboards', 'The original pages for the dashboards built into All In One NR2003.'],
];

// [id, category, name, url, description]
const SITES = [
  ['nr2k3', 'hubs', 'NR2003 (nr2k3.weebly.com)', 'https://nr2k3.weebly.com', 'Tutorials, track and mod lists, paint schemes, scoring, ratings and links.'],
  ['stuno', 'hubs', 'Stunod Racing resources', 'https://stunodracing.net/index.php?resources/', ''],
  ['adrd', 'hubs', 'Armory Digital Racing Designs (ADRD)', 'https://www.adrd-forums.net/index/resources/', 'Car files, carsets, tracks, templates, bases, UI, audio and render scenes.'],
  ['allnr2003', 'hubs', 'AllNR2003', 'https://allnr2003.godaddysites.com', 'Archive of mods, carsets, tracks, utilities and guides.'],
  ['bigevil', 'hubs', 'BIG EVIL Racing', 'https://bigevilracing.com/index.php/downloads/viewcategory/1-nr2003', 'Cars, templates, mods, tracks and texture packs: Cup, O\'Reilly, Trucks, ARCA and historical.'],
  ['drnoise', 'hubs', 'Dr. Noise Paints', 'https://drnoisepaints.com/index.php/car-mods/', 'Car mods, carsets, templates, scenes, tracks, setups, sounds and utilities.'],
  ['uspits', 'hubs', 'The Pits (theuspits.com)', 'http://www.theuspits.com/files.html', 'Mods, tools and tracks, including 1967, 1970, 1988 and road racing mods.'],
  ['fsb', 'hubs', 'FSB Racing downloads', 'http://fsb.homestead.com/Downloads.html', 'Tracks, mods, utilities, patches and game files for many eras.'],

  ['dmr', 'cars', 'DMR Mods (Design Mods Racing)', 'https://www.desmodsracing.com/dmrmods.html', 'Car mods: Cup 2010-2012, Nationwide, Xfinity 2016, 1969-70 Grand National, IROC, ASA, Modifieds.'],
  ['nr2k3cars', 'cars', 'NR2k3 car and mod list', 'https://www.nr2k3tracks.com/cars.html', 'A large list of carset and mod links (the site warns that many links are dead).'],
  ['davidlivez', 'cars', 'DavidLivez\'s NR2003 site', 'https://sites.google.com/view/davidlivez-nr2003-site/home-page', 'Carsets, trucks and number packs: Cup, O\'Reilly and Trucks.'],
  ['ncrd', 'cars', 'NCRD Paintshop', 'https://ncrdpaintshop.weebly.com/', 'Carsets, Dolphin mods and a 75th anniversary legends pack.'],
  ['rxb', 'cars', 'EPD / RXB cars and trucks 2009-2013 (Facebook)', 'https://www.facebook.com/notes/rogerxblog/epd-rxb-cars-and-trucks-2009-2013/546564608718613', ''],
  ['smiffsden', 'cars', 'Smiff\'s Den', 'http://www.smiffsden.com/', ''],
  ['thunder98', 'cars', 'thunder98 files (MediaFire)', 'https://www.mediafire.com/thunder98files#9lz1bmy3m27sy', 'A MediaFire folder of files.'],

  ['snowman', 'paint', 'Snowman Schemes', 'https://sites.google.com/view/snowman-schemes/home?authuser=0&pli=1', 'Paint schemes (2025 and 2026 pages) and custom diecasts.'],
  ['jhodge', 'paint', 'James Hodge NR2003 Design', 'https://nr2003.jhodgedesign.com', 'Effects, texture updates, paint templates, Blender scenes and car viewer files.'],

  ['trackindex', 'tracks', 'NR2003 Track Index (Google Sheets)', 'https://docs.google.com/spreadsheets/u/0/d/1RBBIzRon8LnMU4BKSaKx7CGbDl_W-r1YkYep9l5kDok/htmlview?pli=1#', 'A spreadsheet index of NR2003 tracks.'],
  ['area23', 'tracks', 'Area 23', 'https://area-23.com', 'Track designs with a downloads page.'],
  ['delta', 'tracks', 'Delta Sim Racing: GN63 tracks', 'http://www.deltasimracing.com/NR2003/NR2003_GN63/GN63_Tracks.htm', 'Tracks for the GN63 mod, including 1960s-era edits.'],
  ['sbp', 'tracks', 'SAFER Barrier Project tracks', 'https://splinedesignstudios.com/SDS_main/SDS_main/SBP/NR2003_Files/Tracks/', 'SBP track installers.'],
  ['apt', 'tracks', 'APT: Action Packed Tracks', 'http://apt2k3.weebly.com/', 'Real and fictional tracks: dirt, short tracks, speedways, superspeedways and road courses.'],
  ['nrtd', 'tracks', 'NR Track Designs (Facebook)', 'https://www.facebook.com/NRTrackDesigns', ''],
  ['fse', 'tracks', 'FSE (marleyman.co.uk)', 'http://www.fse.marleyman.co.uk/', ''],

  ['nratings', 'tools', 'NRatings (64Soft, GitHub)', 'https://github.com/64Soft/NRatings.Client', 'Sets AI ratings in carsets from real race results.'],
  ['winmip', 'tools', 'WinMip 2 (MediaFire)', 'https://www.mediafire.com/?pd7anrgquidiwi6', 'A direct download of WinMip2v16.zip.'],
  ['nrassistant', 'tools', 'NRAssistant 0.9.3 (MediaFire)', 'https://www.mediafire.com/file/ydee731h2318z0z/NRAssistant_0.9.3.zip/file', 'Samuli Takala\'s helper. Its features are built into All In One NR2003 (Pit & Keys page), so you do not need it.'],

  ['bencrazy', 'guides', 'TheBenCrazy: NR2003 mod install guide', 'https://www.bencrazy.com/guides/nascar-racing-2003/nascar-racing-2003-mod-install-guide', 'Step-by-step install of car, track, spotter and sound mods.'],

  ['simracin40', 'community', 'Historical Stock Car Racing Forum', 'https://simracin40.proboards.com/', 'A forum for historical stock car photos and information.'],
  ['efr', 'community', 'Ernhrtfan Racing (EFR) forum', 'https://efr1.forumotion.com/', 'Paint shop requests, a track downloads board and leagues.'],
  ['rtg', 'community', 'Rolling Thunder Gaming (RTG)', 'https://www.rollingthundergaming.com/', 'An online racing league with links to the mods it uses.'],
  ['sellers', 'community', 'Sellers Gaming (X)', 'https://x.com/sellers_gaming', ''],

  ['beto225', 'dash', 'beto_225 on OverTake (gauge dashboard author)', 'https://www.overtake.gg/members/beto_225.2350503/', 'The author of the NR2003 gauge dashboard built into All In One NR2003 as the Gauge Dashboard overlay.'],
  ['simhublb', 'dash', 'SimHub NASCAR Racing 2003 leaderboard (OverTake)', 'https://www.overtake.gg/downloads/simhubs-nascar-racing-2003-leaderboard.68157/', 'The original Leader Board dashboard by Carlos Martínez. Built into All In One NR2003 as an overlay.'],
];

function list() {
  return {
    categories: CATEGORIES.map(([id, title, desc]) => ({ id, title, desc })),
    sites: SITES.map(([id, cat, name, url, desc]) => ({ id, cat, name, host: hostOf(url), desc: desc || '' })),
  };
}

function hostOf(url) { try { return new URL(url).host.replace(/^www\./, ''); } catch (e) { return ''; } }

function urlFor(id) {
  const s = SITES.find((x) => x[0] === id);
  if (!s) return null;
  const u = s[3];
  return /^https?:\/\//i.test(u) ? u : null;
}

function registerIpc({ ipcMain, shell }) {
  ipcMain.handle('mod-sites:list', () => list());
  ipcMain.handle('mod-sites:open', async (e, id) => {
    const url = urlFor(String(id || ''));
    if (!url) return { ok: false, message: 'Unknown site.' };
    try { await shell.openExternal(url); return { ok: true }; } catch (err) { return { ok: false, message: err.message }; }
  });
}

module.exports = { CATEGORIES, SITES, list, urlFor, registerIpc };
