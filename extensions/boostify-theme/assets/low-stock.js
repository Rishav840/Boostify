(function () {
  // The script tag can appear twice (app embed + section block); only run once per page.
  if (window.__boostifyLS) { window.__boostifyLS(); return; }

  // Same as stockMessage in app/lowstock.ts: the alert for a real stock level, or null.
  // In "no number" mode the page only gets true for low stock (never the count).
  function stockMessage(box, stock) {
    if (stock === true) return { text: box.getAttribute('data-text-message') || '', fill: 0 };
    var threshold = Number(box.getAttribute('data-threshold')) || 10;
    if (stock == null || !(stock > 0) || stock > threshold) return null;
    var fill = Math.max(6, Math.round((stock / threshold) * 100));
    if (box.getAttribute('data-display') === 'text') {
      return { text: box.getAttribute('data-text-message') || '', fill: fill };
    }
    var lastOne = box.getAttribute('data-last-one');
    var tpl = stock === 1 && lastOne ? lastOne : box.getAttribute('data-message') || '';
    return { text: tpl.replace(/\{count\}/g, String(stock)), fill: fill };
  }

  function setup(box) {
    if (box.getAttribute('data-ready')) return;
    box.setAttribute('data-ready', '1');
    var data;
    try { data = JSON.parse(box.querySelector('.boostify-ls__data').textContent); } catch (e) { return; }
    var stock = data.stock || {};
    var current = data.current;
    var textEl = box.querySelector('.boostify-ls__text');
    var fillEl = box.querySelector('.boostify-ls__fill');

    function render() {
      var msg = stockMessage(box, stock[String(current)]);
      box.hidden = !msg || !box.getAttribute('data-placed');
      if (!msg) return;
      textEl.textContent = msg.text; // merchant text goes in as plain text
      if (fillEl) fillEl.style.width = msg.fill + '%';
    }

    box.__sync = function (id) {
      if (!(id in stock) || id === String(current)) return;
      current = id;
      render();
    };
    box.__render = render;
    boxes.push(box);
    watchUrl();
    render();
  }

  // Follow the theme's variant picker: themes put ?variant= in the URL, often without an event.
  // One set of page listeners for all boxes, so re-rendered sections don't pile up timers.
  var boxes = [];
  var watching = false;
  function syncAll() {
    boxes = boxes.filter(function (b) { return document.documentElement.contains(b); });
    var m = window.location.search.match(/[?&]variant=(\d+)/);
    if (!m) return;
    boxes.forEach(function (b) { b.__sync(m[1]); });
  }
  function watchUrl() {
    if (watching) return;
    watching = true;
    window.addEventListener('popstate', syncAll);
    document.addEventListener('change', function () { setTimeout(syncAll, 50); });
    setInterval(syncAll, 700);
  }

  // ---------- placement (same approach as bundle.js) ----------
  function productForm() {
    var skip = 'cart-drawer, .cart-drawer, #CartDrawer, quick-add-modal, [id*="QuickAdd"], .boostify-satc, [role="dialog"]';
    var forms = document.querySelectorAll('product-form, form[action*="/cart/add"]');
    for (var i = 0; i < forms.length; i++) {
      var f = forms[i];
      if (f.closest(skip) || !f.getClientRects().length) continue;
      if (!f.querySelector('[name="add"], [type="submit"], button:not([type])')) continue;
      return f.parentElement && f.parentElement.closest('product-form') || f;
    }
    return null;
  }

  // The main product area: where the form is, not a cart drawer or a recommendations grid
  function productArea(form) {
    return form.closest('product-info, .product__info-container, .product__info-wrapper, .product-single__meta, .product-info, .product, .shopify-section, section') || document;
  }
  function firstVisible(root, selector) {
    var list = root.querySelectorAll(selector);
    for (var i = 0; i < list.length; i++) {
      var el = list[i];
      if (el.closest('cart-drawer, .cart-drawer, product-recommendations, .product-recommendations, .card, [role="dialog"]')) continue;
      if (el.getClientRects().length) return el;
    }
    return null;
  }
  var TITLE = '.product__title, .product-single__title, .product-title, .product__heading, h1';
  var PRICE = '.price__container, .product__price, .product-single__price, [id^="price-template"], [data-product-price], .price';

  // [element, insert before it?] for a position; falls back to below the Add to Cart form
  function anchorFor(position, form) {
    var area = productArea(form);
    if (position === 'after_title') {
      var title = firstVisible(area, TITLE);
      if (title) return [title, false];
    }
    if (position === 'after_price') {
      var price = firstVisible(area, PRICE);
      // the outermost price wrapper, so the alert doesn't land between a price and its "Sale" badge
      if (price) return [price.closest('[id^="price-template"], .price__container, .product__price') || price, false];
    }
    if (position === 'before_form') return [form, true];
    return [form, false];
  }

  function place() {
    var slotted = document.querySelector('.boostify-ls-slot .boostify-ls');
    Array.prototype.forEach.call(document.querySelectorAll('.boostify-ls'), function (box) {
      if (box.getAttribute('data-auto') === '1') {
        // The merchant placed the block with the theme editor: drop the automatic copy
        if (slotted) { box.parentNode && box.parentNode.removeChild(box); return; }
        if (!box.getAttribute('data-placed')) {
          var form = productForm();
          if (!form || !form.parentNode) return;
          var anchor = anchorFor(box.getAttribute('data-position'), form);
          var el = anchor[0];
          if (!el.parentNode) return;
          el.parentNode.insertBefore(box, anchor[1] ? el : el.nextSibling);
        }
      }
      box.setAttribute('data-placed', '1');
      setup(box);
      if (box.__render) box.__render();
    });
  }

  window.__boostifyLS = place;
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', place);
  else place();
  // Theme editor re-renders sections live; pick up newly added blocks.
  document.addEventListener('shopify:section:load', place);
})();
