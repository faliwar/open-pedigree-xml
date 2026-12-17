// Module resolution hook: like webpack, prefer JS, then TS for extensionless source imports.
const ROOT = new URL('../src/script/', import.meta.url);
const VENDOR_ROOT = new URL('../public/vendor/', import.meta.url);
const EMPTY_ASSET_STUB = 'data:text/javascript,' + encodeURIComponent('export default "";');

const RAPHAEL_STUB = 'data:text/javascript,' + encodeURIComponent(`
  function FakeSet() { this.items = []; }
  FakeSet.prototype.forEach = function(fn) { this.items.forEach(fn); };
  FakeSet.prototype.push = function(el) { this.items.push(el); return this; };
  const Raphael = {
    st: FakeSet.prototype,
    el: {},
    getColor: () => '#336699',
    pathBBox: () => ({ x: 0, y: 0, width: 0, height: 0 }),
    transformPath: (p) => p,
    animation: (attrs) => attrs
  };
  export default Raphael;
`);

async function resolveSource(stem, context, nextResolve) {
  try {
    return await nextResolve(stem + '.js', context);
  } catch (error) {
    if (error.code !== 'ERR_MODULE_NOT_FOUND') throw error;
    return nextResolve(stem + '.ts', context);
  }
}

export async function resolve(specifier, context, nextResolve) {
  if (specifier === 'raphael') {
    return { url: RAPHAEL_STUB, shortCircuit: true };
  }
  if (/\.(css|scss|png|svg|jpg|gif)$/.test(specifier)) {
    return { url: EMPTY_ASSET_STUB, shortCircuit: true };
  }
  if (specifier.startsWith('pedigree/')) {
    const path = specifier.slice('pedigree/'.length);
    const url = new URL(path, ROOT).href;
    return /\.(?:[cm]?[jt]s)$/.test(path) ? nextResolve(url, context) : resolveSource(url, context, nextResolve);
  }
  if (specifier.startsWith('vendor/')) {
    let path = specifier.slice('vendor/'.length);
    if (!/\.m?js$/.test(path)) path += '.js';
    return nextResolve(new URL(path, VENDOR_ROOT).href, context);
  }
  if ((specifier.startsWith('./') || specifier.startsWith('../')) && !/\.[a-z0-9]+$/i.test(specifier)) {
    return resolveSource(specifier, context, nextResolve);
  }
  return nextResolve(specifier, context);
}
