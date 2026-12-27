// Txatarpol: lee los anuncios de un portal y los devuelve en un formato común.
// Uso: /api/buscar?p=dba&q=saab 900 baglygte
// Solo portales cuyas normas para programas (robots.txt) permiten esa consulta. Sin saltarse bloqueos.

const limpio = s => String(s == null ? '' : s).replace(/<[^>]*>/g, ' ')
  .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n)).replace(/&#x([\da-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
  .replace(/&quot;/g, '"').replace(/&#039;|&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&')
  .replace(/\s+/g, ' ').trim();
const num = v => { if (v == null || v === '') return null; const n = Number(v); return Number.isFinite(n) && n > 0 ? n : null; };
const slug = s => encodeURIComponent(s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, ''));
const mas = s => encodeURIComponent(s).replace(/%20/g, '+');
const bloque = (h, id) => { const m = h.match(new RegExp('<script[^>]*id="' + id + '"[^>]*>([\\s\\S]*?)</script>')); return m ? JSON.parse(m[1]) : null; };

// Listas de productos en JSON-LD (DBA, Tori, GulogGratis)
function jsonld(h) {
  const r = [];
  for (const m of h.matchAll(/<script[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g)) {
    let j; try { j = JSON.parse(m[1]); } catch (e) { continue; }
    const l = j && (j.itemListElement || (j.mainEntity && j.mainEntity.itemListElement));
    for (const x of Array.isArray(l) ? l : []) {
      const p = x.item; if (!p || p['@type'] !== 'Product' || !p.url) continue;
      const o = p.offers || {};
      r.push({ titulo: limpio(p.name), precio: num(o.price), moneda: o.priceCurrency, url: p.url, img: Array.isArray(p.image) ? p.image[0] : p.image });
    }
  }
  return r;
}
function kleinanzeigen(h) {
  return h.split('<article').slice(1).map(a => {
    const u = a.match(/data-href="([^"]+)"/), t = a.match(/<h3[\s\S]*?<\/h3>/), i = a.match(/<img[^>]*src="([^"]+)"/);
    if (!u || !t) return null;
    const tx = limpio(a.replace(/<script[\s\S]*?<\/script>|<svg[\s\S]*?<\/svg>/g, '').replace(/<p[^>]*text-onSurfaceSubdued[\s\S]*?<\/p>/, ' ').replace(t[0], ' ').replace(/<[^>]*>/g, ' | '));
    const p = tx.match(/\|\s*([\d.]+)\s*€/);
    return { titulo: limpio(t[0]), precio: p ? num(p[1].replace(/\./g, '')) : null, moneda: 'EUR', url: 'https://www.kleinanzeigen.de' + u[1], img: i && limpio(i[1]), vendedor: /href="\/pro\//.test(a) ? 'profesional' : 'particular', nota: /€\s*VB/.test(tx) ? 'precio negociable' : '' };
  }).filter(Boolean);
}
const adevinta = base => h => {
  const j = bloque(h, '__NEXT_DATA__'), s = j && j.props.pageProps.searchRequestAndResponse;
  return ((s && s.listings) || []).map(x => ({
    titulo: x.title, precio: x.priceInfo && x.priceInfo.priceCents ? x.priceInfo.priceCents / 100 : null, moneda: 'EUR',
    url: x.vipUrl ? new URL(x.vipUrl, base).href : base, img: x.imageUrls && x.imageUrls[0] && x.imageUrls[0].replace(/^\/\//, 'https://'),
    nota: { FAST_BID: 'admite ofertas', MIN_BID: 'precio mínimo, admite ofertas' }[x.priceInfo && x.priceInfo.priceType] || '',
  }));
};
function subito(h) {
  const j = bloque(h, '__NEXT_DATA__');
  return ((j && j.props.pageProps.initialState.items.originalList) || []).filter(x => x.urls).map(x => {
    const p = x.features && x.features['/price'], a = x.advertiser || {};
    return { titulo: x.subject, precio: p ? num(p.values[0].key) : null, moneda: 'EUR', url: x.urls.default, img: x.images && x.images[0] && x.images[0].cdnBaseUrl + '?rule=vertical-mini-card-1x-auto', vendedor: a.company ? 'profesional' : 'particular' };
  });
}
function olx(t) {
  return (JSON.parse(t).data || []).map(x => {
    const p = (x.params || []).find(y => y.key === 'price'), v = p && p.value, f = x.photos && x.photos[0];
    return { titulo: x.title, precio: v ? num(v.value) : null, moneda: v && v.currency, url: x.url, img: f && f.link && f.link.replace('{width}', 400).replace('{height}', 300), vendedor: x.business ? 'profesional' : 'particular' };
  });
}
function olxHtml(h) {
  const m = h.match(/__PRERENDERED_STATE__\s*=\s*("(?:[^"\\]|\\.)*")/); if (!m) throw new Error('formato');
  return JSON.parse(JSON.parse(m[1])).listing.listing.ads.map(x => {
    const v = x.price && x.price.regularPrice, f = x.photos && x.photos[0];
    return { titulo: x.title, precio: v ? num(v.value) : null, moneda: v && v.currencyCode, url: x.url, img: f && String(f).replace(/;s=\d+x\d+/, ';s=400x300'), vendedor: x.isBusiness ? 'profesional' : 'particular' };
  });
}
function donedeal(h) {
  const j = bloque(h, '__NEXT_DATA__');
  return ((j && j.props.pageProps.ads) || []).map(x => ({ titulo: x.title, precio: x.priceInfo ? num(x.priceInfo.priceInEuro) : null, moneda: 'EUR', url: x.friendlyUrl, img: x.gallery && x.gallery.coverImage && x.gallery.coverImage.small }));
}
function lesanciennes(h) {
  return h.split(/c-content-product-2\s+listing/).slice(1).map(a => {
    const u = a.match(/class="c-info-list"\s+href="([^"]+)"/), t = a.match(/<h3[\s\S]*?<\/h3>/), i = a.match(/<img[^>]*?\ssrc="([^"]+)"/), p = a.match(/class="c-price[^>]*>([^<]*)</);
    return u && t ? { titulo: limpio(t[0]), precio: p ? num(p[1].replace(/&nbsp;|[^\d,]/g, '').replace(',', '.')) : null, moneda: 'EUR', url: u[1], img: i && limpio(i[1]) } : null;
  }).filter(Boolean);
}
function woo(t) {
  return JSON.parse(t).map(x => ({ titulo: limpio(x.name), precio: x.prices ? num(x.prices.price / 10 ** x.prices.currency_minor_unit) : null, moneda: x.prices && x.prices.currency_code, url: x.permalink, img: x.images && x.images[0] && (x.images[0].thumbnail || x.images[0].src), vendedor: 'profesional', ref: x.sku, nota: x.is_in_stock === false ? 'agotado' : '' }));
}

// Tiendas y mercados especializados
const attr = (h, a) => { const m = h.match(new RegExp('\\s' + a + '="([^"]*)"')); return m ? limpio(m[1]) : ''; };
const eu = t => num(String(t || '').replace(/[^\d,.]/g, '').replace(/[.,](?=\d{3}(?:\D|$))/g, '').replace(',', '.'));
function teilemarkt(h) {
  const j = bloque(h, '__NEXT_DATA__');
  return ((j && j.props.pageProps.initialParts) || []).map(x => {
    const i = (x.images || [])[x.primaryImageIndex || 0] || (x.images || [])[0], f = i && i.formats;
    return { titulo: limpio(x.name), precio: num(x.price), moneda: x.currency || 'EUR', url: 'https://klassik-teilemarkt.de/parts/' + x.documentId, img: i && ((f && f.small && f.small.url) || i.url), ref: limpio(x.originalPartNumber || x.manufacturerPartNumber), ctx: limpio(x.compatibility).slice(0, 300), estado: { new: 'nuevo', nos: 'nos', used: 'usado' }[x.condition] || '' };
  });
}
// La dirección de cada producto del club Saab dice para qué modelo es
const SAABS = { 92: 'Saab 92', '93-95-96-tt': 'Saab 93 95 96', '99-90': 'Saab 99 90', '900-79-94': 'Saab 900 classic 1979-1993', '900-9-3-94-03': 'Saab 900 II 1994-2003', '9000-85-98': 'Saab 9000 1985-1998', '9-3-03-14': 'Saab 9-3 2003-2014', '9-5-98-10': 'Saab 9-5 1998-2010' };
function sskr(h) {
  return h.split(/<li[^>]*class="[^"]*product-item/).slice(1).map((a, i) => {
    const c = a.slice(0, 6000), t = attr(' ' + c, 'data-title'), u = c.match(/href="(\/[^"]+)"/), g = c.match(/src="(\/images\/[^"]+)"/);
    return t && u ? { titulo: t, precio: num(attr(' ' + c, 'data-price')), moneda: 'SEK', url: 'https://saabklubben-reservdelar.se' + u[1], img: g && 'https://saabklubben-reservdelar.se' + limpio(g[1]), ref: attr(' ' + c, 'data-artno').replace(/-(BE|SA)$/, ''), ctx: SAABS[u[1].split('/')[1]] || 'Saab', vendedor: 'profesional', estado: /begagnad/i.test(t) ? 'usado' : 'nuevo' } : null;
  }).filter(Boolean);
}
function azp(h, url) {
  return h.replace(/'/g, '"').split('<a href="/products/').slice(1).filter(a => /^[^>]*>\s*<div class="[^"]*product-panel/.test(a)).map(a => {
    const t = a.match(/class="panel-header[^"]*"[^>]*>([\s\S]*?)<\/div>/), p = a.match(/class="panel-footer[^"]*"[^>]*>([\s\S]*?)<\/div>/), i = a.match(/src="(\/image\.php[^"]+)"/);
    return t ? { titulo: limpio(t[1]), precio: p && eu(limpio(p[1]).split('EUR')[0]), moneda: 'EUR', url: 'https://a-zperformance.com/products/' + a.split('"')[0], img: i && 'https://a-zperformance.com' + limpio(i[1]), ctx: /900-classic/.test(url) ? 'Saab 900 classic' : 'Saab', vendedor: 'profesional', estado: 'nuevo' } : null;
  }).filter(Boolean);
}
function eparts(t) {
  return (((JSON.parse(t).resources || {}).results || {}).products || []).map(x => ({ titulo: limpio(x.title), precio: num(x.price), moneda: 'USD', url: new URL(x.url.split('?')[0], 'https://epartsland.com').href, img: x.image, vendedor: 'profesional', estado: 'usado', nota: x.available === false ? 'agotado' : '' }));
}
function weebly(h) {
  return h.split('wsite-com-category-product-wrap').slice(1).map(a => {
    const u = a.match(/href="(\/store\/[^"]+)"/), t = a.match(/category-product-name[^>]*>([\s\S]*?)<\/div>/), i = a.match(/src="(\/uploads\/[^"]+)"/), p = [...a.matchAll(/([\d.,]+)(?:&nbsp;|\s)*GBP/g)].pop();
    return u && t ? { titulo: limpio(t[1]), precio: p && eu(p[1]), moneda: 'GBP', url: 'https://www.classicpartsshack.co.uk' + u[1], img: i && 'https://www.classicpartsshack.co.uk' + limpio(i[1]), vendedor: 'profesional', estado: /new old stock|nos\b/i.test(t[1]) ? 'nos' : '' } : null;
  }).filter(Boolean);
}
function autostock(h) {
  return h.split(/<a class="ProductCard_link[^"]*" href="/).slice(1).map(a => {
    const k = n => { const m = a.match(new RegExp('class="ProductCard_' + n + '__[^"]*"[^>]*>([\\s\\S]*?)</(?:p|h3)>')); return m ? limpio(m[1].replace(/<!--.*?-->/g, '')) : ''; }, i = a.match(/<img src="([^"]+)"/);
    return k('name') ? { titulo: k('name'), precio: eu(k('price')), moneda: 'EUR', url: 'https://www.ricambiautostock.it' + a.split('"')[0], img: i && 'https://www.ricambiautostock.it' + limpio(i[1]).replace('-thumb.', '-catalog.'), ref: k('code'), ctx: k('brand') + ' ' + k('meta'), vendedor: 'profesional', estado: /NOS/.test(k('badges')) ? 'nos' : '' } : null;
  }).filter(Boolean);
}
// eSaabParts: catálogo por modelo, con número original y años. El precio no viene en la página
const ESM = { 1: 'Saab 900 classic', 2: 'Saab 9000', 3: 'Saab 9-5', 4: 'Saab 9-3', 5: 'Saab 9-3', 6: 'Saab 9-5', 10: 'Saab 900 II' };
const ESN = { 1: 'C900', 2: '9000', 3: '9-5OG', 4: '9-3OG', 5: '9-3NG', 6: '9-5NG', 10: '900NG' };
function esaab(h, url) {
  const m = new URL(url).searchParams.get('modelfilter');
  return h.split('<tr').slice(1).map(a => {
    const t = a.match(/class="esp-search-title"[^>]*>([\s\S]*?)<\/span>/), u = a.match(/href="(\/saab\/parts\/([^"]+))"/), i = a.match(/<img src="(\/static\/images\/parts\/[^"]+)"/);
    if (!t || !u) return null;
    const an = [...limpio(a).matchAll(new RegExp(ESN[m] + '\\s+(\\d{4})\\s?[-–]\\s?(\\d{4})', 'g'))].flatMap(x => [+x[1], +x[2]]);
    return { titulo: limpio(t[1]), precio: null, moneda: 'USD', url: 'https://www.esaabparts.com' + u[1], img: i && 'https://www.esaabparts.com' + i[1], ref: u[2], ctx: ESM[m], vendedor: 'profesional', estado: 'nuevo', nota: (an.length ? `Para ${Math.min(...an)}-${Math.max(...an)} según su catálogo. ` : '') + 'Mira precio y stock en su web' };
  }).filter(Boolean);
}
// Ficha de un número: a qué modelos y años corresponde y qué números sustituye
function esaabref(h, url) {
  const t = (h.match(/<title>\s*\[([^\]]+)\]\s*(?:SAAB)?\s*([\s\S]*?)(?: - Saab Parts[^<]*)?<\/title>/i) || []), x = limpio(h.replace(/<(script|style)[\s\S]*?<\/\1>/g, ' '));
  if (!t[1]) return [];
  const f = x.slice(Math.max(0, x.indexOf('Section Model Years'))), va = {};
  if (x.includes('Section Model Years')) for (const m of f.matchAll(/(C900|900NG|9000|9-[2-7][A-Z]*)(?: \(\d+\))?\s+((?:19|20)\d\d)\s?[-–]\s?((?:19|20)\d\d)/g)) { const v = va[m[1]] || [9999, 0]; va[m[1]] = [Math.min(v[0], +m[2]), Math.max(v[1], +m[3])]; }
  const sp = x.match(/Superseded Part Numbers((?:[\s,]+\d{6,8})+)/);
  return [{ titulo: limpio(t[2]), precio: null, moneda: 'USD', url: 'https://www.esaabparts.com/saab/parts/' + t[1], ref: t[1], vale: va, sustituye: sp ? sp[1].match(/\d{6,8}/g) : [] }];
}
function opencart(h) {
  return h.split(/class="[^"]*product-layout[^"]*"/).slice(1).map(a => {
    const t = a.match(/<h4>\s*<a href="([^"?]+)[^"]*"[^>]*>([\s\S]*?)<\/a>/), i = a.match(/<img src="([^"]+)"/), p = a.match(/€\s?([\d.,]+)/);
    return t ? { titulo: limpio(t[2]), precio: p && eu(p[1]), moneda: 'EUR', url: t[1], img: i && encodeURI(limpio(i[1])), ctx: 'Saab', vendedor: 'profesional', estado: 'nuevo' } : null;
  }).filter(Boolean);
}
function fcp(h, url) {
  const [mk, md] = decodeURI(new URL(url).pathname).split('/').filter(Boolean);
  return h.split(/<div class="[^"]*\bhit"/).slice(1).map(a => {
    const c = ' ' + a.slice(0, 5000), t = attr(c, 'data-name'), u = c.match(/href="(\/products\/[^"]+)"/), i = c.match(/<img[^>]*src="(https:\/\/www\.fcpeuro\.com\/public\/assets[^"]+)"/);
    return t && u ? { titulo: t, precio: num(attr(c, 'data-price')), moneda: 'USD', url: 'https://www.fcpeuro.com' + u[1], img: i && limpio(i[1]), ref: '', ctx: mk.replace('-parts', '').replace('~', '-') + ' ' + md.replace(/-/g, ' ').replace(/~/g, '-'), vendedor: 'profesional', estado: 'nuevo', nota: 'mira los años en su web' } : null;
  }).filter(Boolean);
}
const shopify = (d, ctx, estado) => ({ u: q => `https://${d}/search/suggest.json?q=${encodeURIComponent(q)}&resources[type]=product&resources[limit]=10`, f: t => eparts(t).map(x => ({ ...x, url: x.url.replace('https://epartsland.com', 'https://' + d), ctx, estado })) });
// Tiendas hechas con Wix: la lista de productos viene dentro de la página
const wix = ctx => (h, url) => {
  const i = h.indexOf('"productsWithMetaData"'); if (i < 0) throw new Error('formato');
  const a = h.indexOf('{', i); let n = 0, q = false, e = false, k = a;
  for (; k < h.length; k++) { const c = h[k]; if (q) { if (e) e = false; else if (c === '\\') e = true; else if (c === '"') q = false; } else if (c === '"') q = true; else if (c === '{') n++; else if (c === '}' && --n === 0) break; }
  const base = new URL(url).origin;
  return JSON.parse(h.slice(a, k + 1)).list.map(x => {
    const t = limpio(x.name), m = t.match(/^(\d{6,8})(?:-\w+)?\s+(.+)/), f = x.media && x.media[0];
    return { titulo: m ? m[2] : t, ref: m ? m[1] : '', precio: num(x.price), moneda: x.currency || 'GBP', url: base + '/product-page/' + x.urlPart, img: f && f.fullUrl, ctx: ctx(url), vendedor: 'profesional', estado: /used|second hand/i.test([x.ribbon, ...(x.additionalRibbons || []).map(y => y && y.name || y)].join(' ') + t) ? 'usado' : '', nota: x.isInStock ? '' : 'agotado' };
  });
};
const SPS = { '900-classic': 'Saab 900 classic', '900-ng': 'Saab 900 II', 9000: 'Saab 9000', '9-5': 'Saab 9-5', '9-3-og': 'Saab 9-3', '9-3-ss': 'Saab 9-3', '99-1': 'Saab 99' };
const clikeo = marca => (h, url) => h.split('<div class="clk-row">').slice(1).map(a => {
  const t = a.match(/<h2>\s*<a href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/), i = a.match(/<img src="(\/rbm_images[^"]+|\/[^"]+_tbn[^"]+)"/), p = a.match(/liste-produit-prix[\s\S]*?([$€£])?\s*(\d[\d ,.]*)\s*(€|&euro;)?/);
  return t ? { titulo: limpio(t[2]), precio: p && eu(p[2]), moneda: p && p[1] === '$' ? 'USD' : p && p[1] === '£' ? 'GBP' : 'EUR', url: new URL(limpio(t[1]), new URL(url).origin + '/').href, img: i && new URL(i[1], url).href, ctx: marca, vendedor: 'profesional', estado: /\bused\b|occasion/i.test(t[2]) ? 'usado' : '', nota: /class="dispo"/.test(a) ? '' : 'mira si queda' } : null;
}).filter(Boolean);

