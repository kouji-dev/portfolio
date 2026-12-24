// E2E — home (design/Main.dc.html): sections, the sky clock and its skins,
// activity sparkline from trajectory-data.js, injected sky painting and its 3D scene.
const path = require('path');
const { pathToFileURL } = require('url');
const { test, expect } = require('@playwright/test');

// the sky follows the visitor's local time: pin the zone, and the date where it matters
test.use({ timezoneId: 'Europe/Paris' });
const at = (page, iso) => page.clock.setFixedTime(new Date(iso));

test.describe('home', () => {
  // the 3D scene (software WebGL here) is tested on its own below; the SVG painting's tests run without it
  test.beforeEach(async ({ page }, info) => {
    if (!/3D/.test(info.title)) await page.addInitScript(() => sessionStorage.setItem('dn-svg-painting', '1'));
  });

  test('3D painting loads after the page behind the loading overlay, then replaces the SVG painting', async ({ page }) => {
    test.setTimeout(180000);
    await page.goto('/');
    const pt = page.locator('.sky .pt');
    const ov = page.locator('.sky .pt-load');
    await expect(ov).toBeVisible();
    await expect(ov.locator('.pl-title')).toHaveText('Painting Paris');
    // while it loads, only the overlay shows: the old SVG base layers stay hidden
    await expect(page.locator('.sky .pt-b').first()).toBeHidden();
    await expect(pt).not.toHaveAttribute('data-gl-warm', '', { timeout: 170000 });
    await expect(pt).toHaveAttribute('data-gl', '1');
    await expect(page.locator('.sky .pt3d')).toBeVisible();
    // lifted once the scene has drawn every painted layer, then removed
    await expect(pt).toHaveAttribute('data-loaded', '1', { timeout: 60000 });
    await expect(ov).toHaveCount(0);
    // the scene's scripts are requested only once the page has loaded
    const t = await page.evaluate(() => [performance.getEntriesByType('navigation')[0].loadEventStart, performance.getEntriesByType('resource').find((r) => /three\.module\.min\.js/.test(r.name)).startTime]);
    expect(t[1]).toBeGreaterThanOrEqual(t[0]);
    // the SVG painting's quality is measured once the scene is up; with the 3D (slow here, software GPU) it steps down to
    // "lite" at most: "static" would hide the weather (falling rain, snow) and the moments
    await expect(pt).toHaveAttribute('data-q', 'lite', { timeout: 20000 });
    await page.waitForTimeout(4000);
    await expect(pt).toHaveAttribute('data-q', 'lite');
  });

  test('3D moon follows the sky clock every frame during the theme fast-forward', async ({ page }) => {
    test.setTimeout(180000);
    // the scene in manual mode, its handle on window.__gl
    await page.addInitScript(() => { let real; Object.defineProperty(window, 'Paris3D', { configurable: true, get: () => real, set: (v) => {
      real = v; const m = v.mountAsync; if (!m || m.__w) return;
      v.mountAsync = async (c, o) => { const h = await m(c, Object.assign({}, o, { manual: true })); window.__gl = h; return h; }; v.mountAsync.__w = 1; } }); });
    await at(page, '2026-10-28T23:00:00+01:00');
    await page.goto('/');
    await page.waitForFunction(() => window.__gl, null, { timeout: 170000 });
    // the moon moved by the clock (home.js sets the variable on it) while the fast-forward runs: the next frame shows it there,
    // not only the next full pass (4 a second), which let the moon lag and stay up after it had set
    const x = await page.evaluate(() => {
      const h = window.__gl, v = h.ctx.vec, el = document.querySelector('.pt .cel-moon'), g = v.G[v.E.indexOf(el)], at = () => Math.round(g.matrixWorld.elements[12]);
      h.renderOnce(0.3); const before = at();
      document.documentElement.setAttribute('data-ff', ''); el.style.setProperty('--monx', '123px');
      h.renderOnce(0.001); const next = at();
      h.renderOnce(0.3); const full = at();
      document.documentElement.removeAttribute('data-ff');
      return { before, next, full };
    });
    expect(x.full).not.toBe(x.before);
    expect(x.next).toBe(x.full);
  });

  test('3D place button: switches to the Atlas painting and back, and the choice is remembered', async ({ page }) => {
    test.setTimeout(360000);
    await at(page, '2026-05-12T15:00:00+02:00');
    await page.goto('/');
    const root = page.locator('.root'), btn = page.locator('[data-place-toggle]'), pt = page.locator('.sky .pt');
    // hidden until the Paris scene runs, and atlas3d.js is not fetched before the first click
    await expect(btn).toBeHidden();
    await expect(pt).toHaveAttribute('data-loaded', '1', { timeout: 230000 });
    await expect(btn).toBeVisible();
    await expect(btn).toHaveAttribute('aria-label', 'Show the Atlas painting');
    expect(await page.evaluate(() => performance.getEntriesByType('resource').some((r) => /atlas3d\.js/.test(r.name)))).toBe(false);
    await btn.click();
    await expect(root).toHaveAttribute('data-place', 'atlas', { timeout: 100000 });
    await expect(btn).not.toHaveAttribute('data-busy', '1');
    await expect(btn).toHaveAttribute('aria-label', 'Show the Paris painting');
    await expect(page.locator('.sky .pt3d-atlas')).toBeVisible();
    await expect(page.locator('.sky .pt3d')).toBeHidden();
    await expect(page.locator('[data-sky-inner]')).toHaveAttribute('aria-label', /village in the Atlas by day/);
    // the Atlas has none of Paris' events or weather
    await expect(pt).toHaveAttribute('data-event', '');
    await expect(pt).toHaveAttribute('data-wx', '');
    expect(await page.evaluate(() => localStorage.getItem('dn-place'))).toBe('atlas');
    await btn.click();
    await expect(root).toHaveAttribute('data-place', 'paris');
    await expect(page.locator('.sky .pt3d')).toBeVisible();
    await expect(page.locator('.sky .pt3d-atlas')).toBeHidden();
    await expect(page.locator('[data-sky-inner]')).toHaveAttribute('aria-label', /Eiffel Tower/);
  });

  test('3D painting is skipped without WebGL 2: the SVG painting stays', async ({ page }) => {
    await page.addInitScript(() => { delete window.WebGL2RenderingContext; });
    await page.goto('/');
    const pt = page.locator('.sky .pt');
    // no 3D, no second painting: the place button stays hidden
    await expect(page.locator('[data-place-toggle]')).toBeHidden();
    await expect(pt).toHaveAttribute('data-q', /full|lite|static/);
    await expect(pt).not.toHaveAttribute('data-gl', '1');
    await expect(page.locator('.sky .pt-b').first()).toBeVisible();
    await expect(page.locator('.sky .pt-load')).toHaveCount(0);
    expect(await page.evaluate(() => !!window.THREE)).toBe(false);
  });

  test('renders the header and every section', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('h1.name')).toHaveText('@NAJIH Driss');
    expect(await page.locator('.socials a').evaluateAll((as) => as.map((a) => a.title))).toEqual(['GitHub', 'LinkedIn', 'X']);
    await expect(page.locator('.socials a[aria-label="Follow on X"]')).toHaveAttribute('href', 'https://x.com/NajihDriss1');
    await expect(page.locator('#contact a', { hasText: /GitHub|LinkedIn/ })).toHaveCount(0);
    for (const id of ['about', 'now', 'work', 'activity', 'projects', 'contact']) {
      await expect(page.locator('#' + id)).toBeVisible();
    }
    await expect(page.locator('#work .rows li')).toHaveCount(6);
    await expect(page.locator('#projects .rows li')).toHaveCount(4);
    await expect(page.locator('#contact a[download][href*="cv-fr-short"]')).toBeVisible();
  });

  test('header kouji skills chip links to the marketplace; work rows read company | what · role | years', async ({ page }) => {
    await page.goto('/');
    const kj = page.locator('.head-id a.kj-skills');
    await expect(kj).toHaveAttribute('href', 'https://github.com/kouji-dev/kouji-ai-marketplace');
    await expect(kj).toHaveAttribute('target', '_blank');
    await expect(page.locator('#kj-tip')).toHaveCSS('opacity', '0');
    await kj.hover();
    await expect(page.locator('#kj-tip')).toHaveCSS('opacity', '1');
    const row = page.locator('.rows-work li').first();
    await expect(row.locator('> span')).toHaveText(['TotalEnergies', 'senior full-stack AI dev', '2026 — now']);
    await expect(row).toHaveCSS('display', 'grid');
    await expect(page.locator('.rows-work li').last().locator('> span').nth(1)).toHaveText('insurance · developer → team lead');
    const parts = page.locator('.feat[data-p="orrery"] a.part');
    await expect(parts).toHaveCount(2);
    await expect(parts.nth(0)).toHaveAccessibleName('Orrery Harness');
    await expect(parts.nth(0)).toHaveAttribute('href', 'https://getorrery.dev');
    await expect(parts.nth(1)).toHaveAccessibleName('Orrery Desktop');
  });

  test('writing shows latest posts, or hides when empty', async ({ page }) => {
    await page.goto('/');
    const n = await page.evaluate(() => (window.BLOG_POSTS_SORTED || []).length);
    if (n) {
      await expect(page.locator('[data-latest-posts] .post-row')).toHaveCount(Math.min(6, n));
    } else {
      await expect(page.locator('#writing')).toBeHidden();
    }
  });

  test('theme follows the local sky; the button fast-forwards to sunset', async ({ page }) => {
    await at(page, '2026-07-01T13:00:00+02:00');
    await page.goto('/');
    const html = page.locator('html'), pt = page.locator('.sky .pt');
    await expect(html).toHaveAttribute('data-theme', 'light');
    await expect(pt).toHaveAttribute('data-sky', 'day');
    await expect(page.locator('[data-theme-toggle]')).toHaveAttribute('aria-label', 'Fast-forward to sunset');
    await page.click('[data-theme-toggle]');
    await expect(html).toHaveAttribute('data-theme', 'dark', { timeout: 10000 });
    await expect(pt).not.toHaveAttribute('data-sky', 'day');
    await expect(page.locator('[data-theme-toggle]')).toHaveAttribute('aria-label', 'Fast-forward to sunrise');
  });

  test('skins follow the date', async ({ page }) => {
    const pt = page.locator('.sky .pt');
    await at(page, '2026-10-31T22:00:00+01:00');
    await page.goto('/');
    await expect(pt).toHaveAttribute('data-event', 'halloween');
    await expect(pt).toHaveAttribute('data-season', 'autumn');
    await expect(pt).toHaveAttribute('data-sky', 'night');
    await expect(page.locator('.sky .sky-inner')).toHaveAttribute('aria-label', /Dressed for Halloween/);
    // the skin's signature moment (the witch) plays first, a few seconds in
    await expect(pt).toHaveAttribute('data-moment', 'witch', { timeout: 10000 });

    await at(page, '2026-12-20T12:00:00+01:00');
    await page.reload();
    await expect(pt).toHaveAttribute('data-event', 'christmas');
    await expect(pt).toHaveAttribute('data-season', 'winter');

    // New Year's Eve: the countdown fills the painting's text hook
    await at(page, '2026-12-31T23:59:55+01:00');
    await page.reload();
    await expect(pt).toHaveAttribute('data-ny', /count/);
    await expect(page.locator('.sky [data-h="count"]')).toHaveText(/^\d+$/);
    // the moon path gets its real phase
    expect(await page.locator('.sky [data-h-d="moonD"]').first().getAttribute('d')).toMatch(/^M0 -25A25 25/);
  });

  test('the test-only skin picker shows off https and switches the skin; hidden on https', async ({ page }) => {
    const pt = page.locator('.sky .pt'), pick = page.locator('[data-skin-picker]');
    await at(page, '2026-07-01T13:00:00+02:00');
    await page.goto('/');
    await expect(pick).toBeVisible();
    await expect(pick).toHaveAttribute('title', /automatic \(Summer today\)/);
    await expect(pt).toHaveAttribute('data-season', 'summer');
    await pick.locator('select').selectOption('christmas');
    await expect(pt).toHaveAttribute('data-event', 'christmas');
    await expect(pt).toHaveAttribute('data-season', 'winter');
    await expect(pick).toHaveAttribute('title', /Seasonal skin: Christmas/);
    await pick.locator('select').selectOption('auto');
    await expect(pt).toHaveAttribute('data-event', '');
    // switching skins keeps the light: by day, New Year's Eve opens on 31 December by day, and the next skin stays by day
    await pick.locator('select').selectOption('newyear');
    await expect(pt).toHaveAttribute('data-event', 'newyear');
    await expect(pt).toHaveAttribute('data-sky', 'day');
    await pick.locator('select').selectOption('halloween');
    await expect(pt).toHaveAttribute('data-event', 'halloween');
    await expect(pt).toHaveAttribute('data-sky', 'day');
    // at night, New Year's Eve jumps to 23:59:47 on 31 December (the crowd is out; the pinned clock stops short of the
    // countdown), and leaving it stays at night
    await at(page, '2026-07-01T23:00:00+02:00');
    await page.reload();
    await expect(pt).toHaveAttribute('data-sky', 'night');
    await pick.locator('select').selectOption('newyear');
    await expect(pt).toHaveAttribute('data-event', 'newyear');
    await expect(pt).toHaveAttribute('data-ny', /crowd/);
    await expect(pt).toHaveAttribute('data-sky', 'night');
    await pick.locator('select').selectOption('valentine');
    await expect(pt).toHaveAttribute('data-event', 'valentine');
    await expect(pt).toHaveAttribute('data-sky', 'night');
    // the live site is served over https: the picker stays hidden there
    await page.route('https://kouji.test/**', async (route) => {
      const u = new URL(route.request().url());
      await route.fulfill({ response: await page.request.fetch('http://localhost:4173' + u.pathname + u.search) });
    });
    await page.goto('https://kouji.test/');
    await expect(pt).toHaveCount(1);
    await expect(pick).toBeHidden();
  });

  test('winter weather is snow, rain or fog for the whole day', async ({ page }) => {
    const pt = page.locator('.sky .pt');
    for (const [iso, wx] of [['2027-01-10T15:00:00+01:00', 'rain'], ['2027-01-08T15:00:00+01:00', 'fog'], ['2027-01-07T15:00:00+01:00', 'snow']]) {
      await at(page, iso);
      await page.goto('/');
      await expect(pt).toHaveAttribute('data-wx', wx);
    }
    await expect(page.locator('.sky .sky-inner')).toHaveAttribute('aria-label', /snow falling/);
    // rain day: the rain layer shows and is not marked hidden
    await at(page, '2027-01-10T15:00:00+01:00');
    await page.reload();
    await expect(page.locator('.sky .rainw')).toBeVisible();
    await expect(page.locator('.sky .rainw')).not.toHaveClass(/\boff\b/);
  });

  test('activity readout sums every repo and reads weeks on hover and keys', async ({ page }) => {
    await page.goto('/');
    const total = await page.evaluate(() => {
      const d = window.TRAJECTORY_DATA;
      return Object.values(d.m).flat().reduce((a, b) => a + b, 0);
    });
    const readout = page.locator('[data-act-readout]');
    await expect(readout).toContainText(total.toLocaleString('en-GB') + ' commits');
    await expect(page.locator('[data-act-ticks] span').first()).toHaveText('Dec');

    await page.locator('[data-act-hits] span').nth(10).hover();
    await expect(readout).toContainText('Week of');
    await expect(page.locator('[data-act-dot]')).toBeVisible();

    await page.locator('[data-act-chart]').focus();
    await page.keyboard.press('Home');
    await expect(readout).toContainText('Week of 1 Dec 2025');
    await page.keyboard.press('Escape');
    await expect(readout).toContainText('commits ·');
  });

  test('Paris3D.eventsList() names the skins and Paris3D.setEvent(name) applies one', async ({ page }) => {
    const pt = page.locator('.sky .pt');
    await at(page, '2026-07-01T13:00:00+02:00');
    await page.goto('/');
    await expect(pt).toHaveAttribute('data-season', 'summer');
    const list = await page.evaluate(() => window.Paris3D.eventsList());
    expect(list).toEqual(expect.arrayContaining(['auto', 'christmas', 'halloween', 'newyear', 'winter:rain', 'none']));
    expect(list).not.toContain('');
    await page.evaluate(() => window.Paris3D.setEvent('christmas'));
    await expect(pt).toHaveAttribute('data-event', 'christmas');
    await expect(pt).toHaveAttribute('data-season', 'winter');
    await page.evaluate(() => window.Paris3D.setEvent('auto'));
    await expect(pt).toHaveAttribute('data-event', '');
    await expect(pt).toHaveAttribute('data-season', 'summer');
    expect(await page.evaluate(() => { try { window.Paris3D.setEvent('nope'); return 'no error'; } catch (e) { return e.message; } })).toMatch(/unknown event "nope"/);
  });

  test('hidden skin / moment groups do not animate', async ({ page }) => {
    await at(page, '2026-07-01T13:00:00+02:00');
    await page.goto('/');
    await expect(page.locator('.sky .mo-sleigh')).toHaveClass(/\boff\b/);
    const hiddenRunning = await page.evaluate(() => document.getAnimations()
      .filter((a) => a.playState === 'running' && a.effect.target.closest('.off')).length);
    expect(hiddenRunning).toBe(0);
  });

  test('static level hides falling leaves instead of freezing them at the top edge', async ({ page }) => {
    await at(page, '2026-10-26T15:00:00+01:00');
    await page.goto('/');
    await page.evaluate(() => sessionStorage.setItem('dn-sky-q', 'static'));
    await page.reload();
    await expect(page.locator('.sky .pt')).toHaveAttribute('data-q', 'static');
    await expect(page.locator('.sky .lnear')).toBeHidden();
    await page.evaluate(() => { sessionStorage.setItem('dn-sky-q', 'full'); });
    await page.reload();
    await expect(page.locator('.sky .lnear')).toBeVisible();
  });

  test('sky painting is injected and responds to a click', async ({ page }) => {
    await page.goto('/');
    const pt = page.locator('.sky .pt');
    await expect(pt).toHaveCount(1);
    // by day a click is a gust, plus the skin's shaped firework
    await at(page, '2026-07-01T13:00:00+02:00');
    await page.reload();
    await page.locator('.sky').click();
    await expect(pt).toHaveAttribute('data-gust', '1');
    await expect(pt).toHaveAttribute('data-fw', '1');
    await expect(pt).toHaveAttribute('data-shape', /\w/);
  });

  test('AI layer: project hover labels the painting, chart draws, chip tooltip', async ({ page }) => {
    await page.goto('/');
    const pt = page.locator('.sky .pt');
    await expect(page.locator('.sky .pt-net')).toHaveCount(1);
    await page.locator('#projects li[data-p="vortex"]').hover();
    await expect(pt).toHaveAttribute('data-focus', 'vortex');
    await page.locator('#contact').hover();
    await expect(pt).toHaveAttribute('data-focus', '');

    await page.locator('[data-act-chart]').scrollIntoViewIfNeeded();
    await expect(page.locator('[data-act-chart]')).toHaveAttribute('data-drawn', '1');

    await page.locator('.tagline .ai-chip').focus();
    await expect(page.locator('#ai-tip')).toHaveCSS('opacity', '1');
    await expect(page.locator('.ai-trail')).toHaveCount(7);
  });

  test('a click on a label in the painting shows its project; a faded label is just painting', async ({ page }) => {
    await page.addInitScript(() => { delete window.WebGL2RenderingContext; });
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto('/');
    await expect(page.locator('.sky .pt .lab-vortex')).toBeAttached();
    const clickLabel = async (n) => {
      const b = await page.locator(`.sky .pt .lab-${n} rect`).boundingBox();
      await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2);
    };
    const pin = (o) => page.addStyleTag({ content: `.pt .lab{animation:none!important;transition:none!important;opacity:${o}!important}` });
    await pin(0);
    await clickLabel('vortex');
    await expect(page.locator('.sky .pt')).toHaveAttribute('data-fw', '1');
    await expect(page.locator('.is-found')).toHaveCount(0);
    await pin(1);
    for (const n of ['vortex', 'orrery', 'kouji', 'pages']) {
      await clickLabel(n);
      await expect(page.locator(`#projects [data-p="${n}"]`)).toHaveClass(/is-found/);
      await expect(page.locator(`#projects [data-p="${n}"]`)).toBeInViewport();
    }
    await expect(page.locator('.sky .pt')).toHaveAttribute('data-fw', '1'); // no more fireworks
  });

  test('Orrery block: levels and sessions take turns on screen, stop off screen, and hold still under reduced motion', async ({ page }) => {
    await page.addInitScript(() => { delete window.WebGL2RenderingContext; });
    await page.goto('/');
    const box = page.locator('[data-orrery]');
    await expect(box).toHaveClass(/is-wait/);
    await box.scrollIntoViewIfNeeded();
    await expect(box).toHaveClass(/is-live/);
    await expect(page.locator('.slab.is-out')).toHaveCount(1);
    await expect(page.locator('[data-stack-cap]')).toHaveText('[tools] = + your tools', { timeout: 8000 });
    await expect(page.locator('[data-tw]')).toHaveAttribute('data-tw', '1', { timeout: 8000 });
    await page.evaluate(() => scrollTo(0, 0));
    await expect(box).not.toHaveClass(/is-live/);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.reload();
    await box.scrollIntoViewIfNeeded();
    await expect(box).not.toHaveClass(/is-wait|is-live/);
    await expect(page.locator('.sec.pre')).toHaveCount(0);
  });

  test('phones never scroll sideways, with both header buttons and a tooltip open', async ({ page }) => {
    for (const width of [320, 360, 390, 430, 768]) {
      await page.setViewportSize({ width, height: 800 });
      await page.goto('/');
      await page.evaluate(() => { document.querySelector('[data-skin-picker]').hidden = true; document.querySelector('[data-place-toggle]').hidden = false; });
      await page.locator('.tagline .ai-chip').focus();
      await expect(page.locator('#ai-tip')).toHaveCSS('opacity', '1');
      expect(await page.evaluate(() => document.documentElement.scrollWidth), `at ${width}px`).toBe(width);
    }
  });

  test('when the 3D fails to load, the SVG painting gets the sky clock: at night the sun is below the horizon', async ({ page }) => {
    await at(page, '2026-12-24T23:00:00+01:00');
    await page.route(/three\.module/, (r) => r.abort());
    await page.goto('/');
    const sun = page.locator('.sky svg .cel-sun').first();
    await expect(sun).toBeAttached({ timeout: 30000 });
    await expect.poll(() => sun.evaluate((e) => getComputedStyle(e).getPropertyValue('--suny'))).toBe('1100px');
  });

  test('painting loads after the page, fonts are self-hosted, GA waits', async ({ page }) => {
    const external = [];
    page.on('request', (r) => { if (/fonts\.g|googletagmanager/.test(r.url())) external.push(r.url()); });
    await page.goto('/');
    await expect(page.locator('.sky .pt')).toHaveCount(1);
    await expect(page.locator('.sky-inner')).toHaveClass(/is-in/);
    // the painting (sky.js, or sky-svg.js where the 3D can't run) is requested only once the page has loaded
    const t = await page.evaluate(() => [performance.getEntriesByType('navigation')[0].loadEventStart, performance.getEntriesByType('resource').find((r) => /\/sky(-svg)?\.js/.test(r.name)).startTime]);
    expect(t[1]).toBeGreaterThanOrEqual(t[0]);
    // gtag.js is not in the markup; it is requested after load
    expect(await page.locator('script[src*="googletagmanager"]').evaluateAll((ss) => ss.every((s) => !s.closest('head') || s.async))).toBe(true);
    const ga = await page.evaluate(() => performance.getEntriesByType('resource').filter((r) => /googletagmanager/.test(r.name)).map((r) => r.startTime));
    for (const start of ga) expect(start).toBeGreaterThanOrEqual(t[0]);
    expect(external.filter((u) => /fonts\.g/.test(u))).toEqual([]);
    expect(await page.evaluate(() => document.fonts.check('600 28px "Space Grotesk"'))).toBe(true);
  });

  test('painting quality steps down while frames run slow', async ({ page }) => {
    // every frame takes ~40 ms (25 fps): full → lite → static
    await page.addInitScript(() => {
      const raf = window.requestAnimationFrame.bind(window);
      window.requestAnimationFrame = (f) => raf((t) => { const end = performance.now() + 40; while (performance.now() < end); f(t); });
    });
    await page.goto('/');
    const pt = page.locator('.sky .pt');
    await expect(pt).toHaveAttribute('data-q', 'lite', { timeout: 10000 });
    await expect(pt).toHaveAttribute('data-q', 'static', { timeout: 10000 });
    expect(await page.evaluate(() => sessionStorage.getItem('dn-sky-q'))).toBe('static');
    // the level holds for the session
    await page.reload();
    await expect(pt).toHaveAttribute('data-q', 'static');
  });

  test('sky painting also loads from file://', async ({ page }) => {
    await page.goto(pathToFileURL(path.join(__dirname, '..', 'index.html')).href);
    await expect(page.locator('.sky .pt svg').first()).toBeVisible();
  });
});

