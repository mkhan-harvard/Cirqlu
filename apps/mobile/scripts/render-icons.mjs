// Renders Cirqlu's app icons, splash image and store graphics from one definition of the
// mark: a white ring (the circle of verified classmates) with a coral dot on its lower right,
// set into a notch in the ring. Run from apps/mobile after changing the mark or colors:
//
//   pnpm icons
//
// It uses the Chromium that Playwright drives for the e2e tests.
import { mkdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { chromium } from '@playwright/test';

const APP = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const IMAGES = path.join(APP, 'assets/images');
const ICON_BUNDLE = path.join(APP, 'assets/cirqlu.icon');
const STORE = path.resolve(APP, '../../docs/launch/store');

// From src/theme/tokens.ts.
const VIOLET = '#5B32F0';
const VIOLET_100 = '#E6E0FF';
const CORAL = '#FF6B4A';
const WHITE = '#FFFFFF';

/**
 * The mark, drawn on a 64-unit grid scaled by `s` pixels per unit, with the ring centered at
 * (cx, cy). The dot sits 11 units right and down; the notch around it is cut out of the ring,
 * so whatever is behind shows through.
 */
function mark({ cx, cy, s, ring = WHITE, dot = CORAL, parts = ['ring', 'dot'], id = 'notch' }) {
  const dx = cx + 11 * s;
  const dy = cy + 11 * s;
  const notch =
    `<mask id="${id}" maskUnits="userSpaceOnUse" x="-4096" y="-4096" width="8192" height="8192">` +
    `<rect x="-4096" y="-4096" width="8192" height="8192" fill="white"/>` +
    `<circle cx="${dx}" cy="${dy}" r="${7.5 * s}" fill="black"/></mask>`;
  return (
    `<defs>${notch}</defs>` +
    (parts.includes('ring')
      ? `<circle cx="${cx}" cy="${cy}" r="${15 * s}" fill="none" stroke="${ring}" ` +
        `stroke-width="${7 * s}" mask="url(#${id})"/>`
      : '') +
    (parts.includes('dot') ? `<circle cx="${dx}" cy="${dy}" r="${5.5 * s}" fill="${dot}"/>` : '')
  );
}

function svg(width, height, body, { background, radius = 0 } = {}) {
  const fill = background
    ? `<rect width="${width}" height="${height}" rx="${radius}" fill="${background}"/>`
    : '';
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" ` +
    `viewBox="0 0 ${width} ${height}">${fill}${body}</svg>`
  );
}

/** The square app icon: the mark sits slightly up and left, which reads as centered. */
function appIcon(size, options = {}) {
  const s = size / 64;
  return svg(size, size, mark({ cx: 30 * s, cy: 30 * s, s }), {
    background: VIOLET,
    ...options,
  });
}

// Android adaptive icons are cropped to a circle or squircle 72 of their 108 units wide, and
// only the middle 66 are always visible. At s = 11.5 the mark spans about 60% of what shows.
const ADAPTIVE_S = 11.5;
const ADAPTIVE_CENTER = 512 - 2 * ADAPTIVE_S;

const featureGraphic = `
  <div style="width:1024px;height:500px;background:${VIOLET};display:flex;align-items:center;
              gap:56px;padding:0 96px;box-sizing:border-box;font-family:Inter,sans-serif">
    ${svg(259, 259, mark({ cx: 129.5, cy: 129.5, s: 7 }))}
    <div style="display:flex;flex-direction:column;gap:18px">
      <div style="color:${WHITE};font-size:128px;line-height:1;font-weight:800;
                  letter-spacing:-4px">cirqlu</div>
      <div style="color:${VIOLET_100};font-size:36px;line-height:1.25;font-weight:500">
        Buy and sell with<br/>verified classmates
      </div>
    </div>
  </div>`;

