import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import zlib from 'node:zlib';
import esbuild from 'esbuild';
import { loadLocalEnvFiles } from '../server/local-env.mjs';

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST_DIR = path.join(ROOT_DIR, 'dist');
// "npm run dev" builds with a source map and without compressed copies
const IS_DEV = process.argv.includes('--dev');
// Vercel compresses files itself
const SKIP_COMPRESSION = IS_DEV || process.argv.includes('--no-compress');

/** Link previews need full addresses, and only the deployment knows its own. */
function addPublicUrl(html) {
    const { PUBLIC_URL, VERCEL_PROJECT_PRODUCTION_URL } = process.env;
    const base = PUBLIC_URL || (VERCEL_PROJECT_PRODUCTION_URL && `https://${VERCEL_PROJECT_PRODUCTION_URL}`);
    if (!base) return html;
    const address = (file) => new URL(file, base).href;
    const tags = [
        `<link rel="canonical" href="${address('/')}">`,
        `<meta property="og:url" content="${address('/')}">`,
        `<meta property="og:image" content="${address('/assets/icon-512.png')}">`,
    ];
    return html.replace('</head>', () => `    ${tags.join('\n    ')}\n</head>`);
}

/**
 * Give the script and the styles an address that changes with their content. Otherwise a browser can combine
 * a new page with an old script, which the page's new security headers may then block.
 */
async function addVersions() {
    const pages = ['index.html', 'sw.js'].map((name) => path.join(DIST_DIR, name));
    for (const file of ['js/app.bundle.js', 'css/styles.css']) {
        const data = await fs.readFile(path.join(DIST_DIR, file));
        const version = crypto.createHash('sha256').update(data).digest('hex').slice(0, 12);
        for (const page of pages) {
            const text = await fs.readFile(page, 'utf8');
            if (!text.includes(file)) throw new Error(`${path.basename(page)} does not mention ${file}`);
            await fs.writeFile(page, text.replaceAll(file, `${file}?v=${version}`), 'utf8');
        }
    }
}

/** Store compressed copies next to the text files, so that the server never has to compress them. */
async function compressTextFiles() {
    const brotli = promisify(zlib.brotliCompress);
    const gzip = promisify(zlib.gzip);
    for (const name of await fs.readdir(DIST_DIR, { recursive: true })) {
        if (!/\.(?:html|css|js|svg|webmanifest)$/.test(name)) continue;
        const file = path.join(DIST_DIR, name);
        const data = await fs.readFile(file);
        await fs.writeFile(`${file}.br`, await brotli(data));
        await fs.writeFile(`${file}.gz`, await gzip(data));
    }
}

async function build() {
    loadLocalEnvFiles();

    // index.html with the bundled script; done first, so that a wrong PUBLIC_URL stops the build with dist/ intact
    const indexHtml = await fs.readFile(path.join(ROOT_DIR, 'index.html'), 'utf8');
    const builtHtml = addPublicUrl(indexHtml.replace('src="js/app.js"', 'src="js/app.bundle.js"'));

    await fs.rm(DIST_DIR, { recursive: true, force: true });
    await fs.mkdir(path.join(DIST_DIR, 'js'), { recursive: true });
    await fs.mkdir(path.join(DIST_DIR, 'css'), { recursive: true });
    await fs.mkdir(path.join(DIST_DIR, 'assets'), { recursive: true });

    // Bundle browser client including @neon/auth
    await esbuild.build({
        entryPoints: [path.join(ROOT_DIR, 'js', 'app.js')],
        outfile: path.join(DIST_DIR, 'js', 'app.bundle.js'),
        bundle: true,
        format: 'esm',
        platform: 'browser',
        target: ['es2022'],
        minify: true,
        sourcemap: IS_DEV,
    });

    // Copy static assets
    await fs.writeFile(path.join(DIST_DIR, 'index.html'), builtHtml, 'utf8');
    await fs.copyFile(path.join(ROOT_DIR, 'css', 'styles.css'), path.join(DIST_DIR, 'css', 'styles.css'));
    await fs.copyFile(path.join(ROOT_DIR, 'manifest.webmanifest'), path.join(DIST_DIR, 'manifest.webmanifest'));
    await fs.copyFile(path.join(ROOT_DIR, 'sw.js'), path.join(DIST_DIR, 'sw.js'));

    await fs.cp(path.join(ROOT_DIR, 'assets'), path.join(DIST_DIR, 'assets'), { recursive: true });

    await addVersions();

    if (!SKIP_COMPRESSION) await compressTextFiles();

    console.log('Build succeeded: dist/js/app.bundle.js and static assets generated.');
}

await build();
