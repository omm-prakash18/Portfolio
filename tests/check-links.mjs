// Static link / asset checker for index.html.
//  - every local href/src/srcset target must exist on disk
//  - every in-page "#id" link must point at an element id
//  - no placeholder URLs (YOUR_..., your-domain, bare "#")
//  - no links to repositories the owner has deleted
//  - every <img> has an alt attribute, every target=_blank link has rel=noopener
// Run with --external to also check that external https links respond (needs network).
import { readFile, access } from 'node:fs/promises';
import path from 'node:path';
import { ROOT } from './serve.mjs';

const DELETED_REPOS = ['web-clone-mania', 'youtube-clone', 'number-recogniser', 'ML4E-INDUACTION', 'open-source'];
const PLACEHOLDER = /YOUR_|your-domain|example\.com/i;

const html = await readFile(path.join(ROOT, 'index.html'), 'utf8');
const problems = [];

const ids = new Set([...html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]));
const tags = [...html.matchAll(/<(a|link|script|img|source|form)\b[^>]*>/gi)].map((m) => m[0]);
const attr = (tag, name) => tag.match(new RegExp(`\\s${name}="([^"]*)"`, 'i'))?.[1];

const urls = [];
for (const tag of tags) {
    for (const name of ['href', 'src', 'action']) {
        const v = attr(tag, name);
        if (v !== undefined) urls.push({ tag, url: v });
    }
    const srcset = attr(tag, 'srcset');
    if (srcset) srcset.split(',').forEach((s) => urls.push({ tag, url: s.trim().split(/\s+/)[0] }));

    if (/^<img/i.test(tag) && attr(tag, 'alt') === undefined) problems.push(`<img> without alt: ${tag}`);
    if (/target="_blank"/i.test(tag) && !/rel="[^"]*noopener/i.test(tag)) problems.push(`target=_blank without rel=noopener: ${tag}`);
}

const external = [];
for (const { tag, url } of urls) {
    if (PLACEHOLDER.test(url)) problems.push(`placeholder URL: ${url}`);
    for (const repo of DELETED_REPOS) {
        if (url.toLowerCase().includes(`github.com/omm-prakash18/${repo.toLowerCase()}`)) problems.push(`link to deleted repo: ${url}`);
    }
    if (url === '#' || url === '') {
        problems.push(`empty/"#" link: ${tag}`);
    } else if (url.startsWith('#')) {
        if (!ids.has(url.slice(1))) problems.push(`in-page anchor has no target: ${url}`);
    } else if (/^(mailto:|tel:|data:)/i.test(url)) {
        // fine
    } else if (/^https?:\/\//i.test(url)) {
        external.push(url);
    } else {
        const file = path.join(ROOT, url.split(/[?#]/)[0]);
        await access(file).catch(() => problems.push(`missing local file: ${url}`));
    }
}

// Assets referenced from CSS (url(...)) must exist too.
const css = await readFile(path.join(ROOT, 'css/styles.css'), 'utf8');
for (const [, u] of css.matchAll(/url\(\s*['"]?([^'")]+)['"]?\s*\)/g)) {
    if (/^(data:|#|https?:)/.test(u)) continue;
    await access(path.join(ROOT, 'css', u)).catch(() => problems.push(`missing CSS asset: ${u}`));
}

if (process.argv.includes('--external')) {
    for (const url of [...new Set(external)]) {
        if (/fonts\.(googleapis|gstatic)\.com\/?$/.test(url)) continue; // preconnect origins
        try {
            const res = await fetch(url, { method: 'GET', redirect: 'follow', headers: { 'User-Agent': 'link-check' } });
            // LinkedIn answers bots with 999; treat it as "exists".
            if (res.status >= 400 && res.status !== 999) problems.push(`external link ${res.status}: ${url}`);
        } catch (e) {
            problems.push(`external link failed (${e.message}): ${url}`);
        }
    }
}

console.log(`Checked ${urls.length} URLs (${external.length} external${process.argv.includes('--external') ? ', fetched' : ', not fetched'}).`);
if (problems.length) {
    console.error(`\n${problems.length} problem(s):\n - ${problems.join('\n - ')}`);
    process.exit(1);
}
console.log('Link check passed.');
