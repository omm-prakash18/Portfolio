// Browser smoke test (playwright-core, driving an installed Edge or Chrome - no browser download).
// Checks at desktop and mobile widths: page loads without console errors, no horizontal
// overflow, nav links scroll to their sections, mobile menu works, theme toggle persists,
// skills tabs switch, images load, reduced-motion users still see all content.
//
// Override the browser with BROWSER_CHANNEL=chrome or BROWSER_PATH=/path/to/chromium.
import { chromium } from 'playwright-core';
import { startServer } from './serve.mjs';

const server = await startServer(0);
const BASE = `http://127.0.0.1:${server.address().port}/`;

const launchOpts = { headless: true };
if (process.env.BROWSER_PATH) launchOpts.executablePath = process.env.BROWSER_PATH;
else launchOpts.channel = process.env.BROWSER_CHANNEL || 'msedge';

let browser;
try {
    browser = await chromium.launch(launchOpts);
} catch (e) {
    console.error(`Could not launch browser (${launchOpts.channel || launchOpts.executablePath}). ` +
        'Set BROWSER_CHANNEL=chrome or BROWSER_PATH to a Chromium binary.\n' + e.message);
    server.close();
    process.exit(1);
}

let failures = 0;
const check = (cond, msg) => {
    console.log(`${cond ? '  ok  ' : '  FAIL'} ${msg}`);
    if (!cond) failures++;
};

async function openPage(contextOpts) {
    const context = await browser.newContext(contextOpts);
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
    page.on('console', (m) => {
        if (m.type() !== 'error') return;
        const loc = m.location()?.url || '';
        // Third-party CDN hiccups (offline CI etc.) are not site bugs; local errors are.
        if (/Failed to load resource/.test(m.text()) && loc && !loc.startsWith(BASE)) return;
        errors.push(`console.error: ${m.text()} ${loc}`);
    });
    page.on('requestfailed', (r) => {
        if (r.url().startsWith(BASE)) errors.push(`request failed: ${r.url()}`);
    });
    page.on('response', (r) => {
        if (r.url().startsWith(BASE) && r.status() >= 400) errors.push(`HTTP ${r.status()}: ${r.url()}`);
    });
    await page.goto(BASE, { waitUntil: 'load' });
    await page.waitForTimeout(700);
    return { context, page, errors };
}

const sectionTop = (page, id) => page.evaluate((i) => Math.round(document.getElementById(i).getBoundingClientRect().top), id);
const noOverflow = (page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);

async function waitForScrollToSettle(page) {
    await page.waitForTimeout(1200);
    await page.waitForFunction(() => new Promise((r) => {
        const y = window.scrollY;
        setTimeout(() => r(window.scrollY === y), 250);
    }), null, { timeout: 5000 });
}

