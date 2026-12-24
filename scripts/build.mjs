import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import esbuild from 'esbuild';

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST_DIR = path.join(ROOT_DIR, 'dist');

async function build() {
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
        sourcemap: true,
    });

    // Build index.html referencing bundled script
    const indexHtml = await fs.readFile(path.join(ROOT_DIR, 'index.html'), 'utf8');
    const builtHtml = indexHtml.replace('src="js/app.js"', 'src="js/app.bundle.js"');
    await fs.writeFile(path.join(DIST_DIR, 'index.html'), builtHtml, 'utf8');

    // Copy static assets
    await fs.copyFile(path.join(ROOT_DIR, 'css', 'styles.css'), path.join(DIST_DIR, 'css', 'styles.css'));
    await fs.copyFile(path.join(ROOT_DIR, 'manifest.webmanifest'), path.join(DIST_DIR, 'manifest.webmanifest'));
    await fs.copyFile(path.join(ROOT_DIR, 'sw.js'), path.join(DIST_DIR, 'sw.js'));

    await fs.cp(path.join(ROOT_DIR, 'assets'), path.join(DIST_DIR, 'assets'), { recursive: true });

    console.log('Build succeeded: dist/js/app.bundle.js and static assets generated.');
}

await build();
