// Copia la web a www/, la carpeta que Capacitor mete en la APK. Añade el
// núcleo de Capacitor, que solo hace falta dentro de la app Android.
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';

const FILES = ['index.html', 'manifest.webmanifest', 'css', 'js', 'icons'];
rmSync('www', { recursive: true, force: true });
mkdirSync('www');
for (const f of FILES) cpSync(f, `www/${f}`, { recursive: true });

mkdirSync('www/js/vendor', { recursive: true });
cpSync('node_modules/@capacitor/core/dist/capacitor.js', 'www/js/vendor/capacitor.js');
const html = readFileSync('www/index.html', 'utf8');
const tag = '<script src="js/native.js"></script>';
if (!html.includes(tag)) throw new Error(`index.html no carga ${tag}`);
writeFileSync('www/index.html', html.replace(tag, `<script src="js/vendor/capacitor.js"></script>\n  ${tag}`));
console.log('Web copiada a www/');