// ---------- Desktop ----------
{
    console.log('Desktop 1280x800');
    const { context, page, errors } = await openPage({ viewport: { width: 1280, height: 800 } });

    check((await page.title()).length > 0, 'has a <title>');
    check(await page.locator('h1').count() === 1, 'exactly one <h1>');
    for (const sel of ['meta[name="viewport"]', 'meta[name="description"]', 'meta[property="og:title"]', 'meta[property="og:description"]', 'link[rel="icon"]']) {
        check(await page.locator(sel).count() > 0, `has ${sel}`);
    }
    check(await page.locator('#loader').count() === 0 || !(await page.locator('#loader').isVisible()), 'loader is gone after load');
    check(await noOverflow(page), 'no horizontal overflow');

    for (const id of ['about', 'projects', 'contact']) {
        await page.click(`.nav-menu a[href="#${id}"]`);
        await waitForScrollToSettle(page);
        const top = await sectionTop(page, id);
        check(top >= -5 && top <= 120, `nav "#${id}" scrolls section into view (top=${top}px)`);
        check(await page.locator(`.nav-menu a[href="#${id}"]`).getAttribute('aria-current') === 'true', `nav "#${id}" marked current`);
    }

    // Skills tabs
    await page.click('.skill-tab[data-tab="frontend"]');
    check(await page.locator('#frontend').isVisible(), 'skills tab switches panel');
    check(await page.locator('.skill-tab[data-tab="frontend"]').getAttribute('aria-selected') === 'true', 'skills tab sets aria-selected');

    // Project cards link to live repos only
    const projectLinks = await page.locator('.project-card a').evaluateAll((as) => as.map((a) => a.href));
    check(projectLinks.length > 0 && projectLinks.every((h) => h.startsWith('https://github.com/omm-prakash18/')), 'project links point at GitHub repos');

    // Theme toggle persists across reload
    const before = await page.getAttribute('html', 'data-theme');
    await page.click('#themeToggle');
    const after = await page.getAttribute('html', 'data-theme');
    check(before !== after, `theme toggles (${before} -> ${after})`);
    await page.reload({ waitUntil: 'load' });
    check(await page.getAttribute('html', 'data-theme') === after, 'theme persists after reload');

    // Profile image actually loads
    await page.locator('.profile-img').scrollIntoViewIfNeeded();
    await page.waitForFunction(() => document.querySelector('.profile-img').complete);
    check(await page.locator('.profile-img').evaluate((img) => img.naturalWidth > 0), 'profile image loads');

    // Keyboard focus is visible
    await page.keyboard.press('Tab');
    const focusOutline = await page.evaluate(() => {
        const s = getComputedStyle(document.activeElement);
        return s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) > 0;
    });
    check(focusOutline, 'first Tab stop has a visible focus outline');

    check(errors.length === 0, `no console/page errors${errors.length ? ':\n        ' + errors.join('\n        ') : ''}`);
    await context.close();
}

// ---------- Mobile ----------
{
    console.log('Mobile 375x812');
    const { context, page, errors } = await openPage({ viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });

    check(await noOverflow(page), 'no horizontal overflow');
    check(await page.locator('#hamburger').isVisible(), 'hamburger visible');
    check(!(await page.locator('.nav-menu a[href="#contact"]').isVisible()), 'menu hidden until opened');
    await page.tap('#hamburger');
    await page.waitForTimeout(500);
    check(await page.locator('#hamburger').getAttribute('aria-expanded') === 'true', 'hamburger sets aria-expanded');
    check(await page.locator('.nav-menu a[href="#contact"]').isVisible(), 'menu opens');
    await page.tap('.nav-menu a[href="#contact"]');
    await waitForScrollToSettle(page);
    check(await page.locator('#hamburger').getAttribute('aria-expanded') === 'false', 'menu closes after choosing a link');
    const top = await sectionTop(page, 'contact');
    check(top >= -5 && top <= 120, `contact section scrolled into view (top=${top}px)`);

    // Walk the whole page and make sure nothing pushes it wider than the viewport.
    const height = await page.evaluate(() => document.body.scrollHeight);
    for (let y = 0; y < height; y += 700) {
        await page.evaluate((yy) => window.scrollTo(0, yy), y);
        await page.waitForTimeout(60);
    }
    check(await noOverflow(page), 'still no horizontal overflow after scrolling everything into view');
    check(errors.length === 0, `no console/page errors${errors.length ? ':\n        ' + errors.join('\n        ') : ''}`);
    await context.close();
}

// ---------- Reduced motion ----------
{
    console.log('Reduced motion');
    const { context, page, errors } = await openPage({ viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce' });
    const hidden = await page.evaluate(() => [...document.querySelectorAll('.animate-on-scroll')]
        .filter((el) => el.offsetParent !== null && getComputedStyle(el).opacity !== '1').length);
    check(hidden === 0, `all content visible without scrolling animations (${hidden} hidden)`);
    check((await page.textContent('#typedText')).trim().length > 0, 'typed role shows static text');
    check(errors.length === 0, `no console/page errors${errors.length ? ':\n        ' + errors.join('\n        ') : ''}`);
    await context.close();
}

await browser.close();
server.close();
console.log(failures ? `\n${failures} check(s) failed.` : '\nAll smoke checks passed.');
process.exit(failures ? 1 : 0);
