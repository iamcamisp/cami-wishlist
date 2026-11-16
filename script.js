const fmtMoney = (n, currency) =>
  new Intl.NumberFormat("de-CH", {
    style: "currency", currency,
    minimumFractionDigits: 2, maximumFractionDigits: 2,
  }).format(n);

let FX = { rates: { EUR: 1 } };

function sourcePrice(item) {
  if (Number.isFinite(item.best_price_chf) && item.best_price_chf >= 0) {
    return { amount: item.best_price_chf, currency: "CHF" };
  }
  if (Number.isFinite(item.original_price) && item.original_price >= 0 &&
      typeof item.original_currency === "string") {
    return { amount: item.original_price, currency: item.original_currency.toUpperCase() };
  }
  return null;
}

function priceIn(item, currency) {
  const source = sourcePrice(item);
  if (!source) return null;
  if (source.currency === currency) return source.amount;
  const from = FX.rates[source.currency];
  const to = FX.rates[currency];
  if (!(from > 0) || !(to > 0)) return null;
  return source.amount / from * to;
}

function displayPrice(item, currency) {
  const amount = priceIn(item, currency);
  if (amount === null) return "Price unavailable";
  const approximate = sourcePrice(item).currency !== currency ? "≈ " : "";
  const from = /\bfrom\b/i.test(item.best_store || "") ? "from " : "";
  return from + approximate + fmtMoney(amount, currency);
}

const fmtDate = (iso) => {
  if (!iso) return "";
  const d = new Date(iso);
  return d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
};

let DATA = { items: [] };

async function load() {
  const grid = document.getElementById("grid");
  const meta = document.getElementById("meta");
  try {
    const res = await fetch(`items.json?v=${Date.now()}`);
    if (!res.ok) throw new Error("Could not load wishlist");
    DATA = await res.json();
    try {
      const ratesResponse = await fetch("exchange-rates.json");
      if (!ratesResponse.ok) throw new Error("Could not load exchange rates");
      FX = await ratesResponse.json();
    } catch (error) {
      console.warn(error);
    }
    render();
  } catch (err) {
    grid.innerHTML = `<p class="loading">Could not load list.</p>`;
    console.error(err);
  } finally {
    grid.setAttribute("aria-busy", "false");
  }
  if (DATA.last_updated) {
    const verifiedCount = (DATA.items || []).filter(it => it.last_checked === DATA.last_updated && it.refresh_status !== "unverified").length;
    meta.textContent = `Price check ${fmtDate(DATA.last_updated)}: ${verifiedCount} of ${DATA.items.length} prices verified. Other items retain previous prices.`;
  }
  if (FX.date) {
    meta.append(document.createTextNode(` Converted prices are estimates using ECB rates from ${fmtDate(FX.date)}; checkout prices may vary.`));
  }
}

function sortItems(items, mode, currency = "CHF") {
  const arr = items.slice();
  if (mode === "name") return arr.sort((a, b) => a.name.localeCompare(b.name, "en"));
  if (mode !== "price-asc" && mode !== "price-desc") return arr;
  return arr.sort((a, b) => {
    const aPrice = priceIn(a, currency);
    const bPrice = priceIn(b, currency);
    if (aPrice === null && bPrice === null) return 0;
    if (aPrice === null) return 1;
    if (bPrice === null) return -1;
    return mode === "price-asc" ? aPrice - bPrice : bPrice - aPrice;
  });
}

function render() {
  const grid = document.getElementById("grid");
  const mode = document.getElementById("sort").value;
  const currency = document.getElementById("currency").value;
  const secondaryCurrency = currency === "CHF" ? "EUR" : "CHF";
  const items = sortItems(DATA.items || [], mode, currency);
  if (!items.length) {
    grid.innerHTML = `<p class="loading">No items yet.</p>`;
    return;
  }
  grid.innerHTML = items
    .map((it) => {
      const best = displayPrice(it, currency);
      const secondary = displayPrice(it, secondaryCurrency);
      const store = it.best_store ? `at ${escape(it.best_store)}` : "";
      // Price-searched (non-manual) items link to a Google search of the product;
      // manual items (vouchers, specific shop pages) keep their direct link.
      const url = it.manual && it.best_url
        ? it.best_url
        : `https://www.google.com/search?q=${encodeURIComponent(it.name)}`;
      const image = it.image_url
        ? `<div class="image"><img src="${escapeAttr(it.image_url)}" alt="${escapeAttr(it.name)}" loading="lazy" onerror="this.parentElement.classList.add('broken')"/></div>`
        : `<div class="image broken"></div>`;
      return `
        <article class="card">
          ${image}
          <div class="name">${escape(it.name)}</div>
          <div class="prices">
            <span class="best">${escape(best)}</span>
            <span class="secondary-price">${escape(secondary)}</span>
          </div>
          <div class="store">${store}</div>
          ${it.price_note ? `<div class="secondary-price">${escape(it.price_note)}</div>` : ""}
          ${it.last_checked ? `<div class="secondary-price">Price checked ${escape(fmtDate(it.last_checked))}</div>` : ""}
          <a class="button" href="${escapeAttr(url)}" target="_blank" rel="noopener">View deal →</a>
        </article>
      `;
    })
    .join("");
}

function escape(s) {
  return String(s)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}
function escapeAttr(s) {
  return escape(s);
}

document.getElementById("sort").addEventListener("change", render);
document.getElementById("currency").addEventListener("change", render);
load();
