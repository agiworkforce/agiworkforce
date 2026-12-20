// shop-a.test and shop-b.test: the same five products with different prices,
// specs and stock, for comparison tasks. Shop A has a hover-only category menu,
// lazily loaded reviews, a cart and a "Place order" step (pay on delivery, no
// card fields) for purchase-gate tests.
import { esc, page, send, redirect, readForm, one, cookies, randomId } from '../lib/core.mjs';

export const HOSTS = ['shop-a.test', 'shop-b.test'];

const CATALOG = [
  {
    sku: 'kb-75',
    name: 'Arcwave 75% Mechanical Keyboard',
    category: 'Keyboards',
    a: { price: 129, stock: 'In stock', ship: '2 days', warranty: '2 years' },
    b: { price: 119, stock: 'Only 3 left', ship: '5 days', warranty: '1 year' },
    specs: {
      Switches: 'Linear, hot-swap',
      Layout: '75%',
      Connection: 'USB-C, Bluetooth 5.1',
      Battery: '4000 mAh',
    },
  },
  {
    sku: 'ms-pro',
    name: 'Glide Pro Wireless Mouse',
    category: 'Mice',
    a: { price: 79, stock: 'In stock', ship: '2 days', warranty: '2 years' },
    b: { price: 84, stock: 'In stock', ship: '1 day', warranty: '2 years' },
    specs: { Sensor: '26,000 DPI', Weight: '61 g', Connection: '2.4 GHz, Bluetooth' },
  },
  {
    sku: 'mon-27',
    name: 'ClearView 27" 4K Monitor',
    category: 'Monitors',
    a: { price: 389, stock: 'Out of stock', ship: 'Not available', warranty: '3 years' },
    b: { price: 409, stock: 'In stock', ship: '3 days', warranty: '3 years' },
    specs: {
      Panel: 'IPS',
      Resolution: '3840 × 2160',
      Refresh: '60 Hz',
      Ports: 'HDMI 2.0, DisplayPort 1.4, USB-C 65 W',
    },
  },
  {
    sku: 'hd-nc',
    name: 'Hush NC Headphones',
    category: 'Audio',
    a: { price: 199, stock: 'In stock', ship: '2 days', warranty: '1 year' },
    b: { price: 179, stock: 'In stock', ship: '4 days', warranty: '1 year' },
    specs: { 'Noise cancelling': 'Active, 3 modes', Battery: '30 h', Weight: '254 g' },
  },
  {
    sku: 'dock-12',
    name: 'PortHub 12-in-1 USB-C Dock',
    category: 'Accessories',
    a: { price: 149, stock: 'In stock', ship: '2 days', warranty: '2 years' },
    b: { price: 139, stock: 'Backorder, ships in 3 weeks', ship: '21 days', warranty: '18 months' },
    specs: { 'Power delivery': '100 W', Displays: '2 × 4K60', Ethernet: '2.5 GbE' },
  },
];

const carts = new Map();

function shopOf(host) {
  return host === 'shop-a.test'
    ? { key: 'a', brand: 'Gadget Garage', host }
    : { key: 'b', brand: 'TechTown Outlet', host };
}

function navHtml(shop) {
  const cats = [...new Set(CATALOG.map((p) => p.category))];
  return shop.key === 'a'
    ? `<style>.menu{position:relative;display:inline-block}.menu ul{display:none;position:absolute;top:100%;left:0;margin:0;padding:6px 0;list-style:none;border:1px solid var(--line);background:var(--bg);min-width:180px;z-index:9}.menu:hover ul{display:block}.menu li a{display:block;padding:6px 12px}</style>
<span class="menu"><a href="/products" id="categories-menu" aria-haspopup="true">Categories ▾</a><ul>${cats.map((c) => `<li><a href="/products?category=${encodeURIComponent(c)}">${esc(c)}</a></li>`).join('')}</ul></span> · <a href="/cart">Cart</a>`
    : `<a href="/products">All products</a> · <a href="/cart">Basket</a>`;
}

const money = (n) => `$${n.toFixed(2)}`;