const outputs = [
  // Android's legacy icon and Expo's fallback. iOS uses the Icon Composer bundle below.
  { file: path.join(IMAGES, 'icon.png'), size: [1024, 1024], html: appIcon(1024) },
  {
    file: path.join(IMAGES, 'android-icon-foreground.png'),
    size: [1024, 1024],
    transparent: true,
    html: svg(1024, 1024, mark({ cx: ADAPTIVE_CENTER, cy: ADAPTIVE_CENTER, s: ADAPTIVE_S })),
  },
  {
    // Android 13+ tints this one-color version to match the home screen's theme.
    file: path.join(IMAGES, 'android-icon-monochrome.png'),
    size: [1024, 1024],
    transparent: true,
    html: svg(
      1024,
      1024,
      mark({ cx: ADAPTIVE_CENTER, cy: ADAPTIVE_CENTER, s: ADAPTIVE_S, dot: WHITE }),
    ),
  },
  {
    // Shown on the violet splash screen, at the width set in app.config.ts.
    file: path.join(IMAGES, 'splash-icon.png'),
    size: [1024, 1024],
    transparent: true,
    html: svg(1024, 1024, mark({ cx: 512, cy: 512, s: 26 })),
  },
  {
    // Android draws notification icons as a one-color silhouette.
    file: path.join(IMAGES, 'notification-icon.png'),
    size: [96, 96],
    transparent: true,
    html: svg(96, 96, mark({ cx: 48, cy: 48, s: 2.3, dot: WHITE })),
  },
  {
    file: path.join(IMAGES, 'favicon.png'),
    size: [48, 48],
    transparent: true,
    html: appIcon(48, { radius: 10.5 }),
  },
  // Icon Composer layers (iOS 26 and later draw them as Liquid Glass; Xcode flattens them
  // for earlier versions). The violet comes from the bundle's fill.
  {
    file: path.join(ICON_BUNDLE, 'Assets/ring.png'),
    size: [1024, 1024],
    transparent: true,
    html: svg(1024, 1024, mark({ cx: 480, cy: 480, s: 16, parts: ['ring'] })),
  },
  {
    file: path.join(ICON_BUNDLE, 'Assets/dot.png'),
    size: [1024, 1024],
    transparent: true,
    html: svg(1024, 1024, mark({ cx: 480, cy: 480, s: 16, parts: ['dot'] })),
  },
  // Store listing graphics (uploaded by hand, not part of the app).
  { file: path.join(STORE, 'play-icon.png'), size: [512, 512], html: appIcon(512) },
  {
    // Play wants a JPEG or a PNG without transparency.
    file: path.join(STORE, 'feature-graphic.jpg'),
    size: [1024, 500],
    type: 'jpeg',
    html: featureGraphic,
  },
];

const iconJson = {
  fill: { 'automatic-gradient': 'extended-srgb:0.35686,0.19608,0.94118,1.00000' },
  groups: [
    {
      layers: [
        { 'image-name': 'dot.png', name: 'dot' },
        { 'image-name': 'ring.png', name: 'ring' },
      ],
      shadow: { kind: 'neutral', opacity: 0.5 },
      translucency: { enabled: true, value: 0.3 },
    },
  ],
  'supported-platforms': { circles: ['watchOS'], squares: 'shared' },
};

const browser = await chromium.launch();
try {
  const page = await browser.newPage({ deviceScaleFactor: 1 });
  await rm(ICON_BUNDLE, { recursive: true, force: true });
  for (const output of outputs) {
    const [width, height] = output.size;
    await mkdir(path.dirname(output.file), { recursive: true });
    await page.setViewportSize({ width, height });
    await page.setContent(
      `<!doctype html><html><head><style>html,body{margin:0;background:transparent}` +
        `svg{display:block}</style></head><body>${output.html}</body></html>`,
    );
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({
      path: output.file,
      clip: { x: 0, y: 0, width, height },
      omitBackground: Boolean(output.transparent),
      ...(output.type === 'jpeg' ? { type: 'jpeg', quality: 92 } : {}),
    });
    console.log(path.relative(process.cwd(), output.file));
  }
  await writeFile(path.join(ICON_BUNDLE, 'icon.json'), `${JSON.stringify(iconJson, null, 2)}\n`);
  console.log(path.relative(process.cwd(), path.join(ICON_BUNDLE, 'icon.json')));
} finally {
  await browser.close();
}