test.describe('home on a touch screen', () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

  test('3D fog on the pane: a sideways swipe wipes it, a vertical swipe still scrolls the page', async ({ page, context }) => {
    test.setTimeout(180000);
    await page.goto('/');
    await page.waitForFunction(() => document.querySelector('.pt[data-loaded="1"]') && document.querySelector('.sky .pt-glass'), null, { timeout: 170000 });
    await page.evaluate(() => window.Paris3D.setEvent('winter:fog'));
    const mist = () => page.evaluate(() => { const cv = document.querySelector('.sky .pt-glass'); return cv.getContext('2d').getImageData(Math.round(cv.width * 0.5), Math.round(cv.height * 0.35), 1, 1).data[3]; });
    await expect.poll(mist, { timeout: 40000 }).toBeGreaterThan(60);   // the pane mists over
    const box = await page.locator('.sky').boundingBox(), y = box.y + box.height * 0.35, cdp = await context.newCDPSession(page);
    const swipe = async (pts) => {
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [pts[0]] });
      for (const q of pts.slice(1)) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [q] }); await page.waitForTimeout(30); }
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    };
    await swipe(Array.from({ length: 13 }, (_, i) => ({ x: box.x + 30 + i * (box.width - 60) / 12, y })));
    await expect.poll(mist).toBeLessThan(20);
    const top = await page.evaluate(() => scrollY);
    await swipe(Array.from({ length: 9 }, (_, i) => ({ x: box.x + box.width / 2, y: y + 150 - i * 25 })));
    await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(top + 50);
  });
});

