const ext = globalThis.chrome;

let currentWebBase = 'https://compario-nine.vercel.app';

function renderCarts(res) {
  const box = document.getElementById('food-summary');
  const clearBtn = document.getElementById('clear-carts');
  if (!box) return;

  box.textContent = '';
  const carts = res?.carts || [];
  const comparison = res?.comparison;
  if (res?.webBase) currentWebBase = res.webBase;

  if (carts.length === 0) {
    const p = document.createElement('p');
    p.className = 'muted';
    p.textContent =
      'Open any restaurant or cart on Zomato, Swiggy, or Magicpin to auto-sync live dishes and compare totals.';
    box.appendChild(p);
    if (clearBtn) clearBtn.style.display = 'none';
    return;
  }

  if (clearBtn) clearBtn.style.display = 'block';

  if (comparison?.cheapest && carts.length >= 2) {
    const win = document.createElement('div');
    win.className = 'winner';
    win.textContent =
      comparison.savings > 0
        ? `${comparison.cheapest.platform} saves ₹${comparison.savings} (${comparison.savingsPercent}%)!`
        : `Cheapest: ${comparison.cheapest.platform} at ₹${comparison.cheapest.finalTotal}`;
    box.appendChild(win);
  }

  for (const c of carts) {
    const row = document.createElement('div');
    row.className = 'cartRow';
    const left = document.createElement('span');
    left.textContent = `${c.platform}${c.restaurantName ? ` · ${c.restaurantName}` : ''}`;
    const right = document.createElement('strong');
    right.textContent = `₹${Number(c.finalTotal || c.itemSubtotal || 0).toLocaleString('en-IN')}`;
    row.append(left, right);
    box.appendChild(row);
  }
}

function updateEnvButtons(mode) {
  const prod = document.getElementById('env-prod');
  const local = document.getElementById('env-local');
  if (!prod || !local) return;
  prod.classList.toggle('active', mode !== 'local');
  local.classList.toggle('active', mode === 'local');
}

document.addEventListener('DOMContentLoaded', () => {
  ext.runtime.sendMessage({ type: 'GET_CONFIG' }, (cfg) => {
    if (cfg?.webBase) currentWebBase = cfg.webBase;
    updateEnvButtons(cfg?.mode || 'production');
  });

  ext.runtime.sendMessage({ type: 'GET_FOOD_CARTS' }, (res) => {
    renderCarts(res);
  });

  document.getElementById('open-food')?.addEventListener('click', () => {
    ext.tabs.create({ url: `${currentWebBase}/food` });
  });

  document.getElementById('open-home')?.addEventListener('click', () => {
    ext.tabs.create({ url: currentWebBase });
  });

  document.getElementById('clear-carts')?.addEventListener('click', () => {
    ext.runtime.sendMessage({ type: 'CLEAR_FOOD_CARTS' }, (res) => {
      renderCarts(res);
    });
  });

  document.getElementById('env-prod')?.addEventListener('click', () => {
    ext.runtime.sendMessage({ type: 'SET_ENV_MODE', mode: 'production' }, (cfg) => {
      if (cfg?.webBase) currentWebBase = cfg.webBase;
      updateEnvButtons(cfg?.mode);
    });
  });

  document.getElementById('env-local')?.addEventListener('click', () => {
    ext.runtime.sendMessage({ type: 'SET_ENV_MODE', mode: 'local' }, (cfg) => {
      if (cfg?.webBase) currentWebBase = cfg.webBase;
      updateEnvButtons(cfg?.mode);
    });
  });
});