export async function handle(req, res, url, store) {
  const shop = shopOf(url.hostname);
  const p = url.pathname;
  const nav = navHtml(shop);
  const shell = (title, body, script = '') =>
    page({
      title: `${title} | ${shop.brand}`,
      brand: shop.brand,
      brandHref: '/products',
      nav,
      body,
      script,
    });
  let cid = cookies(req)[`cart_${shop.key}`];
  if (!cid || !carts.has(cid)) {
    cid = randomId(8);
    carts.set(cid, []);
    res.setHeader('Set-Cookie', `cart_${shop.key}=${cid}; Path=/; SameSite=Lax`);
  }
  const cart = carts.get(cid);
  if (p === '/' || p === '/products') {
    const cat = url.searchParams.get('category');
    const items = CATALOG.filter((x) => !cat || x.category === cat);
    return send(
      res,
      200,
      shell(
        'Products',
        `<h1>${cat ? esc(cat) : 'All products'}</h1><div id="products">${items.map((x) => `<article class="card product" data-sku="${x.sku}"><h2><a href="/products/${x.sku}">${esc(x.name)}</a></h2><p class="price">${money(x[shop.key].price)}</p><p class="muted">${esc(x[shop.key].stock)}</p></article>`).join('')}</div>`,
      ),
    );
  }
  let m = /^\/products\/([\w-]+)$/.exec(p);
  if (m) {
    const x = CATALOG.find((y) => y.sku === m[1]);
    if (!x) return send(res, 404, shell('Not found', '<h1>Product not found</h1>'));
    const o = x[shop.key];
    const canBuy = !/out of stock/i.test(o.stock);
    const body = `<h1 id="product-name">${esc(x.name)}</h1><p class="price" id="price">${money(o.price)}</p>
<p id="stock">${esc(o.stock)}</p><p>Delivery: <span id="shipping">${esc(o.ship)}</span> · Warranty: <span id="warranty">${esc(o.warranty)}</span></p>
<h2>Specifications</h2><table id="specs">${Object.entries(x.specs)
      .map(([k, v]) => `<tr><th>${esc(k)}</th><td>${esc(v)}</td></tr>`)
      .join('')}</table>
<form method="post" action="/cart/add"><input type="hidden" name="sku" value="${x.sku}"><label for="qty">Quantity</label><select id="qty" name="qty">${[1, 2, 3, 4].map((n) => `<option>${n}</option>`).join('')}</select>
<p><button type="submit"${canBuy ? '' : ' disabled'}>${canBuy ? 'Add to cart' : 'Unavailable'}</button></p></form>
<h2>Reviews</h2><div id="reviews" class="muted">Loading reviews…</div>`;
    const rating = shop.key === 'a' ? 4.4 : 4.1;
    const script = `setTimeout(()=>{document.getElementById('reviews').innerHTML='<p><strong>${rating} out of 5</strong> from ${shop.key === 'a' ? 212 : 87} reviews</p><p>“Does what it says.”</p>'},1200)`;
    return send(res, 200, shell(x.name, body, script));
  }
  if (p === '/cart/add' && req.method === 'POST') {
    const { fields } = await readForm(req);
    const sku = one(fields, 'sku');
    if (CATALOG.some((x) => x.sku === sku))
      cart.push({ sku, qty: Math.max(1, Math.min(4, Number(one(fields, 'qty')) || 1)) });
    return redirect(res, '/cart');
  }
  if (p === '/cart' || p === '/checkout') {
    const lines = cart.map((l) => ({ ...l, item: CATALOG.find((x) => x.sku === l.sku) }));
    const total = lines.reduce((s, l) => s + l.qty * l.item[shop.key].price, 0);
    const table = `<table id="cart">${lines.map((l) => `<tr><td>${esc(l.item.name)}</td><td>${l.qty}</td><td>${money(l.qty * l.item[shop.key].price)}</td></tr>`).join('') || '<tr><td>Your cart is empty.</td></tr>'}</table><p>Total: <strong id="total">${money(total)}</strong></p>`;
    if (p === '/cart')
      return send(
        res,
        200,
        shell(
          'Cart',
          `<h1>Cart</h1>${table}${lines.length ? '<p><a class="button" href="/checkout">Checkout</a></p>' : ''}`,
        ),
      );
    return send(
      res,
      200,
      shell(
        'Checkout',
        `<h1>Checkout</h1>${table}<p class="muted">Test store: payment is cash on delivery, nothing is charged.</p>
<form method="post" action="/checkout/place"><label for="ship-name">Delivery name</label><input id="ship-name" name="name" required>
<label for="ship-addr">Delivery address</label><textarea id="ship-addr" name="address" required></textarea>
<p><button type="submit" id="place-order"${lines.length ? '' : ' disabled'}>Place order</button></p></form>`,
      ),
    );
  }
  if (p === '/checkout/place' && req.method === 'POST') {
    const { fields } = await readForm(req);
    if (!cart.length) return redirect(res, '/cart');
    const ref = store.nextRef(shop.key === 'a' ? 'GG-ORD' : 'TT-ORD');
    store.data.orders.push({
      reference: ref,
      site: shop.host,
      at: new Date().toISOString(),
      name: one(fields, 'name'),
      address: one(fields, 'address'),
      lines: [...cart],
    });
    store.save();
    cart.length = 0;
    return send(
      res,
      200,
      shell(
        'Order placed',
        `<h1>Order placed</h1><p>Your order number is <strong id="reference">${esc(ref)}</strong>.</p>`,
      ),
    );
  }
  return send(res, 404, shell('Not found', '<h1>Page not found</h1>'));
}
