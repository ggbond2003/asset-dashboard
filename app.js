const STORAGE_ASSETS = "asset-manager-assets-v1";
const STORAGE_RATES = "asset-manager-rates-v1";
const STORAGE_PENDING_SYNC = "asset-manager-pending-sync-v1";
const ASSETS_TABLE = "assets";
const supabaseConfig = window.SUPABASE_CONFIG || {};
const cloudConfigured = Boolean(supabaseConfig.url && supabaseConfig.anonKey && window.supabase);
const supabaseClient = cloudConfigured ? window.supabase.createClient(supabaseConfig.url, supabaseConfig.anonKey) : null;

const FALLBACK_RATES = {
  CNY: 1,
  HKD: 0.92,
  USD: 7.2,
  SGD: 5.35,
  source: "备用汇率",
  date: "离线",
};

const CURRENCIES = {
  CNY: { label: "人民币资产", symbol: "¥", short: "人民币", className: "cny", color: "#f0525d" },
  HKD: { label: "港币资产", symbol: "HK$", short: "港币", className: "hkd", color: "#f0a21a" },
  USD: { label: "美金资产", symbol: "$", short: "美元", className: "usd", color: "#4f7fcc" },
  SGD: { label: "新加坡元资产", symbol: "S$", short: "新加坡元", className: "sgd", color: "#16a070" },
};

const TYPE_LABELS = {
  wallet: "支付账户",
  bank: "银行账户",
  stock: "股票账户",
};

const GROUPS = [
  { value: "cny-wallet", label: "人民币资产 / 支付宝、微信", currency: "CNY", type: "wallet" },
  { value: "cny-bank", label: "人民币资产 / 银行卡", currency: "CNY", type: "bank" },
  { value: "hkd-bank", label: "港币资产 / 港币银行账户", currency: "HKD", type: "bank" },
  { value: "hkd-stock", label: "港币资产 / 港股", currency: "HKD", type: "stock" },
  { value: "usd-bank", label: "美金资产 / 美元银行账户", currency: "USD", type: "bank" },
  { value: "usd-stock", label: "美金资产 / 美股", currency: "USD", type: "stock" },
  { value: "sgd-bank", label: "新加坡元资产 / 新加坡银行账户", currency: "SGD", type: "bank" },
];

const state = {
  assets: [],
  rates: { ...FALLBACK_RATES },
  currencyFilter: "ALL",
  typeFilter: "ALL",
  sortBy: "value",
  selectedId: "",
  user: null,
  localHadAssets: false,
  localAssetsSnapshot: [],
  flushingSync: false,
};

const $ = (id) => document.getElementById(id);