test.describe('home, the wipe button', () => {
  test('3D wipe button: shown in rain and fog only; a click wipes the glass, not a firework', async ({ page }) => {
    test.setTimeout(180000);
    await page.addInitScript(() => { let real; Object.defineProperty(window, 'Paris3D', { configurable: true, get: () => real, set: (v) => {
      real = v; const m = v.mountAsync; if (!m || m.__w) return;
      v.mountAsync = async (c, o) => { const h = await m(c, o); window.__wipes = 0; const w = h.wipe; h.wipe = function () { window.__wipes++; return w.apply(this, arguments); }; window.__gl = h; return h; }; v.mountAsync.__w = 1; } }); });
    await at(page, '2026-07-01T13:00:00+02:00');
    await page.goto('/');
    await page.waitForFunction(() => window.__gl && document.querySelector('.pt[data-loaded="1"]'), null, { timeout: 170000 });
    const btn = page.locator('.sky [data-sky-wipe]');
    // dry weather: hidden, unless a passing shower (a random moment) is wetting the glass
    const dry = () => page.evaluate(() => /^(shower|storm|fogroll)$/.test(document.querySelector('.sky .pt').getAttribute('data-moment')) || document.querySelector('[data-sky-wipe]').hidden);
    await expect.poll(dry).toBe(true);
    await page.evaluate(() => window.Paris3D.setEvent('winter:rain'));
    await expect(btn).toBeVisible();
    await expect(btn).toHaveAccessibleName('Wipe the window');
    const fw = await page.locator('.sky .pt').getAttribute('data-fw');
    await btn.click();
    expect(await page.evaluate(() => window.__wipes)).toBe(1);
    await expect(page.locator('.sky .pt')).toHaveAttribute('data-fw', fw);
    await page.evaluate(() => window.Paris3D.setEvent('winter:fog'));
    await expect(btn).toBeVisible();
    await page.evaluate(() => window.Paris3D.setEvent('auto'));
    await expect.poll(dry).toBe(true);
  });
});