// ---- Tiendas que añade el usuario: se comprueba robots.txt y se detecta el sistema ----
const dns = require('dns').promises;
const privada = ip => /^(0|10|127|169\.254|192\.168|172\.(1[6-9]|2\d|3[01])|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7]))\./.test(ip) || /^(::1?$|f[cd]|fe[89ab]|::ffff:)/i.test(ip) || +ip.split('.')[0] >= 224;
const UA = 'Mozilla/5.0 (compatible; Txatarpol/1.0; +https://github.com/blacklistapli/txatarpol)';
async function pedir(url, json) {
  for (let i = 0; i < 4; i++) {
    const u = new URL(url);
    if (u.protocol !== 'https:' || u.port || u.username || !/^(?=.{4,100}$)([a-z0-9-]+\.)+[a-z]{2,24}$/.test(u.hostname) || /(^|\.)(localhost|local|internal|lan|home|test)$/.test(u.hostname)) throw new Error('dirección no válida');
    if ((await dns.lookup(u.hostname, { all: true })).some(x => privada(x.address))) throw new Error('dirección no válida');
    const r = await fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(9000), headers: { 'User-Agent': UA, Accept: json ? 'application/json' : 'text/html', ...(json ? { 'X-Requested-With': 'XMLHttpRequest' } : {}) } });
    const l = r.status >= 300 && r.status < 400 && r.headers.get('location');
    if (!l) return { r, url };
    url = new URL(l, url).href;
  }
  throw new Error('demasiadas redirecciones');
}
// Reglas de robots.txt para este programa: gana la regla más larga
const reglas = {};
function permitido(txt, camino) {
  const g = []; let act = null, cab = false;
  for (const l of txt.split(/\r?\n/)) {
    const m = l.replace(/#.*/, '').match(/^\s*([a-z-]+)\s*:\s*(.*?)\s*$/i); if (!m) continue;
    const k = m[1].toLowerCase();
    if (k === 'user-agent') { if (!cab) { act = { a: [], r: [] }; g.push(act); } act.a.push(m[2].toLowerCase()); cab = true; } else { cab = false; if (act && (k === 'allow' || k === 'disallow') && m[2]) act.r.push([k === 'allow', m[2]]); }
  }
  const mio = g.filter(x => x.a.some(a => a.includes('txatarpol'))), rs = (mio.length ? mio : g.filter(x => x.a.includes('*'))).flatMap(x => x.r);
  let mejor = [true, -1];
  for (const [si, p] of rs) { const re = new RegExp('^' + p.replace(/[.+?^{}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\$(?!$)/g, '\\$')); if (re.test(camino) && (p.length > mejor[1] || (p.length === mejor[1] && si))) mejor = [si, p.length]; }
  return mejor[0];
}
const SISTEMAS = {
  shopify: { c: q => `/search/suggest.json?q=${encodeURIComponent(q)}&resources[type]=product&resources[limit]=10`, f: (t, d) => { const j = JSON.parse(t); if (!j.resources) throw new Error('no'); return eparts(t).map(x => ({ ...x, moneda: '', url: x.url.replace('https://epartsland.com', d), estado: '' })); } },
  woo: { c: q => `/wp-json/wc/store/v1/products?per_page=60&search=${encodeURIComponent(q)}`, f: t => { const j = JSON.parse(t); if (!Array.isArray(j)) throw new Error('no'); return woo(t).map((x, i) => ({ ...x, ctx: limpio((j[i].categories || []).map(c => c.name).join(' ')) })); } },
  presta: { c: q => `/index.php?controller=search&s=${encodeURIComponent(q)}`, f: t => { const j = JSON.parse(t); if (!Array.isArray(j.products)) throw new Error('no'); return j.products.map(x => ({ titulo: limpio(x.name), precio: num(x.price_amount), moneda: 'EUR', url: x.url || x.link, img: x.cover && x.cover.bySize && x.cover.bySize.home_default && x.cover.bySize.home_default.url, ref: limpio(x.reference), vendedor: 'profesional' })); } },
};
async function robots(origen) {
  const c = reglas[origen]; if (c && Date.now() - c.f < 36e5) return c.t;
  const { r } = await pedir(origen + '/robots.txt'); let t = '';
  if (r.status === 401 || r.status === 403 || r.status === 429 || r.status >= 500) t = 'User-agent: *\nDisallow: /'; else if (r.ok) { t = await r.text(); if (/^\s*</.test(t)) t = ''; }
  reglas[origen] = { t, f: Date.now() }; return t;
}
async function leerTienda(d, tipo, q) {
  const s = SISTEMAS[tipo], o = 'https://' + d, c = s.c(q);
  if (!permitido(await robots(o), c)) throw Object.assign(new Error('sus normas no permiten leer su buscador'), { norma: 1 });
  const { r, url } = await pedir(o + c, true); if (!r.ok) throw new Error('error ' + r.status);
  if (new URL(url).hostname !== d && !permitido(await robots(new URL(url).origin), new URL(url).pathname + new URL(url).search)) throw Object.assign(new Error('sus normas no permiten leer su buscador'), { norma: 1 });
  return s.f(await r.text(), new URL(url).origin);
}
async function probar(d) {
  let r, url;
  try { ({ r, url } = await pedir('https://' + d + '/')); } catch (e) { return { ok: false, motivo: /válida/.test(e.message) ? e.message : 'no responde' }; }
  if (!r.ok) return { ok: false, motivo: [401, 403, 429, 503].includes(r.status) ? 'bloquea a los programas' : 'error ' + r.status };
  const h = await r.text(), dom = new URL(url).hostname, nombre = limpio((h.match(/property="og:site_name"[^>]*content="([^"]+)"/) || h.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1]).slice(0, 60) || dom, lang = ((h.match(/<html[^>]*\slang="([a-z]{2})/i) || [])[1] || '').toLowerCase();
  const pistas = [/cdn\.shopify|Shopify\.theme/.test(h) && 'shopify', /woocommerce/i.test(h) && 'woo', /prestashop/i.test(h) && 'presta'].filter(Boolean);
  let norma = false;
  for (const t of pistas) { try { const it = await leerTienda(dom, t, { shopify: 'a', woo: '', presta: 'a' }[t]); const mon = t === 'shopify' ? (h.match(/Shopify\.currency\s*=\s*\{"active":"([A-Z]{3})"/) || [])[1] || 'EUR' : ''; return { ok: true, d: dom, tipo: t, nombre, lang, moneda: mon, n: it.length }; } catch (e) { if (e.norma) norma = true; } }
  return { ok: false, d: dom, nombre, lang, motivo: norma ? 'sus normas no permiten leer su buscador' : 'su sistema no se puede leer' };
}
const FCPM = { saab: 'Saab', volvo: 'Volvo', bmw: 'BMW', audi: 'Audi', porsche: 'Porsche', volkswagen: 'Volkswagen', 'mercedes-benz': 'Mercedes~Benz' };
const AZ = 'https://a-zperformance.com/categories/';
const FORD = { fiesta: ['c45/Fiesta_Mk1_Parts', 'c46/Fiesta_Mk2_Parts'], escort: ['c41/a', 'c42/a', 'c43/a', 'c44/a'], capri: ['c34/a', 'c35/a', 'c36/a'], cortina: ['c37/a', 'c38/a', 'c39/a', 'c40/a'], granada: ['c51/a', 'c52/a', 'c53/a'], sierra: ['c55/a'], orion: ['c125/a'], transit: ['c48/a', 'c49/a', 'c50/a'] };

const tienda = d => ({ u: q => `https://${d}/wp-json/wc/store/v1/products?per_page=40&search=${encodeURIComponent(q)}`, f: woo });
const mercado = d => ({ u: q => `https://www.${d}/recommerce/forsale/search?q=${mas(q)}`, f: jsonld });
const PORTALES = {
  dba: mercado('dba.dk'), tori: mercado('tori.fi'),
  guloggratis: { u: q => `https://www.guloggratis.dk/kategori/q-${mas(q)}`, f: jsonld },
  kleinanzeigen: { u: q => `https://www.kleinanzeigen.de/s-autoteile-reifen/${slug(q)}/k0c223`, f: kleinanzeigen },
  marktplaats: { u: q => `https://www.marktplaats.nl/l/auto-onderdelen/q/${mas(q)}/`, f: adevinta('https://www.marktplaats.nl') },
  '2dehands': { u: q => `https://www.2dehands.be/l/auto-onderdelen/q/${mas(q)}/`, f: adevinta('https://www.2dehands.be') },
  subito: { u: q => `https://www.subito.it/annunci-italia/vendita/accessori-auto/?q=${mas(q)}`, f: subito },
  // OLX Polonia permite su API; Portugal y Rumanía solo la página pública
  olxpl: { u: q => `https://www.olx.pl/api/v1/offers/?offset=0&limit=40&query=${encodeURIComponent(q)}`, f: olx },
  olxpt: { u: q => `https://www.olx.pt/ads/q-${slug(q)}/`, f: olxHtml },
  olxro: { u: q => `https://www.olx.ro/oferte/q-${slug(q)}/`, f: olxHtml },
  donedeal: { u: q => `https://www.donedeal.ie/all?words=${mas(q)}`, f: donedeal },
  lesanciennes: { u: q => `https://www.lesanciennes.com/annonces/pieces-voiture/${slug(q)}/`, f: lesanciennes },
  unedesauvee: tienda('www.unedesauvee.com'), garageretro: tienda('www.garageretroricambi.com'), ochoa: tienda('desguacesochoa.com'),
  // Su buscador casa la frase exacta: se le pide la pieza suelta y el modelo, y la app cruza los dos
  martorell: { u: q => [1, 2].map(n => `https://recambiosclasicos.com/wp-json/wc/store/v1/products?per_page=100&page=${n}&search=${encodeURIComponent(q)}`), f: t => woo(t).map(x => ({ ...x, titulo: x.ref && x.titulo.startsWith(x.ref) ? x.titulo.slice(x.ref.length).trim() || x.titulo : x.titulo, ref: '', nota: ['precio sin IVA', x.nota].filter(Boolean).join(', ') })), dia: true },
  teilemarkt: { u: q => `https://klassik-teilemarkt.de/parts/search?q=${mas(q)}`, f: teilemarkt },
  autostock: { u: q => `https://www.ricambiautostock.it/ricambi?q=${mas(q)}`, f: autostock },
  sskr: { u: q => `https://saabklubben-reservdelar.se/search/?q=${mas(q)}`, f: sskr },
  // Catálogo del club Saab: página de un modelo o de una sección suya, con sus subsecciones
  sskrcat: { u: q => /^[\w-]+(\/[\w-]+)*$/.test(q) ? `https://saabklubben-reservdelar.se/${q}/` : [], f: sskr, dia: true, mas: (h, q) => [...new Set([...h.matchAll(/href="\/([\w\/-]+)\/"/g)].map(m => m[1]).filter(x => x.startsWith(q + '/') && x.split('/').length === q.split('/').length + 1))].slice(0, 30) },
  // A-Z Performance no tiene buscador: se leen sus secciones y se filtra en la app
  azp: { u: () => ['saab-900-classic-_-carlsson/saab-900-carlsson-_-airflow-3485', 'saab-900-classic-_-carlsson/saab-900-classic-engine-bay-3516', 'saab-900-classic-_-carlsson/saab-900-classic-engine-components-3488', 'saab-900-classic-_-carlsson/saab-900-classic-ignition-electrical-3487', 'saab-900-classic-_-carlsson/saab-900-classic-powerflex-3486', 'saab-engine-parts/saab-900-classic-3255', 'saab-intercoolers-cooling-heating/saab-900-classic-coolers-124', 'saab-body-parts-3504', 'saab-elektrical-188', 'saab-ignition-14', 'saab-gaskets-bolts-1067', 'saab-oem-brakes-57', 'saab-valves-sensors-76'].map(x => AZ + x + '.html'), f: azp, dia: true },
  esaab: { u: q => { const m = q.match(/^(\d{1,2})\|(.+)$/); return m && ESM[m[1]] ? `https://www.esaabparts.com/search.php?textfilter=${mas(m[2])}&modelfilter=${m[1]}` : []; }, f: esaab, dia: true },
  esaabref: { u: q => /^\d{5,8}$/.test(q) ? `https://www.esaabparts.com/saab/parts/${q}` : [], f: esaabref, dia: true },
  saabclassic: { u: q => `https://saabparts.shop/index.php?route=product/search&limit=100&search=${mas(q)}`, f: opencart },
  partsforsaabs: { u: q => `https://www.partsforsaabs.com/wp-json/wc/store/v1/products?per_page=100&search=${encodeURIComponent(q)}`, f: t => { const j = JSON.parse(t); return woo(t).map((x, i) => ({ ...x, titulo: x.titulo.replace(/[′’']/g, ''), ref: '', ctx: 'Saab ' + limpio((j[i].categories || []).map(c => c.name).join(' ')), estado: 'nuevo' })); } },
  genuinesaab: shopify('shop.genuinesaab.com', 'Saab', 'nuevo'),
  // FCP Euro no deja leer su buscador, pero sí las secciones de cada modelo
  fcp: { u: q => { const [mk, md] = q.toLowerCase().split('|'); return FCPM[mk] && md ? ['Engine', 'Exhaust', 'Exterior-Body', 'Interior-Body', 'Brake', 'Steering', 'Suspension', 'Cooling-System', 'Clutch-and-Flywheel', 'Fuel-System', 'Air-Intake', 'Transmission'].map(c => `https://www.fcpeuro.com/${FCPM[mk]}-parts/${encodeURIComponent(md.replace(/-/g, '~').replace(/\s+/g, '-').replace(/(^|[-~])([a-z])/g, (_, a, b) => a + b.toUpperCase())).replace(/%7E/g, '~')}/${c}/`) : []; }, f: fcp, dia: true },
  // Saab-Spares: cada sección trae todos sus productos, con número, precio y stock
  saabspares: { u: q => SPS[q] ? `https://www.saab-spares.co.uk/${q}?page=30` : [], f: wix(u => SPS[new URL(u).pathname.slice(1)] || 'Saab') },
  rbm: { u: q => `https://www.rbmsaabparts.com/index.phtml?srub=157&lng=EN&SKEYWORD=${mas(q)}`, f: clikeo('Saab') },
  classicsaab: { u: q => `https://classicsaab.co.uk/wp-json/wc/store/v1/products?per_page=60&search=${encodeURIComponent(q)}`, f: t => woo(t).map(x => ({ ...x, ctx: 'Saab', ref: '' })) },
  gtinord: tienda('gtidugrandnord.com'), ramiro: tienda('ramiroclasicos.com'),
  hdrogers: shopify('hdrogers.com', '', 'nos'), maclassic: shopify('www.ma-classic-parts.com', '', ''),
  epartsland: { u: q => `https://epartsland.com/search/suggest.json?q=${encodeURIComponent(q)}&resources[type]=product&resources[limit]=10`, f: eparts },
  partsshack: { u: q => (FORD[Object.keys(FORD).find(k => q.toLowerCase().includes(k))] || []).map(x => `https://www.classicpartsshack.co.uk/store/${x}.html`), f: weebly, dia: true },
};

// eBay: API oficial, opcional. Necesita EBAY_ID y EBAY_SECRET en la configuración de Vercel.
let token = null, caduca = 0;
async function ebay(q, m) {
  if (!process.env.EBAY_ID || !process.env.EBAY_SECRET) throw Object.assign(new Error('eBay sin activar'), { code: 501 });
  if (!token || Date.now() > caduca) {
    const r = await fetch('https://api.ebay.com/identity/v1/oauth2/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', Authorization: 'Basic ' + Buffer.from(process.env.EBAY_ID + ':' + process.env.EBAY_SECRET).toString('base64') }, body: 'grant_type=client_credentials&scope=' + encodeURIComponent('https://api.ebay.com/oauth/api_scope') });
    if (!r.ok) throw new Error('eBay no acepta las claves');
    const j = await r.json(); token = j.access_token; caduca = Date.now() + (j.expires_in - 120) * 1000;
  }
  const r = await fetch('https://api.ebay.com/buy/browse/v1/item_summary/search?limit=40&q=' + encodeURIComponent(q.slice(0, 100)), { headers: { Authorization: 'Bearer ' + token, 'X-EBAY-C-MARKETPLACE-ID': m } });
  if (!r.ok) throw new Error('eBay ha respondido ' + r.status);
  return ((await r.json()).itemSummaries || []).map(x => ({ titulo: x.title, precio: x.price ? num(x.price.value) : null, moneda: x.price && x.price.currency, url: x.itemWebUrl, img: x.image && x.image.imageUrl, pais: x.itemLocation && x.itemLocation.country, vendedor: { INDIVIDUAL: 'particular', BUSINESS: 'profesional' }[x.seller && x.seller.sellerAccountType] || '' }));
}

module.exports = async (req, res) => {
  const u = new URL(req.url, 'http://x'), p = u.searchParams.get('p') || '', q = (u.searchParams.get('q') || '').trim().slice(0, 100);
  const enviar = (c, o) => { res.statusCode = c; res.setHeader('Content-Type', 'application/json; charset=utf-8'); if (c !== 200) res.setHeader('Cache-Control', 'no-store'); res.end(JSON.stringify(o)); };
  if (req.headers['sec-fetch-site'] === 'cross-site') return enviar(403, { error: 'No permitido' });
  if (p === 'hola') return enviar(200, { ok: true, ebay: !!(process.env.EBAY_ID && process.env.EBAY_SECRET) });
  const e = /^ebay-(ES|FR|DE|IT|GB|NL|BE|AT|CH|PL|IE)$/.exec(p);
  if (p === 'probar' || p === 'otra') {
    const d = (u.searchParams.get('d') || '').toLowerCase().trim(), t = u.searchParams.get('t') || '';
    try {
      if (p === 'probar') { res.setHeader('Cache-Control', 'public, s-maxage=86400'); return enviar(200, await probar(d)); }
      if (!q || !Object.hasOwn(SISTEMAS, t)) return enviar(400, { error: 'Faltan datos' });
      const it = await leerTienda(d, t, q); res.setHeader('Cache-Control', 'public, s-maxage=3600, stale-while-revalidate=7200');
      return enviar(200, { items: it.filter(x => x.titulo && /^https:\/\//.test(x.url || '')).slice(0, 60) });
    } catch (x) { return enviar(502, { error: x.norma || /válida/.test(x.message) ? x.message : x.name === 'TimeoutError' ? 'tarda demasiado' : 'no responde o ha cambiado' }); }
  }
  if (!q || !(e || Object.hasOwn(PORTALES, p))) return enviar(400, { error: 'Faltan datos' });
  try {
    let items, secciones, dia = false;
    if (e) items = await ebay(q, 'EBAY_' + e[1]);
    else {
      const s = PORTALES[p], us = [].concat(s.u(q)), bien = [], cola = [...us]; let mal = 0;
      dia = !!s.dia;
      const leer = async () => {
        let d; while ((d = cola.shift())) {
          try {
            const r = await fetch(d, { signal: AbortSignal.timeout(us.length > 1 ? 9000 : 20000), headers: { 'User-Agent': 'Mozilla/5.0 (compatible; Txatarpol/1.0; +https://github.com/blacklistapli/txatarpol)', Accept: 'text/html,application/json', 'Accept-Language': 'en,es;q=0.8' } });
            if (r.status === 404) { bien.push([]); continue; }
            if (!r.ok) { mal = r.status; continue; }
            const h = await r.text(); bien.push(s.f(h, d)); if (s.mas) secciones = s.mas(h, q);
          } catch (x) { if (us.length === 1) throw x; mal = mal || 1; }
        }
      };
      await Promise.all(Array.from({ length: 4 }, leer));
      if (us.length && !bien.length) return enviar(502, { error: [401, 403, 429].includes(mal) ? 'no deja leer ahora' : mal > 1 ? 'error ' + mal : 'no responde' });
      if (mal) dia = false;
      items = bien.flat();
    }
    // La copia guardada media hora evita repetir la misma consulta al portal
    res.setHeader('Cache-Control', dia ? 'public, s-maxage=86400, stale-while-revalidate=86400' : 'public, s-maxage=1800, stale-while-revalidate=3600');
    const ya = new Set();
    enviar(200, { items: items.filter(x => x.titulo && /^https:\/\//.test(x.url || '') && !ya.has(x.url) && ya.add(x.url)).slice(0, dia || p === 'saabspares' ? 700 : 60), secciones });
  } catch (x) {
    enviar(x.code === 501 ? 501 : 502, { error: x.code === 501 ? x.message : x.name === 'TimeoutError' ? 'tarda demasiado' : 'ha cambiado el formato o no responde' });
  }
};
module.exports.PORTALES = PORTALES;
module.exports.permitido = permitido;
module.exports.privada = privada;
