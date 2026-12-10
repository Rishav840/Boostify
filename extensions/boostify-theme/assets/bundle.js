(function () {
  // The script tag can appear twice (app embed + section block); only run once per page.
  if (window.__boostifyBD) { window.__boostifyBD(); return; }

  var ROOT = (window.Shopify && window.Shopify.routes && window.Shopify.routes.root) || '/';

  // ---------- money (same as cart-progress.js) ----------
  function formatMoney(cents, format, shopperCurrency) {
    if (shopperCurrency) {
      try {
        return new Intl.NumberFormat(document.documentElement.lang || undefined, { style: 'currency', currency: shopperCurrency }).format(cents / 100);
      } catch (e) { /* unknown currency code: fall back to the store format */ }
    }
    function n(c, decimals, thousands, decimal) {
      var v = (c / 100).toFixed(decimals).split('.');
      var w = v[0].replace(/\B(?=(\d{3})+(?!\d))/g, thousands);
      return v[1] ? w + decimal + v[1] : w;
    }
    // Shown as plain text, so drop any HTML the store's money format carries
    return (format || '{{amount}}').replace(/<[^>]*>/g, '').replace(/\{\{\s*(\w+)\s*\}\}/, function (_, name) {
      switch (name) {
        case 'amount_no_decimals': return n(Math.round(cents / 100) * 100, 0, ',', '.');
        case 'amount_with_comma_separator': return n(cents, 2, '.', ',');
        case 'amount_no_decimals_with_comma_separator': return n(Math.round(cents / 100) * 100, 0, '.', ',');
        case 'amount_with_apostrophe_separator': return n(cents, 2, "'", '.');
        case 'amount_with_space_separator': return n(cents, 2, ' ', ',');
        case 'amount_no_decimals_with_space_separator': return n(Math.round(cents / 100) * 100, 0, ' ', ',');
        default: return n(cents, 2, ',', '.');
      }
    });
  }

  // ---------- after adding: open the theme's cart ----------
  // Dawn and its relatives expose <cart-drawer> with renderContents(); other themes go to /cart.
  function themeDrawer() {
    var d = document.querySelector('cart-drawer');
    return d && typeof d.renderContents === 'function' && typeof d.getSectionsToRender === 'function' ? d : null;
  }

  function refreshCartBubble() {
    fetch(ROOT + '?sections=cart-icon-bubble')
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (data) {
        if (!data || !data['cart-icon-bubble']) return;
        var tmp = document.createElement('div');
        tmp.innerHTML = data['cart-icon-bubble'];
        var fresh = tmp.querySelector('.shopify-section') || tmp;
        var target = document.getElementById('cart-icon-bubble');
        if (target && fresh) target.innerHTML = fresh.innerHTML;
      })
      .catch(function () {});
  }

  // ---------- smart bundles: the product plus Shopify's recommendations ----------
  // Same markup as snippets/boostify-bundle.liquid; product JSON prices are already in the
  // shopper's currency, in cents.
  var SMART_SIZE = 3; // products a smart bundle starts with (more if the minimum is higher)
  var MAX_ITEMS = 6; // most products a customer can build a bundle of
  var MAX_SUGGESTIONS = 8;

  function getJson(url) {
    return fetch(url, { headers: { Accept: 'application/json' } })
      .then(function (r) { return r.ok ? r.json() : null; })
      .catch(function () { return null; });
  }

  function recommendations(productId) {
    var base = ROOT + 'recommendations/products.json?limit=10&product_id=' + productId;
    // Both at once: complementary ones (set up by the merchant) when there are any, else related
    return Promise.all([getJson(base + '&intent=complementary'), getJson(base + '&intent=related')]).then(function (r) {
      if (r[0] && r[0].products && r[0].products.length) return r[0].products;
      return (r[1] && r[1].products) || [];
    });
  }

  function imageUrl(src) {
    if (!src || typeof src !== 'string') return '';
    var u = src.indexOf('//') === 0 ? 'https:' + src : src;
    if (!/^https:\/\//i.test(u)) return '';
    return u + (u.indexOf('?') === -1 ? '?' : '&') + 'width=160';
  }

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }

  function smartItem(p) {
    var variants = (p.variants || []).map(function (v) {
      return {
        id: v.id,
        price: Number(v.price) || 0,
        compare: Number(v.compare_at_price) > Number(v.price) ? Number(v.compare_at_price) : null,
        available: !!v.available,
        image: imageUrl(v.featured_image && v.featured_image.src) || null
      };
    });
    var first = null;
    variants.forEach(function (v) { if (!first && v.available) first = v; });
    var item = el('div', 'boostify-bd__item');
    item.setAttribute('data-product', String(p.id));
    var src = (first && first.image) || imageUrl(p.featured_image);
    var img;
    if (src) {
      img = el('img', 'boostify-bd__img');
      img.src = src;
      img.alt = p.title || '';
      img.width = 64;
      img.height = 64;
      img.loading = 'lazy';
    } else {
      img = el('div', 'boostify-bd__img');
      img.setAttribute('aria-hidden', 'true');
    }
    item.appendChild(img);
    var info = el('div', 'boostify-bd__info');
    var title = el('a', 'boostify-bd__title', p.title || '');
    title.href = p.url || (ROOT + 'products/' + p.handle);
    info.appendChild(title);
    var price = el('div', 'boostify-bd__price');
    price.appendChild(el('span', 'boostify-bd__now'));
    var cmp = el('s', 'boostify-bd__compare');
    cmp.hidden = true;
    price.appendChild(cmp);
    info.appendChild(price);
    if (variants.length > 1) {
      var select = el('select', 'boostify-bd__variant');
      select.setAttribute('aria-label', p.title || '');
      (p.variants || []).forEach(function (v) {
        var o = el('option', null, v.title);
        o.value = String(v.id);
        if (!v.available) o.disabled = true;
        if (first && v.id === first.id) o.selected = true;
        select.appendChild(o);
      });
      info.appendChild(select);
    }
    item.appendChild(info);
    var data = el('script', 'boostify-bd__data', JSON.stringify(variants));
    data.type = 'application/json';
    item.appendChild(data);
    return item;
  }

  function smartMin(box) { return Math.max(2, Math.min(5, Number(box.getAttribute('data-min')) || 2)); }
  // Most products a customer may build a bundle of (the merchant's setting, never below the minimum)
  function smartMax(box) {
    return Math.max(smartMin(box), Math.min(MAX_ITEMS, Number(box.getAttribute('data-max')) || MAX_ITEMS));
  }

  // Resolves true once the box holds a bundle that can reach the minimum. With the builder on, the
  // recommendations that don't fit go in a row of suggestions under the bundle.
  function fillSmart(box) {
    var own = Number(box.getAttribute('data-product-id'));
    var min = smartMin(box);
    var builder = box.getAttribute('data-builder') === '1';
    var start = Math.min(builder ? smartMax(box) : MAX_ITEMS, Math.max(SMART_SIZE, min));
    return recommendations(own).then(function (list) {
      var usable = [];
      list.forEach(function (p) {
        if (!p || p.id === own) return;
        if ((p.variants || []).some(function (v) { return v.available; })) usable.push(p);
      });
      if (usable.length < min - 1) return false;
      var wrap = box.querySelector('.boostify-bd__items');
      usable.slice(0, start - 1).forEach(function (p) { wrap.appendChild(smartItem(p)); });
      if (builder) {
        var more = el('div', 'boostify-bd__more');
        var heading = box.getAttribute('data-more-heading');
        if (heading) more.appendChild(el('p', 'boostify-bd__more-title', heading));
        var row = el('div', 'boostify-bd__more-list');
        usable.slice(start - 1, start - 1 + MAX_SUGGESTIONS).forEach(function (p) { row.appendChild(smartItem(p)); });
        more.appendChild(row);
        box.insertBefore(more, box.querySelector('.boostify-bd__footer'));
      }
      return true;
    });
  }

  function setup(box) {
    if (box.getAttribute('data-ready')) return;
    box.setAttribute('data-ready', '1');
    if (box.getAttribute('data-smart') === '1') {
      fillSmart(box).then(function (ok) {
        if (!ok) { box.parentNode && box.parentNode.removeChild(box); return; }
        box.removeAttribute('data-smart');
        // An automatic box only shows once placed next to the product form
        if (box.getAttribute('data-placed') || box.closest('.boostify-bd-slot')) box.hidden = false;
        build(box);
      });
      return;
    }
    build(box);
  }

  // ---------- one bundle box ----------
  function build(box) {

    var pct = Math.max(0, Math.min(90, Number(box.getAttribute('data-percent')) || 0));
    var format = box.getAttribute('data-money-format') || '{{amount}}';
    var active = window.Shopify && window.Shopify.currency && window.Shopify.currency.active;
    var own = box.getAttribute('data-shop-currency');
    var shopper = active && own && active !== own ? active : null;
    var showCompare = box.getAttribute('data-show-compare') === '1';
    var afterAdd = box.getAttribute('data-after-add') || 'drawer';
    var buttonText = box.getAttribute('data-button-text') || 'Add bundle to cart';
    var addedText = box.getAttribute('data-added-text') || 'Added';
    var soldOutText = box.getAttribute('data-sold-out-text') || 'Sold out';
    var savingsText = box.getAttribute('data-savings-text') || '';
    var checkboxes = box.getAttribute('data-checkboxes') === '1';
    var smart = box.getAttribute('data-bundle') === 'smart';
    var builder = smart && box.getAttribute('data-builder') === '1';
    var minItems = smart ? smartMin(box) : 0;
    var maxItems = builder ? smartMax(box) : MAX_ITEMS;
    var hintText = box.getAttribute('data-hint') || '';
    var fullText = (box.getAttribute('data-full-hint') || '').replace(/\{max\}/g, String(maxItems));
    var ownId = box.getAttribute('data-product-id');
    var showPlus = box.getAttribute('data-show-plus') === '1';
    var list = box.querySelector('.boostify-bd__items');
    var more = box.querySelector('.boostify-bd__more');
    var moreList = more && more.querySelector('.boostify-bd__more-list');
    if (builder) checkboxes = false; // the builder has its own tick boxes (unticking moves a product out)
    function money(c) { return formatMoney(c, format, shopper); }

    function makeItem(node) {
      var variants = [];
      try { variants = JSON.parse(node.querySelector('.boostify-bd__data').textContent); } catch (e) { /* keep empty */ }
      var img = node.querySelector('img.boostify-bd__img');
      return {
        node: node,
        id: node.getAttribute('data-product'),
        variants: variants,
        select: node.querySelector('.boostify-bd__variant'),
        img: img,
        imgSrc: img ? img.getAttribute('src') : '', // shown for variants without their own image
        now: node.querySelector('.boostify-bd__now'),
        compare: node.querySelector('.boostify-bd__compare'),
        inBundle: !node.closest('.boostify-bd__more')
      };
    }
    var items = Array.prototype.map.call(box.querySelectorAll('.boostify-bd__item'), makeItem)
      .filter(function (it) { return it.variants.length; });
    function inBundle() { return items.filter(function (it) { return it.inBundle; }); }

    // A product was deleted or unpublished: a "bundle" of one isn't a bundle
    if (inBundle().length < 2) { box.parentNode && box.parentNode.removeChild(box); return; }

    // Tick boxes: customers can leave products out (fixed markup, the name goes in as text)
    if (checkboxes) {
      items.forEach(function (it) {
        var label = document.createElement('label');
        label.className = 'boostify-bd__tick';
        var input = document.createElement('input');
        input.type = 'checkbox';
        input.className = 'boostify-bd__check';
        input.checked = true;
        var title = it.node.querySelector('.boostify-bd__title');
        input.setAttribute('aria-label', title ? title.textContent : '');
        label.appendChild(input);
        it.node.insertBefore(label, it.node.firstChild);
        it.check = input;
        input.addEventListener('change', function () {
          it.node.classList.toggle('is-off', !input.checked);
          render();
        });
      });
    }
    function picked() { return items.filter(function (it) { return it.inBundle && (!it.check || it.check.checked); }); }

    // Build your own: unticking a product moves it to the suggestions, + Add puts a suggestion in,
    // up to maxItems products (the page's own product always stays)
    function titleOf(it) {
      var t = it.node.querySelector('.boostify-bd__title');
      return t ? t.textContent : '';
    }
    function setToggle(it) {
      if (!it.toggle) return;
      // In the bundle: a ticked box. In the suggestions: a + Add button.
      it.tick.style.display = it.inBundle ? '' : 'none';
      it.tickInput.checked = it.inBundle;
      it.toggle.style.display = it.inBundle ? 'none' : '';
    }
    var fullNote = null;
    var rail = null, prevArrow = null, nextArrow = null;
    var search = null;
    function isFull() { return inBundle().length >= maxItems; }
    function layout() {
      Array.prototype.forEach.call(list.querySelectorAll('.boostify-bd__plus'), function (n) { n.parentNode.removeChild(n); });
      inBundle().forEach(function (it, n) {
        if (showPlus && n > 0) {
          var sign = el('div', 'boostify-bd__plus', '+');
          sign.setAttribute('aria-hidden', 'true');
          list.insertBefore(sign, it.node);
        }
      });
      var suggestions = items.some(function (it) { return !it.inBundle; });
      // With search on, the section stays so customers can always look for more
      if (more) more.hidden = !suggestions && !search;
      if (rail) rail.hidden = !suggestions;
      var full = isFull();
      items.forEach(function (it) { if (it.toggle && !it.inBundle) it.toggle.disabled = full; });
      if (fullNote) fullNote.hidden = !(full && fullText);
      if (search) search.refresh();
      updateArrows();
    }
    function move(it, into) {
      if (into && isFull()) return;
      it.inBundle = into;
      if (into) list.appendChild(it.node);
      else moreList.insertBefore(it.node, moreList.firstChild); // back in view at the start of the row
      setToggle(it);
      layout();
      render();
      // keep keyboard users on a sensible control after the product moves
      (into ? it.tickInput : it.toggle).focus({ preventScroll: true });
    }

    // Tick box in the bundle, + Add in the suggestions (the page's own product stays ticked)
    function addControls(it) {
      var own = it.id === ownId;
      var label = el('label', 'boostify-bd__tick');
      var input = el('input', 'boostify-bd__check');
      input.type = 'checkbox';
      input.checked = true;
      input.setAttribute('aria-label', (own ? '' : 'Keep in bundle: ') + titleOf(it));
      label.appendChild(input);
      it.node.insertBefore(label, it.node.firstChild);
      it.tick = label;
      it.tickInput = input;
      if (own) { input.disabled = true; return; }
      input.addEventListener('change', function () { if (!input.checked) move(it, false); });
      it.toggle = el('button', 'boostify-bd__toggle boostify-bd__toggle--add', '+ Add');
      it.toggle.type = 'button';
      it.toggle.setAttribute('aria-label', 'Add to bundle: ' + titleOf(it));
      it.toggle.addEventListener('click', function () { move(it, true); });
      it.node.appendChild(it.toggle);
      setToggle(it);
    }

    // ‹ › arrows to scroll the suggestions row (it also scrolls by swipe / trackpad)
    function updateArrows() {
      if (!prevArrow) return;
      var max = moreList.scrollWidth - moreList.clientWidth;
      prevArrow.hidden = moreList.scrollLeft <= 2;
      nextArrow.hidden = moreList.scrollLeft >= max - 2;
    }
    function arrow(dir) {
      var b = el('button', 'boostify-bd__arrow boostify-bd__arrow--' + (dir < 0 ? 'prev' : 'next'), dir < 0 ? '‹' : '›');
      b.type = 'button';
      b.setAttribute('aria-label', dir < 0 ? 'Previous products' : 'More products');
      b.addEventListener('click', function () {
        moreList.scrollBy({ left: dir * Math.max(120, moreList.clientWidth * 0.8), behavior: 'smooth' });
      });
      return b;
    }

    // Search the whole store (Shopify's predictive search) and add any product to the bundle
    function productSearch(placeholder) {
      var wrap = el('div', 'boostify-bd__search');
      var input = el('input', 'boostify-bd__search-input');
      input.type = 'search';
      input.placeholder = placeholder;
      input.setAttribute('aria-label', placeholder);
      input.autocomplete = 'off';
      var results = el('div', 'boostify-bd__results');
      results.hidden = true;
      wrap.appendChild(input);
      wrap.appendChild(results);
      var timer = null, seq = 0, rows = [];

      function itemFor(id) {
        for (var i = 0; i < items.length; i++) if (items[i].id === String(id)) return items[i];
        return null;
      }
      function setRow(row) {
        var it = itemFor(row.id);
        if (it && it.inBundle) { row.btn.textContent = 'In bundle ✓'; row.btn.disabled = true; return; }
        if (row.soldOut) { row.btn.textContent = soldOutText; row.btn.disabled = true; return; }
        row.btn.textContent = '+ Add';
        row.btn.disabled = row.busy || isFull();
      }
      function show(list) {
        results.textContent = '';
        rows = [];
        if (!list.length) {
          results.appendChild(el('p', 'boostify-bd__results-empty', 'No products found'));
        }
        list.forEach(function (p) {
          var row = { id: String(p.id), handle: p.handle, busy: false, soldOut: p.available === false };
          var node = el('div', 'boostify-bd__result');
          var src = imageUrl(p.image || (p.featured_image && p.featured_image.url));
          var img;
          if (src) {
            img = el('img', 'boostify-bd__result-img');
            img.src = src;
            img.alt = '';
            img.width = 40;
            img.height = 40;
            img.loading = 'lazy';
          } else {
            img = el('div', 'boostify-bd__result-img');
          }
          node.appendChild(img);
          node.appendChild(el('span', 'boostify-bd__result-title', p.title || ''));
          row.btn = el('button', 'boostify-bd__toggle boostify-bd__toggle--add');
          row.btn.type = 'button';
          row.btn.setAttribute('aria-label', 'Add to bundle: ' + (p.title || ''));
          row.btn.addEventListener('click', function () { addFound(row); });
          node.appendChild(row.btn);
          results.appendChild(node);
          rows.push(row);
          setRow(row);
        });
        results.hidden = false;
      }
      function addFound(row) {
        if (isFull()) return;
        var have = itemFor(row.id);
        if (have) { if (!have.inBundle) move(have, true); return; }
        row.busy = true;
        row.btn.textContent = '…';
        row.btn.disabled = true;
        getJson(ROOT + 'products/' + encodeURIComponent(row.handle) + '.js').then(function (p) {
          row.busy = false;
          if (!p || !(p.variants || []).some(function (v) { return v.available; })) {
            row.soldOut = true;
            setRow(row);
            return;
          }
          if (itemFor(p.id)) { addFound(row); return; } // added meanwhile through another path
          var it = makeItem(smartItem(p));
          if (!it.variants.length) { row.soldOut = true; setRow(row); return; }
          it.inBundle = false;
          moreList.appendChild(it.node);
          items.push(it);
          addControls(it);
          if (it.select) it.select.addEventListener('change', render);
          move(it, true);
          input.value = '';
          results.hidden = true;
          input.focus({ preventScroll: true });
        });
      }
      function find(q) {
        var mine = ++seq;
        var url = ROOT + 'search/suggest.json?q=' + encodeURIComponent(q) +
          '&resources[type]=product&resources[limit]=6&resources[options][unavailable_products]=last';
        getJson(url).then(function (d) {
          if (mine !== seq) return; // a newer search is on its way
          var list = (d && d.resources && d.resources.results && d.resources.results.products) || [];
          show(list.filter(function (p) { return p && p.handle && String(p.id) !== ownId; }));
        });
      }
      input.addEventListener('input', function () {
        clearTimeout(timer);
        var q = input.value.trim();
        if (q.length < 2) { seq++; results.hidden = true; return; }
        timer = setTimeout(function () { find(q); }, 250);
      });
      input.addEventListener('keydown', function (e) {
        if (e.key === 'Escape') { input.value = ''; seq++; results.hidden = true; }
      });
      wrap.refresh = function () { rows.forEach(setRow); };
      return wrap;
    }

    if (builder) {
      box.classList.add('boostify-bd--builder', 'boostify-bd--checks');
      if (more) {
        // title, [search], [full note], ‹ suggestions ›
        var after = more.querySelector('.boostify-bd__more-title');
        var anchor = after ? after.nextSibling : more.firstChild;
        if (box.getAttribute('data-search') === '1') {
          search = productSearch(box.getAttribute('data-search-text') || 'Search for any product');
          more.insertBefore(search, anchor);
        }
        fullNote = el('p', 'boostify-bd__full', fullText);
        fullNote.hidden = true;
        more.insertBefore(fullNote, moreList);
        rail = el('div', 'boostify-bd__rail');
        more.insertBefore(rail, moreList);
        prevArrow = arrow(-1);
        nextArrow = arrow(1);
        rail.appendChild(prevArrow);
        rail.appendChild(moreList);
        rail.appendChild(nextArrow);
        moreList.addEventListener('scroll', updateArrows, { passive: true });
        if (window.ResizeObserver) {
          new ResizeObserver(updateArrows).observe(moreList);
        } else {
          var resizeQueued = false;
          window.addEventListener('resize', function () {
            if (resizeQueued) return;
            resizeQueued = true;
            window.requestAnimationFrame(function () { resizeQueued = false; updateArrows(); });
          });
        }
      }
      items.forEach(addControls);
      layout();
    } else if (smart) {
      layout(); // the "+" signs between the products the script added
    }
    var hint = null;
    if (builder) {
      hint = el('p', 'boostify-bd__hint');
      hint.hidden = true;
      var foot = box.querySelector('.boostify-bd__footer');
      foot.insertBefore(hint, box.querySelector('.boostify-bd__btn'));
    }

    var btn = box.querySelector('.boostify-bd__btn');
    var sum = box.querySelector('.boostify-bd__sum');
    var was = box.querySelector('.boostify-bd__was');
    var badge = box.querySelector('.boostify-bd__badge');
    var error = box.querySelector('.boostify-bd__error');
    var busy = false;

    function chosen(it) {
      var id = it.select ? Number(it.select.value) : null;
      var found = null;
      it.variants.forEach(function (v) { if (v.id === id) found = v; });
      if (found) return found;
      for (var i = 0; i < it.variants.length; i++) if (it.variants[i].available) return it.variants[i];
      return it.variants[0];
    }

    function render() {
      var total = 0, regular = 0, available = true;
      var chosenItems = picked();
      items.forEach(function (it) {
        var v = chosen(it);
        var on = chosenItems.indexOf(it) !== -1;
        if (on) {
          total += v.price;
          regular += v.compare && v.compare > v.price ? v.compare : v.price;
          if (!v.available) available = false;
        }
        it.now.textContent = money(v.price);
        if (it.compare) {
          it.compare.hidden = !v.compare;
          it.compare.textContent = v.compare ? money(v.compare) : '';
        }
        if (it.img) {
          var src = v.image || it.imgSrc;
          if (src && it.img.getAttribute('src') !== src) it.img.src = src;
        }
      });
      // The checkout discount needs the whole bundle (smart bundles: at least the minimum)
      var whole = smart ? chosenItems.length >= minItems : chosenItems.length === inBundle().length;
      var off = whole ? pct : 0;
      if (!chosenItems.length) available = false;
      // Build your own: the bundle can only be added once it has the minimum
      var missing = builder ? Math.max(0, minItems - chosenItems.length) : 0;
      if (missing) available = false;
      if (hint) {
        hint.hidden = !missing;
        hint.textContent = hintText
          .replace(/\{count\}/g, String(missing))
          .replace(/\{percent\}/g, pct + '%')
          .replace(/\{min\}/g, String(minItems));
      }
      var bundlePrice = Math.round(total * (100 - off) / 100);
      sum.textContent = money(bundlePrice);
      var showWas = showCompare && regular > bundlePrice;
      was.hidden = !showWas;
      was.textContent = showWas ? money(regular) : '';
      var saved = total - bundlePrice;
      badge.hidden = !(off > 0 && saved > 0 && savingsText);
      badge.textContent = savingsText.replace(/\{percent\}/g, off + '%').replace(/\{amount\}/g, money(saved));
      if (!busy) {
        btn.disabled = !available;
        btn.textContent = available || !chosenItems.length || missing ? buttonText : soldOutText;
      }
    }

    function done(text) {
      btn.textContent = text;
      setTimeout(function () { busy = false; render(); }, 1800);
    }

    function add() {
      if (busy || !picked().length) return;
      busy = true;
      btn.disabled = true;
      error.hidden = true;
      var drawer = afterAdd === 'drawer' ? themeDrawer() : null;
      // Smart bundles: a fresh tag per add, so the discount function sees which lines came together
      var tag = box.getAttribute('data-bundle');
      if (tag === 'smart') tag = 'smart:' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
      var body = {
        items: picked().map(function (it) {
          return { id: chosen(it).id, quantity: 1, properties: { _boostify_bundle: tag } };
        })
      };
      if (drawer) {
        body.sections = drawer.getSectionsToRender().map(function (s) { return s.id; });
        body.sections_url = window.location.pathname;
      }
      fetch(ROOT + 'cart/add.js', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify(body)
      })
        .then(function (r) { return r.json().then(function (d) { return { ok: r.ok, d: d }; }); })
        .then(function (res) {
          if (!res.ok) {
            error.textContent = (res.d && (res.d.description || res.d.message)) || 'Could not add the bundle';
            error.hidden = false;
            busy = false;
            render();
            return;
          }
          document.dispatchEvent(new CustomEvent('boostify:cart-add', { detail: res.d }));
          if (afterAdd === 'checkout') { window.location.href = ROOT + 'checkout'; return; }
          if (afterAdd === 'cart' || (afterAdd === 'drawer' && !drawer)) { window.location.href = ROOT + 'cart'; return; }
          if (drawer) {
            try { drawer.renderContents(res.d); } catch (e) { window.location.href = ROOT + 'cart'; return; }
          } else {
            refreshCartBubble();
          }
          done(addedText);
        })
        .catch(function () {
          error.textContent = 'Could not add the bundle';
          error.hidden = false;
          busy = false;
          render();
        });
    }

    items.forEach(function (it) { if (it.select) it.select.addEventListener('change', render); });
    btn.addEventListener('click', add);
    render();
  }

  // ---------- placement ----------
  // The app embed's copy goes next to the product form, unless the merchant placed the
  // Boostify Bundle block with the theme editor (then the embed's copy is dropped).
  function productForm() {
    var skip = 'cart-drawer, .cart-drawer, #CartDrawer, quick-add-modal, [id*="QuickAdd"], .boostify-satc, [role="dialog"]';
    var forms = document.querySelectorAll('product-form, form[action*="/cart/add"]');
    for (var i = 0; i < forms.length; i++) {
      var f = forms[i];
      if (f.closest(skip) || !f.getClientRects().length) continue;
      // Dawn's Shop Pay installments form also posts to /cart/add but sits by the price
      if (!f.querySelector('[name="add"], [type="submit"], button:not([type])')) continue;
      // Dawn wraps the form in <product-form>; go to the outermost of the two
      return f.parentElement && f.parentElement.closest('product-form') || f;
    }
    return null;
  }

  function place() {
    var autos = document.querySelectorAll('.boostify-bd[data-auto="1"]');
    var slotted = document.querySelector('.boostify-bd-slot .boostify-bd');
    Array.prototype.forEach.call(autos, function (box) {
      if (slotted) { box.parentNode && box.parentNode.removeChild(box); return; }
      if (box.getAttribute('data-placed')) return;
      var form = productForm();
      if (!form || !form.parentNode) return;
      box.setAttribute('data-placed', '1');
      if (box.getAttribute('data-position') === 'before_form') form.parentNode.insertBefore(box, form);
      else form.parentNode.insertBefore(box, form.nextSibling);
      if (box.getAttribute('data-smart') !== '1') box.hidden = false; // smart: once filled
    });
    Array.prototype.forEach.call(document.querySelectorAll('.boostify-bd'), setup);
  }

  window.__boostifyBD = place;
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', place);
  else place();
  // Theme editor re-renders sections live; pick up newly added blocks.
  document.addEventListener('shopify:section:load', place);
})();