test.describe('home, the wind', () => {
  test('3D snow drift: hovering speeds the wind up from now on, it never jumps the snow ahead', async ({ page }) => {
    test.setTimeout(180000);
    await page.addInitScript(() => { let real; Object.defineProperty(window, 'Paris3D', { configurable: true, get: () => real, set: (v) => {
      real = v; const m = v.mountAsync; if (!m || m.__w) return;
      v.mountAsync = async (c, o) => { const h = await m(c, Object.assign({}, o, { manual: true })); window.__gl = h; return h; }; v.mountAsync.__w = 1; } }); });
    await page.goto('/');
    await page.waitForFunction(() => window.__gl, null, { timeout: 170000 });
    const box = await page.locator('.sky').boundingBox();
    // a long time on the page (the bug grew with it), then the pointer comes over the painting
    const d = await page.evaluate(() => { const h = window.__gl; h.U.uTime.value = 600; for (let i = 0; i < 5; i++) h.renderOnce(0.016); return h.U.uDrift.value; });
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    const steps = await page.evaluate(() => { const h = window.__gl, out = []; let last = h.U.uDrift.value; for (let i = 0; i < 60; i++) { h.renderOnce(0.016); out.push(h.U.uDrift.value - last); last = h.U.uDrift.value; } return out; });
    // each frame the drift grows by the wind × the frame (at most the gust's 2.4 × 16 ms), and the wind rises under the pointer
    expect(Math.max(...steps)).toBeLessThan(2.4 * 0.016 + 1e-6);
    expect(steps[steps.length - 1]).toBeGreaterThan(steps[0]);
    expect(d).toBeGreaterThan(0);
  });
});