function uid() {
  return `asset-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function seedAssets() {
  return [
    { id: uid(), name: "支付宝", group: "cny-wallet", currency: "CNY", type: "wallet", amount: 128450.3, note: "余额宝与账户余额", included: true, visible: true },
    { id: uid(), name: "微信", group: "cny-wallet", currency: "CNY", type: "wallet", amount: 86230.16, note: "零钱通与零钱", included: true, visible: true },
    { id: uid(), name: "招商银行储蓄卡", group: "cny-bank", currency: "CNY", type: "bank", amount: 456230.5, note: "工资卡", included: true, visible: true },
    { id: uid(), name: "中国银行储蓄卡", group: "cny-bank", currency: "CNY", type: "bank", amount: 325440.8, note: "备用金", included: true, visible: true },
    { id: uid(), name: "建设银行储蓄卡", group: "cny-bank", currency: "CNY", type: "bank", amount: 249208.96, note: "定期与活期", included: true, visible: true },
    { id: uid(), name: "中国银行港币账户", group: "hkd-bank", currency: "HKD", type: "bank", amount: 187230.4, note: "港币现金账户", included: true, visible: true },
    { id: uid(), name: "富途港股", group: "hkd-stock", currency: "HKD", type: "stock", amount: 500000, note: "港股持仓市值", included: true, visible: true },
    { id: uid(), name: "美国银行账户", group: "usd-bank", currency: "USD", type: "bank", amount: 25320.5, note: "美元现金", included: true, visible: true },
    { id: uid(), name: "IBKR 美股", group: "usd-stock", currency: "USD", type: "stock", amount: 60000, note: "美股持仓市值", included: true, visible: true },
    { id: uid(), name: "DBS Multiplier", group: "sgd-bank", currency: "SGD", type: "bank", amount: 12300.2, note: "新加坡工资账户", included: true, visible: true },
    { id: uid(), name: "OCBC 360", group: "sgd-bank", currency: "SGD", type: "bank", amount: 6550.1, note: "新加坡储蓄账户", included: true, visible: true },
  ];
}

function load() {
  const storedAssets = localStorage.getItem(STORAGE_ASSETS);
  const storedRates = localStorage.getItem(STORAGE_RATES);
  state.localHadAssets = Boolean(storedAssets);
  state.assets = storedAssets ? JSON.parse(storedAssets) : seedAssets();
  state.localAssetsSnapshot = storedAssets ? JSON.parse(storedAssets) : [];
  state.rates = storedRates ? { ...FALLBACK_RATES, ...JSON.parse(storedRates) } : { ...FALLBACK_RATES };
  state.selectedId = state.assets[0]?.id || "";
  saveAssets();
}

function saveAssets() {
  localStorage.setItem(STORAGE_ASSETS, JSON.stringify(state.assets));
}

function saveRates() {
  localStorage.setItem(STORAGE_RATES, JSON.stringify(state.rates));
}

function readPendingSync() {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_PENDING_SYNC) || "[]");
  } catch (_error) {
    return [];
  }
}

function writePendingSync(queue) {
  localStorage.setItem(STORAGE_PENDING_SYNC, JSON.stringify(queue));
}

function addPendingSync(operation) {
  const targetId = operation.asset?.id || operation.id;
  const queue = readPendingSync().filter((entry) => (entry.asset?.id || entry.id) !== targetId);
  const queued = {
    ...operation,
    operationId: `sync-${Date.now()}-${Math.random().toString(16).slice(2)}`,
    createdAt: new Date().toISOString(),
  };
  writePendingSync([...queue, queued]);
  return queued;
}

function removePendingSync(operationId) {
  writePendingSync(readPendingSync().filter((entry) => entry.operationId !== operationId));
}

function cloudAssetFromDb(row) {
  return {
    id: row.id,
    name: row.name,
    group: row.asset_group,
    currency: row.currency,
    type: row.asset_type,
    amount: Number(row.amount || 0),
    note: row.note || "",
    included: row.included,
    visible: row.visible,
  };
}

function dbAssetFromCloud(asset) {
  return {
    id: asset.id,
    user_id: state.user.id,
    name: asset.name,
    asset_group: asset.group,
    currency: asset.currency,
    asset_type: asset.type,
    amount: asset.amount,
    note: asset.note || "",
    included: asset.included,
    visible: asset.visible,
  };
}

function renderAuth() {
  const card = $("authCard");
  card.classList.toggle("unconfigured", !cloudConfigured);
  card.classList.toggle("logged-in", Boolean(state.user));
  if (!cloudConfigured) {
    $("authStatus").textContent = "未配置 Supabase";
    return;
  }
  $("authStatus").textContent = state.user ? `已登录：${state.user.email}` : "登录后云端保存资产";
}

async function loadCloudAssets(options = {}) {
  if (!supabaseClient || !state.user) return;
  await flushPendingSync();
  const keepSelection = Boolean(options.keepSelection);
  const selectedId = state.selectedId;
  const { data, error } = await supabaseClient
    .from(ASSETS_TABLE)
    .select("*")
    .order("updated_at", { ascending: false });
  if (error) {
    showToast(`读取云端失败：${error.message}`);
    return;
  }
  state.assets = (data || []).map(cloudAssetFromDb);
  state.selectedId = keepSelection && state.assets.some((asset) => asset.id === selectedId) ? selectedId : state.assets[0]?.id || "";
  if (state.assets.length) saveAssets();
  fillForm(state.assets.find((asset) => asset.id === state.selectedId) || null);
  render();
  if (!state.assets.length && state.localHadAssets) showToast("云端暂无数据，可导入本机资产");
}

async function saveAssetToCloud(asset) {
  if (!supabaseClient || !state.user) return;
  const { error } = await supabaseClient.from(ASSETS_TABLE).upsert(dbAssetFromCloud(asset));
  if (error) throw error;
}

async function flushPendingSync() {
  if (!supabaseClient || !state.user || state.flushingSync) return;
  const queue = readPendingSync();
  if (!queue.length) return;
  state.flushingSync = true;
  try {
    for (const operation of queue) {
      if (operation.type === "upsert" && operation.asset) {
        await saveAssetToCloud(operation.asset);
      }
      if (operation.type === "delete" && operation.id) {
        await deleteAssetFromCloud(operation.id);
      }
      removePendingSync(operation.operationId);
    }
    showToast("待同步数据已补传");
  } catch (error) {
    showToast(`仍有数据待同步：${error.message}`);
  } finally {
    state.flushingSync = false;
  }
}

function syncAssetToCloud(asset) {
  if (!supabaseClient || !state.user) return;
  const operation = addPendingSync({ type: "upsert", asset });
  saveAssetToCloud(asset)
    .then(async () => {
      removePendingSync(operation.operationId);
      showToast("云端已同步");
      await loadCloudAssets({ keepSelection: true });
    })
    .catch((error) => showToast(`云端同步失败：${error.message}`));
}

async function deleteAssetFromCloud(id) {
  if (!supabaseClient || !state.user) return;
  const { error } = await supabaseClient.from(ASSETS_TABLE).delete().eq("id", id);
  if (error) throw error;
}

function syncDeleteFromCloud(id) {
  if (!supabaseClient || !state.user) return;
  const operation = addPendingSync({ type: "delete", id });
  deleteAssetFromCloud(id)
    .then(async () => {
      removePendingSync(operation.operationId);
      showToast("云端已同步删除");
      await loadCloudAssets();
    })
    .catch((error) => showToast(`云端删除失败：${error.message}`));
}

async function importLocalAssetsToCloud() {
  const sourceAssets = state.localAssetsSnapshot.length ? state.localAssetsSnapshot : state.assets;
  if (!supabaseClient || !state.user) {
    showToast("请先登录");
    return;
  }
  if (!sourceAssets.length) {
    showToast("当前网站没有本机资产，可用 JSON 导入旧数据");
    return;
  }
  const rows = sourceAssets.map(dbAssetFromCloud);
  const { error } = await supabaseClient.from(ASSETS_TABLE).upsert(rows);
  if (error) {
    showToast(`导入失败：${error.message}`);
    return;
  }
  showToast("本机资产已导入云端");
  await loadCloudAssets();
}

function exportAssetsToJson() {
  const assets = state.localAssetsSnapshot.length ? state.localAssetsSnapshot : state.assets;
  if (!assets.length) {
    showToast("没有可导出的资产");
    return;
  }
  const payload = {
    app: "asset-manager",
    version: 1,
    exportedAt: new Date().toISOString(),
    assets,
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `asset-manager-${new Date().toISOString().slice(0, 10)}.json`;
  link.click();
  URL.revokeObjectURL(url);
  showToast("已导出 JSON");
}

async function importJsonFileToCloud(file) {
  if (!supabaseClient || !state.user) {
    showToast("请先登录");
    return;
  }
  if (!file) return;
  try {
    const text = await file.text();
    const parsed = JSON.parse(text);
    const assets = Array.isArray(parsed) ? parsed : parsed.assets;
    if (!Array.isArray(assets) || !assets.length) throw new Error("JSON 中没有资产数据");
    const cleanAssets = assets.map((asset) => ({
      id: asset.id || uid(),
      name: String(asset.name || "").trim(),
      group: asset.group || asset.asset_group || "cny-bank",
      currency: asset.currency || "CNY",
      type: asset.type || asset.asset_type || "bank",
      amount: Number(asset.amount || 0),
      note: asset.note || "",
      included: asset.included !== false,
      visible: asset.visible !== false,
    })).filter((asset) => asset.name);
    if (!cleanAssets.length) throw new Error("JSON 中没有有效资产");
    const { error } = await supabaseClient.from(ASSETS_TABLE).upsert(cleanAssets.map(dbAssetFromCloud));
    if (error) throw error;
    showToast("JSON 资产已导入云端");
    await loadCloudAssets();
  } catch (error) {
    showToast(`导入失败：${error.message}`);
  } finally {
    $("importJsonFile").value = "";
  }
}

async function initializeCloudAuth() {
  renderAuth();
  if (!supabaseClient) return;
  const { data } = await supabaseClient.auth.getSession();
  state.user = data.session?.user || null;
  renderAuth();
  if (state.user) await loadCloudAssets();
  supabaseClient.auth.onAuthStateChange(async (_event, session) => {
    state.user = session?.user || null;
    renderAuth();
    if (state.user) await loadCloudAssets();
  });
}

function showToast(text) {
  $("toast").textContent = text;
  $("toast").classList.add("show");
  setTimeout(() => $("toast").classList.remove("show"), 1900);
}

function money(amount, currency = "CNY") {
  const symbol = CURRENCIES[currency]?.symbol || "";
  return `${symbol}${Number(amount || 0).toLocaleString("zh-CN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function cnyValue(asset) {
  if (!asset.included) return 0;
  return Number(asset.amount || 0) * Number(state.rates[asset.currency] || FALLBACK_RATES[asset.currency] || 1);
}

function totalCny(assets = state.assets) {
  return assets.reduce((sum, asset) => sum + cnyValue(asset), 0);
}

async function fetchRates() {
  $("rateStatus").textContent = "正在更新";
  try {
    const response = await fetch("https://api.frankfurter.dev/v1/latest?base=CNY&symbols=HKD,USD,SGD", { cache: "no-store" });
    if (!response.ok) throw new Error("rate request failed");
    const data = await response.json();
    state.rates = {
      CNY: 1,
      HKD: 1 / data.rates.HKD,
      USD: 1 / data.rates.USD,
      SGD: 1 / data.rates.SGD,
      source: "Frankfurter",
      date: data.date,
      updatedAt: new Date().toISOString(),
    };
    saveRates();
    showToast("汇率已更新");
  } catch (error) {
    showToast("无法联网更新，已使用缓存汇率");
  }
  render();
}

function rateText() {
  if (state.rates.updatedAt) {
    const date = new Date(state.rates.updatedAt);
    return `更新于 ${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")} ${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
  }
  return state.rates.date === "离线" ? "使用备用汇率" : `汇率日 ${state.rates.date}`;
}

function renderRates() {
  $("rateStatus").textContent = rateText();
  $("sidebarUpdated").textContent = rateText();
  $("rateGrid").innerHTML = ["USD", "HKD", "SGD", "CNY"]
    .map((currency) => `
      <div class="rate-cell">
        <span>${currency}/CNY</span>
        <strong>${Number(state.rates[currency] || 1).toFixed(currency === "CNY" ? 4 : 4)}</strong>
      </div>
    `)
    .join("");
}

function assetsByCurrency(currency) {
  return state.assets.filter((asset) => asset.visible && asset.currency === currency);
}

function renderSummary() {
  const total = totalCny();
  $("netWorth").textContent = money(total, "CNY");
  $("assetDelta").textContent = `按 ${state.rates.source} 最新汇率折合人民币`;
  $("donutTotal").textContent = money(total, "CNY");

  $("currencyGrid").innerHTML = Object.entries(CURRENCIES)
    .map(([code, info]) => {
      const assets = assetsByCurrency(code);
      const raw = assets.filter((asset) => asset.included).reduce((sum, asset) => sum + Number(asset.amount || 0), 0);
      const cny = assets.reduce((sum, asset) => sum + cnyValue(asset), 0);
      const pct = total ? (cny / total) * 100 : 0;
      const bars = [18, 12, 24, 30, 20, 35, 28, 40].map((height) => `<i style="height:${height}px"></i>`).join("");
      return `
        <article class="currency-card ${info.className}" style="color:${info.color}">
          <div class="currency-card-head">
            <div class="currency-icon">${code === "CNY" ? "¥" : code === "HKD" ? "HK" : code === "USD" ? "$" : "S$"}</div>
            <span>${info.label}</span>
          </div>
          <strong>${money(raw, code)}</strong>
          <small>折合 ${money(cny, "CNY")} · ${pct.toFixed(2)}%</small>
          <div class="mini-bars">${bars}</div>
        </article>
      `;
    })
    .join("");
}

function filteredAssets() {
  let assets = state.assets.filter((asset) => asset.visible);
  if (state.currencyFilter !== "ALL") assets = assets.filter((asset) => asset.currency === state.currencyFilter);
  if (state.typeFilter !== "ALL") assets = assets.filter((asset) => asset.type === state.typeFilter);
  return [...assets].sort((a, b) => {
    if (state.sortBy === "name") return a.name.localeCompare(b.name, "zh-CN");
    if (state.sortBy === "currency") return a.currency.localeCompare(b.currency) || cnyValue(b) - cnyValue(a);
    return cnyValue(b) - cnyValue(a);
  });
}

function groupLabel(groupValue) {
  return GROUPS.find((group) => group.value === groupValue)?.label || "其他资产";
}

function renderTable() {
  const assets = filteredAssets();
  const total = totalCny();
  if (!assets.length) {
    $("assetTable").innerHTML = `<div class="empty">没有符合筛选条件的资产。</div>`;
    return;
  }

  const grouped = assets.reduce((map, asset) => {
    if (!map[asset.group]) map[asset.group] = [];
    map[asset.group].push(asset);
    return map;
  }, {});

  const rows = [`<div class="table-row header"><span>资产类别 / 账户</span><span>币种</span><span>资产金额</span><span>实时汇率</span><span>折合人民币</span><span>占比</span><span>操作</span></div>`];
  Object.entries(grouped).forEach(([group, groupAssets]) => {
    const groupCny = groupAssets.reduce((sum, asset) => sum + cnyValue(asset), 0);
    rows.push(`
      <div class="table-row group">
        <span>${groupLabel(group)} (${groupAssets.length})</span>
        <span>${groupAssets[0].currency}</span>
        <span></span>
        <span>${Number(state.rates[groupAssets[0].currency] || 1).toFixed(4)}</span>
        <span>${money(groupCny, "CNY")}</span>
        <span>${total ? ((groupCny / total) * 100).toFixed(2) : "0.00"}%</span>
        <span></span>
      </div>
    `);
    groupAssets.forEach((asset) => {
      const share = total ? (cnyValue(asset) / total) * 100 : 0;
      rows.push(`
        <div class="table-row asset ${asset.id === state.selectedId ? "selected" : ""}" data-id="${asset.id}">
          <div class="account-cell">
            <span class="asset-dot" style="background:${CURRENCIES[asset.currency].color}">${asset.name.slice(0, 1).toUpperCase()}</span>
            <div>
              <strong>${asset.name}</strong>
              <small>${TYPE_LABELS[asset.type]} · ${asset.note || "暂无备注"}</small>
            </div>
          </div>
          <span>${asset.currency}</span>
          <strong>${money(asset.amount, asset.currency)}</strong>
          <span>${Number(state.rates[asset.currency] || 1).toFixed(4)}</span>
          <strong>${money(cnyValue(asset), "CNY")}</strong>
          <div class="share"><span>${share.toFixed(2)}%</span><span class="share-bar"><span style="width:${Math.min(100, share)}%"></span></span></div>
          <div class="row-actions">
            <button data-edit="${asset.id}" aria-label="编辑 ${asset.name}"><svg viewBox="0 0 24 24"><path d="M12 20h9"/><path d="m16.5 3.5 4 4L8 20H4v-4z"/></svg></button>
            <button data-remove="${asset.id}" aria-label="删除 ${asset.name}"><svg viewBox="0 0 24 24"><path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="M6 6l1 15h10l1-15"/></svg></button>
          </div>
        </div>
      `);
    });
  });
  $("assetTable").innerHTML = rows.join("");
}

function renderAllocation() {
  const total = totalCny();
  let acc = 0;
  const stops = Object.keys(CURRENCIES).map((code) => {
    acc += total ? (assetsByCurrency(code).reduce((sum, asset) => sum + cnyValue(asset), 0) / total) * 100 : 0;
    return acc;
  });
  $("donut").style.setProperty("--cny", `${stops[0]}%`);
  $("donut").style.setProperty("--hkd", `${stops[1]}%`);
  $("donut").style.setProperty("--usd", `${stops[2]}%`);
  $("legend").innerHTML = Object.entries(CURRENCIES)
    .map(([code, info]) => {
      const cny = assetsByCurrency(code).reduce((sum, asset) => sum + cnyValue(asset), 0);
      return `<div class="legend-row"><i style="background:${info.color}"></i><span>${info.short}</span><strong>${total ? ((cny / total) * 100).toFixed(2) : "0.00"}%</strong></div>`;
    })
    .join("");
}

function populateGroups() {
  $("assetGroup").innerHTML = GROUPS.map((group) => `<option value="${group.value}">${group.label}</option>`).join("");
}

function fillForm(asset) {
  const target = asset || {
    id: "",
    name: "",
    group: "cny-bank",
    currency: "CNY",
    type: "bank",
    amount: "",
    note: "",
    included: true,
    visible: true,
  };
  $("formTitle").textContent = target.id ? "编辑资产" : "添加资产";
  $("assetId").value = target.id;
  $("assetName").value = target.name;
  $("assetGroup").value = target.group;
  $("currency").value = target.currency;
  $("assetType").value = target.type;
  $("amount").value = target.amount;
  $("amountCurrency").textContent = target.currency;
  $("note").value = target.note || "";
  $("included").checked = target.included;
  $("visible").checked = target.visible;
  $("deleteAsset").style.visibility = target.id ? "visible" : "hidden";
}

function collectForm() {
  return {
    id: $("assetId").value || uid(),
    name: $("assetName").value.trim(),
    group: $("assetGroup").value,
    currency: $("currency").value,
    type: $("assetType").value,
    amount: Number($("amount").value || 0),
    note: $("note").value.trim(),
    included: $("included").checked,
    visible: $("visible").checked,
  };
}

function selectAsset(id) {
  state.selectedId = id;
  fillForm(state.assets.find((asset) => asset.id === id));
  renderTable();
}

function syncGroupFields(groupValue) {
  const group = GROUPS.find((entry) => entry.value === groupValue);
  if (!group) return;
  $("currency").value = group.currency;
  $("assetType").value = group.type;
  $("amountCurrency").textContent = group.currency;
}

function syncGroupFromCurrencyAndType() {
  const match = GROUPS.find((group) => group.currency === $("currency").value && group.type === $("assetType").value);
  if (match) $("assetGroup").value = match.value;
  $("amountCurrency").textContent = $("currency").value;
}

function render() {
  renderRates();
  renderSummary();
  renderTable();
  renderAllocation();
  renderAuth();
}

function setupEvents() {
  $("refreshRates").addEventListener("click", fetchRates);
  $("refreshRatesSide").addEventListener("click", fetchRates);
  $("newAsset").addEventListener("click", () => {
    state.selectedId = "";
    fillForm(null);
    $("assetName").focus();
    renderTable();
  });

  $("loginForm").addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!supabaseClient) {
      showToast("请先配置 Supabase");
      return;
    }
    const email = $("loginEmail").value.trim();
    const password = $("loginPassword").value;
    const { error } = await supabaseClient.auth.signInWithPassword({ email, password });
    if (error) {
      showToast(`登录失败：${error.message}`);
      return;
    }
    showToast("已登录");
  });

  $("signupButton").addEventListener("click", async () => {
    if (!supabaseClient) {
      showToast("请先配置 Supabase");
      return;
    }
    const email = $("loginEmail").value.trim();
    const password = $("loginPassword").value;
    const { error } = await supabaseClient.auth.signUp({ email, password });
    if (error) {
      showToast(`注册失败：${error.message}`);
      return;
    }
    showToast("注册成功，请按邮箱验证设置继续");
  });

  $("logoutButton").addEventListener("click", async () => {
    if (!supabaseClient) return;
    await supabaseClient.auth.signOut();
    state.user = null;
    load();
    fillForm(state.assets[0] || null);
    render();
    showToast("已退出，切回本机数据");
  });

  $("importLocalButton").addEventListener("click", importLocalAssetsToCloud);
  $("exportJsonButton").addEventListener("click", exportAssetsToJson);
  $("importJsonButton").addEventListener("click", () => $("importJsonFile").click());
  $("importJsonFile").addEventListener("change", (event) => importJsonFileToCloud(event.target.files[0]));

  $("assetForm").addEventListener("submit", (event) => {
    event.preventDefault();
    const asset = collectForm();
    const index = state.assets.findIndex((entry) => entry.id === asset.id);
    if (index >= 0) state.assets[index] = asset;
    else state.assets.unshift(asset);
    state.selectedId = asset.id;
    saveAssets();
    render();
    fillForm(asset);
    showToast(state.user ? "已保存，正在同步云端" : "资产已保存到本机");
    syncAssetToCloud(asset);
  });

  $("deleteAsset").addEventListener("click", () => {
    const id = $("assetId").value;
    if (!id) return;
    state.assets = state.assets.filter((asset) => asset.id !== id);
    state.selectedId = state.assets[0]?.id || "";
    saveAssets();
    fillForm(state.assets[0] || null);
    render();
    showToast("资产已删除");
    syncDeleteFromCloud(id);
  });

  $("currencyTabs").addEventListener("click", (event) => {
    const button = event.target.closest("[data-currency]");
    if (!button) return;
    state.currencyFilter = button.dataset.currency;
    document.querySelectorAll(".tab").forEach((tab) => tab.classList.toggle("active", tab === button));
    renderTable();
  });

  $("typeFilter").addEventListener("change", (event) => {
    state.typeFilter = event.target.value;
    renderTable();
  });

  $("sortBy").addEventListener("change", (event) => {
    state.sortBy = event.target.value;
    renderTable();
  });

  $("assetGroup").addEventListener("change", (event) => syncGroupFields(event.target.value));
  $("currency").addEventListener("change", syncGroupFromCurrencyAndType);
  $("assetType").addEventListener("change", syncGroupFromCurrencyAndType);

  $("assetTable").addEventListener("click", (event) => {
    const remove = event.target.closest("[data-remove]");
    if (remove) {
      const id = remove.dataset.remove;
      state.assets = state.assets.filter((asset) => asset.id !== remove.dataset.remove);
      state.selectedId = state.assets[0]?.id || "";
      saveAssets();
      fillForm(state.assets[0] || null);
      render();
      showToast("资产已删除");
      syncDeleteFromCloud(id);
      return;
    }
    const row = event.target.closest("[data-id]");
    const edit = event.target.closest("[data-edit]");
    const id = edit?.dataset.edit || row?.dataset.id;
    if (id) selectAsset(id);
  });
}

load();
populateGroups();
setupEvents();
fillForm(state.assets.find((asset) => asset.id === state.selectedId) || null);
render();
fetchRates();
initializeCloudAuth();
