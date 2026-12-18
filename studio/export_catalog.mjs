// Rebuild from the pinned local editor without loading any saved plan or user model.
// node studio/export_catalog.mjs > studio/catalog.json
// node studio/export_catalog.mjs --symbols > /tmp/catalog.html
// Open the second file in a browser, then save its PNG in studio/.
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const source = readFileSync(new URL('../assets/template.html', import.meta.url), 'utf8');
function section(first, next) {
  const start = source.indexOf(first);
  const end = source.indexOf(next, start);
  if (start < 0 || end < 0) throw new Error('Missing editor section ' + first);
  return source.slice(start, end);
}

function metadata() {
  // A1 contains generated bent sofas as well as literal entries. Use the same
  // menu ordering as the editor for keys listed in more than one category.
  const menu = section('const l_=["curvedSofa"', 'function K3(t)')
    + section('const A1=[', 'const Ri=')
    + section('const gH=[', 'const nl=new Ch');
  const {groups, categories} = runInNewContext(menu + ';({groups:A1,categories:fT()})', {}, {timeout: 2000});
  const tags = new Map();
  for (const {cat, subs} of categories) {
    for (const {sub, items} of subs) {
      for (const {key} of items) {
        if (!tags.has(key)) tags.set(key, {category:cat, subcategory:sub});
      }
    }
  }
  return groups.flatMap(({group, items}) => items.map(({pw, ...item}) =>
    ({...item, group, ...tags.get(item.key)})));
}

const catalog = metadata();
if (process.argv[2] === '--symbols') {
  process.stdout.write(symbolPage(catalog));
} else {
  process.stdout.write('[\n' + catalog.map(item => '  ' + JSON.stringify(item)).join(',\n') + '\n]\n');
}

// Extract the same drawing code as the furniture panel, without the camera,
// app startup, local storage or the WebGL renderer.
function symbolPage(items) {
  const draw = section('const Ke=Math.PI', 'const A1=[')
    + section('function xI(t,e,n)', 'function MI(t,e,n)')
    + section('const dN=t=>', 'function gN(t)')
    + section('function sh(t,e,n)', 'function _8(t,e,n)')
    + section('function bN(t,e,n)', 'function vN(t,e,n)');
  return `<!doctype html><meta charset="utf-8"><title>内置构件平面图例</title>
<p id="status">正在生成图例</p>
<a hidden download="catalog-symbols.png">保存图集</a>
<canvas style="display:block;max-width:100%"></canvas>
<script type="module">
${draw}
const entries = ${JSON.stringify(items).replaceAll('<', '\\u003c')};
const atlas = document.querySelector('canvas');
atlas.width = 16 * 128;
atlas.height = Math.ceil(entries.length / 16) * 128;
const ctx = atlas.getContext('2d');
ctx.fillStyle = 'white';
ctx.fillRect(0, 0, atlas.width, atlas.height);
for (const [index, item] of entries.entries()) {
  const x = (index % 16) * 128, y = Math.floor(index / 16) * 128;
  const scale = 116 / Math.max(item.w, item.d);
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, 128, 128);
  ctx.clip();
  ctx.setTransform(scale, 0, 0, scale, x + 64, y + 64);
  try {
    sh(ctx, item, 1.1 / scale);
  } catch (error) {
    document.querySelector('#status').textContent = item.key + ' · ' + error.message;
    throw error;
  }
  ctx.restore();
}
const link = document.querySelector('a');
link.href = atlas.toDataURL('image/png');
link.hidden = false;
document.querySelector('#status').textContent = entries.length + ' 个内置构件';
</script>`;
}