test.describe('home, the witch', () => {
  test('3D witch: crosses the painting without hovering in one place', async ({ page }) => {
    test.setTimeout(180000);
    await page.addInitScript(() => { let real; Object.defineProperty(window, 'Paris3D', { configurable: true, get: () => real, set: (v) => {
      real = v; const m = v.mountAsync; if (!m || m.__w) return;
      v.mountAsync = async (c, o) => { const h = await m(c, Object.assign({}, o, { manual: true })); window.__gl = h; return h; }; v.mountAsync.__w = 1; } }); });
    await at(page, '2026-10-30T22:00:00+01:00');
    await page.goto('/');
    await page.waitForFunction(() => window.__gl && document.querySelector('.pt[data-loaded="1"]') && window.Paris3D.setEvent, null, { timeout: 170000 });
    await page.evaluate(() => window.Paris3D.setEvent('halloween'));
    // Halloween night's first moment is the witch (home.js playMoment)
    await expect(page.locator('.sky .pt')).toHaveAttribute('data-moment', 'witch', { timeout: 20000 });
    // her on-screen x every 0.7 s of scene time while she flies (the bug: ~4 s within a few pixels at the right edge)
    const xs = await page.evaluate(() => { const h = window.__gl, fw = h.scene.getObjectByName('fly-witch'), w = document.querySelector('.pt3d').clientWidth, v = new THREE.Vector3(), out = [];
      for (let i = 0; i < 23; i++) { for (let k = 0; k < 7; k++) h.renderOnce(0.1); if (fw.visible) { v.setFromMatrixPosition(fw.matrixWorld).project(h.camera); out.push((v.x * 0.5 + 0.5) * w); } }
      return out; });
    expect(xs.length).toBeGreaterThan(10);
    for (let i = 1; i < xs.length; i++) expect(xs[i] - xs[i - 1]).toBeGreaterThan(10);
  });
});

test.describe('home, night effects', () => {
  test('3D Halloween night: a bat flock round the tower; a click throws firework sparks', async ({ page }) => {
    test.setTimeout(180000);
    await page.addInitScript(() => { let real; Object.defineProperty(window, 'Paris3D', { configurable: true, get: () => real, set: (v) => {
      real = v; const m = v.mountAsync; if (!m || m.__w) return;
      v.mountAsync = async (c, o) => { const h = await m(c, Object.assign({}, o, { manual: true })); window.__gl = h; return h; }; v.mountAsync.__w = 1; } }); });
    await at(page, '2026-10-30T22:00:00+01:00');
    await page.goto('/');
    await page.waitForFunction(() => window.__gl && document.querySelector('.pt[data-loaded="1"]'), null, { timeout: 170000 });
    // the bats (the birds' last 18 points) fly, the rest of the year they are parked out of sight
    const bats = await page.evaluate(() => { const h = window.__gl, a = h.scene.getObjectByName('event-birds').geometry.attributes.position.array; for (let i = 0; i < 10; i++) h.renderOnce(0.1); let n = 0; for (let j = 917; j < 935; j++) if (a[j * 3 + 1] > -900) n++; return n; });
    expect(bats).toBe(18);
    const box = await page.locator('.sky').boundingBox();
    await page.mouse.click(box.x + box.width * 0.7, box.y + box.height * 0.2);
    const spawned = await page.evaluate(() => { const h = window.__gl, s = h.scene.getObjectByName('fw-sparks'); for (let i = 0; i < 40; i++) h.renderOnce(0.1); return s.material.uniforms.uFw.value.filter((v) => v.w > -99).length; });
    expect(spawned).toBeGreaterThan(0);
  });
});
