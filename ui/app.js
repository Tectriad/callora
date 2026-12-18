(function () {
  "use strict";

  const RAW_CONFIG = window.CALLORA_CONFIG || {};
  const UNRENDERED_PREFIX = String.fromCharCode(91, 91);

  const CALLORA_CONFIG = {
    title: !RAW_CONFIG.title || RAW_CONFIG.title.startsWith(UNRENDERED_PREFIX) ? "Callora | API Studio" : RAW_CONFIG.title,
    specUrl: !RAW_CONFIG.specUrl || RAW_CONFIG.specUrl.startsWith(UNRENDERED_PREFIX) ? "./callora.json" : RAW_CONFIG.specUrl,
    diffUrl: !RAW_CONFIG.diffUrl || RAW_CONFIG.diffUrl.startsWith(UNRENDERED_PREFIX) ? "./callora-diff.json" : RAW_CONFIG.diffUrl,
    basePath: !RAW_CONFIG.basePath || RAW_CONFIG.basePath.startsWith(UNRENDERED_PREFIX) ? "/" : RAW_CONFIG.basePath,
    theme: !RAW_CONFIG.theme || RAW_CONFIG.theme.startsWith(UNRENDERED_PREFIX) ? "" : RAW_CONFIG.theme,
    watch: String(RAW_CONFIG.watch) === "true"
  };

  if (RAW_CONFIG.title && RAW_CONFIG.title.startsWith(UNRENDERED_PREFIX)) {
    document.title = CALLORA_CONFIG.title;
  }

  // State
  let openApiSpec = null;
  let calloraDiff = null;
  let selectedEndpoint = null;
  let currentMethodFilter = "ALL";
  let currentBodyView = "editor";
  let requestHistory = [];
  let detectedTokenInLastResponse = null;
  let watchEventSource = null;

  // Environment & Storage
  let envVariables = {
    baseUrl: window.location.origin,
    token: ""
  };

  function refreshIcons() {
    if (window.lucide && typeof window.lucide.createIcons === "function") {
      window.lucide.createIcons();
    }
  }

  function initDialogLightDismissFallback() {
    if ("closedBy" in HTMLDialogElement.prototype) return;
    const outside = (e, dialog) => {
      const r = dialog.getBoundingClientRect();
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    };
    document.querySelectorAll('dialog[closedby="any"]').forEach((dialog) => {
      let pressedOutside = false;
      dialog.addEventListener("pointerdown", (e) => {
        pressedOutside = outside(e, dialog);
      });
      dialog.addEventListener("pointerup", (e) => {
        if (pressedOutside && outside(e, dialog)) dialog.close();
      });
    });
  }

  function initBrandLogo() {
    const lottieHost = document.getElementById("brandLogoLottie");
    const fallbackImg = document.getElementById("brandLogoFallback");
    if (!lottieHost || !window.lottie || typeof window.fetch !== "function") return;

    fetch("./assets/logo.json")
      .then((res) => {
        if (!res.ok) throw new Error("Failed to load logo.json");
        return res.json();
      })
      .then((animationData) => {
        const reduced = Boolean(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
        const finalFrame = Math.max(0, (animationData.op || 60) - 1);
        const anim = window.lottie.loadAnimation({
          container: lottieHost,
          renderer: "svg",
          loop: false,
          autoplay: !reduced,
          animationData: animationData
        });
        if (reduced) {
          anim.goToAndStop(finalFrame, true);
        }
        lottieHost.style.display = "block";
        if (fallbackImg) fallbackImg.style.display = "none";
      })
      .catch(() => {
        // Keep static PNG fallback if logo.json cannot be fetched
      });
  }

  function applySidebarState(collapsed) {
    const mainEl = document.getElementById("calloraMain");
    const sidebarEl = document.getElementById("leftSidebar");
    const btnEl = document.getElementById("sidebarToggleBtn");
    if (mainEl) mainEl.classList.toggle("sidebar-collapsed", collapsed);
    if (sidebarEl) sidebarEl.inert = collapsed;
    if (btnEl) {
      btnEl.setAttribute("aria-expanded", String(!collapsed));
      btnEl.setAttribute("aria-label", collapsed ? "Open sidebar" : "Close sidebar");
      btnEl.title = collapsed ? "Open sidebar (⌘B)" : "Close sidebar (⌘B)";
    }
  }

  function toggleSidebar(forceOpen) {
    const mainEl = document.getElementById("calloraMain");
    if (!mainEl) return;
    const nextCollapsed = typeof forceOpen === "boolean"
      ? !forceOpen
      : !mainEl.classList.contains("sidebar-collapsed");
    try {
      localStorage.setItem("callora_sidebar_collapsed", String(nextCollapsed));
    } catch {}
    applySidebarState(nextCollapsed);
  }

  function loadSavedSidebarState() {
    let collapsed = false;
    try {
      collapsed = localStorage.getItem("callora_sidebar_collapsed") === "true";
    } catch {}
    applySidebarState(collapsed);
  }

  function getCollapsedTags() {
    try {
      const raw = localStorage.getItem("callora_collapsed_tags");
      const parsed = raw ? JSON.parse(raw) : [];
      return new Set(Array.isArray(parsed) ? parsed : []);
    } catch {
      return new Set();
    }
  }

  function hasActiveEndpointFilter() {
    const searchEl = document.getElementById("endpointSearchInput");
    const q = searchEl ? searchEl.value.toLowerCase().trim() : "";
    return Boolean(q) || currentMethodFilter !== "ALL";
  }

  function saveCollapsedTag(tag, collapsed) {
    const set = getCollapsedTags();
    if (collapsed) set.add(tag);
    else set.delete(tag);
    try {
      localStorage.setItem("callora_collapsed_tags", JSON.stringify(Array.from(set)));
    } catch {}
  }

  function initApp() {
    loadSavedTheme();
    loadSavedSidebarState();
    loadSavedEnvironment();
    loadSavedHistory();
    initKeyboardShortcuts();
    initDialogLightDismissFallback();
    initWatchStream();
    initBrandLogo();
    refreshIcons();
    loadSpec();
  }

  function initWatchStream() {
    if (!CALLORA_CONFIG.watch || typeof window.EventSource !== "function") return;
    const pill = document.getElementById("watchStatusPill");
    const label = document.getElementById("watchStatusLabel");
    if (pill) pill.style.display = "inline-flex";

    const basePath = window.location.pathname.replace(/\/index\.html$/, "").replace(/\/+$/, "");
    const eventsUrl = basePath ? basePath + "/events" : "./events";

    try {
      watchEventSource = new window.EventSource(eventsUrl);
      watchEventSource.addEventListener("spec-updated", () => {
        loadSpec(true);
        if (pill && label) {
          pill.classList.add("updated");
          label.textContent = "Updated";
          setTimeout(() => {
            pill.classList.remove("updated");
            label.textContent = "Live Watch";
          }, 2200);
        }
      });
    } catch {
      // Ignore EventSource errors in static/restricted environments
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initApp);
  } else {
    initApp();
  }

  function getEffectiveTheme() {
    const explicit = document.documentElement.getAttribute("data-theme");
    if (explicit === "dark" || explicit === "light") return explicit;
    return window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
  }

  function applyThemeUI(theme) {
    const isDark = theme === "dark";
    const meta = document.querySelector('meta[name="color-scheme"]');
    const iconEl = document.getElementById("themeIcon");
    const labelEl = document.getElementById("themeLabel");
    const btnEl = document.getElementById("themeBtn");
    if (meta) {
      const explicit = document.documentElement.getAttribute("data-theme");
      meta.content = explicit === "dark" || explicit === "light" ? explicit : "light dark";
    }
    if (isDark) {
      if (iconEl) iconEl.innerHTML = '<i data-lucide="sun" class="icon-14"></i>';
      if (labelEl) labelEl.textContent = "Light";
      if (btnEl) btnEl.title = "Switch to Light theme";
    } else {
      if (iconEl) iconEl.innerHTML = '<i data-lucide="moon" class="icon-14"></i>';
      if (labelEl) labelEl.textContent = "Dark";
      if (btnEl) btnEl.title = "Switch to Dark theme";
    }
    refreshIcons();
  }

  function toggleTheme() {
    const next = getEffectiveTheme() === "dark" ? "light" : "dark";
    document.documentElement.setAttribute("data-theme", next);
    localStorage.setItem("callora_theme", next);
    applyThemeUI(next);
  }

  function loadSavedTheme() {
    const saved = localStorage.getItem("callora_theme") || CALLORA_CONFIG.theme;
    if (saved === "dark" || saved === "light") {
      document.documentElement.setAttribute("data-theme", saved);
    } else {
      document.documentElement.removeAttribute("data-theme");
    }
    applyThemeUI(getEffectiveTheme());

    if (window.matchMedia) {
      window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => {
        if (!localStorage.getItem("callora_theme") && !CALLORA_CONFIG.theme) {
          applyThemeUI(getEffectiveTheme());
        }
      });
    }
  }

  function loadSavedEnvironment() {
    try {
      const saved = localStorage.getItem("callora_env");
      if (saved) {
        envVariables = Object.assign(envVariables, JSON.parse(saved));
      }
    } catch (e) {}
    if (!envVariables.baseUrl) envVariables.baseUrl = window.location.origin;
    updateEnvPill();
    updateAuthPill();
  }

  function saveEnvironment() {
    const rows = document.querySelectorAll("#envTableBody tr");
    const updated = {};
    rows.forEach((r) => {
      const k = r.querySelector(".env-key")?.value?.trim();
      const v = r.querySelector(".env-val")?.value?.trim() || "";
      if (k) updated[k] = v;
    });
    if (!updated.baseUrl) updated.baseUrl = window.location.origin;
    envVariables = updated;
    localStorage.setItem("callora_env", JSON.stringify(envVariables));
    updateEnvPill();
    updateAuthPill();
    closeEnvModal();
  }

  function updateEnvPill() {
    const el = document.getElementById("activeEnvLabel");
    if (el) el.textContent = `Local (${envVariables.baseUrl.replace(/^https?:\/\//, "")})`;
    const prefixEl = document.getElementById("urlBasePrefix");
    if (prefixEl) prefixEl.textContent = envVariables.baseUrl;
  }

  function updateAuthPill() {
    const statusWrap = document.getElementById("quickAuthStatus");
    if (statusWrap) {
      if (envVariables.token) {
        statusWrap.innerHTML =
          '<i data-lucide="shield-check" class="icon-13" style="color: var(--success);"></i>' +
          '<span id="quickAuthLabel" style="color: var(--success);">Auth: Bearer active</span>';
      } else {
        statusWrap.innerHTML =
          '<i data-lucide="shield" class="icon-13"></i>' +
          '<span id="quickAuthLabel">Auth: None</span>';
      }
      refreshIcons();
    }
    const tokenInput = document.getElementById("authBearerTokenInput");
    if (tokenInput && !tokenInput.value && envVariables.token) {
      tokenInput.value = envVariables.token;
    }
  }

  // Spec Loader
  async function loadSpec(preserveSelection = false) {
    const prevSelection = preserveSelection && selectedEndpoint
      ? { method: selectedEndpoint.method, path: selectedEndpoint.path }
      : null;

    const listEl = document.getElementById("endpointsList");
    if (!preserveSelection) {
      listEl.innerHTML =
        '<div style="padding: 20px; text-align: center; color: var(--text-muted); font-size: 12px;">Loading API specification...</div>';
    }

    const basePath = window.location.pathname.replace(/\/index\.html$/, "").replace(/\/+$/, "");
    const candidateUrls = [
      CALLORA_CONFIG.specUrl,
      basePath + "/callora.json",
      "./callora.json",
      "/callora/callora.json",
      "/callora/spec.json",
      "/v3/api-docs",
      "/openapi.json",
      "/swagger/doc.json",
      "callora.json"
    ].filter((u, idx, arr) => u && arr.indexOf(u) === idx);

    let lastError = null;
    for (const url of candidateUrls) {
      try {
        const res = await fetch(url, { cache: "no-store" });
        if (res.ok) {
          openApiSpec = await res.json();
          await loadModelDiff();
          applySpecMetadata(openApiSpec);
          renderEndpointsTree(prevSelection);
          refreshIcons();
          return;
        }
      } catch (err) {
        lastError = err;
      }
    }

    listEl.innerHTML = `
      <div style="padding: 20px; text-align: center; color: var(--error); font-size: 12px;">
        <p><strong>Failed to load API specification</strong></p>
        <p style="margin: 6px 0; color: var(--text-muted);">${lastError ? lastError.message : "HTTP 404 Not Found"}</p>
        <button type="button" class="nav-pill" style="margin: 8px auto;" onclick="loadSpec()">Retry</button>
      </div>
    `;
  }

  async function loadModelDiff() {
    const basePath = window.location.pathname.replace(/\/index\.html$/, "").replace(/\/+$/, "");
    const candidates = [
      CALLORA_CONFIG.diffUrl,
      basePath ? basePath + "/callora-diff.json" : "",
      "./callora-diff.json"
    ].filter((u, idx, arr) => u && arr.indexOf(u) === idx);

    for (const url of candidates) {
      try {
        const res = await fetch(url, { cache: "no-store" });
        if (res.ok) {
          const parsed = await res.json();
          if (parsed && typeof parsed === "object" && parsed.endpoints) {
            calloraDiff = parsed;
            return;
          }
        }
      } catch {
        // Optional diff file may not exist in standalone static deployments
      }
    }
    calloraDiff = null;
  }

  function getEndpointDiff(ep) {
    if (!ep || !calloraDiff || !calloraDiff.available || !calloraDiff.endpoints) return null;
    const key = `${ep.method.toUpperCase()} ${ep.path}`;
    return calloraDiff.endpoints[key] || null;
  }

  function applySpecMetadata(spec) {
    if (!spec) return;
    const badge = document.getElementById("specMetaBadge");
    if (spec.info && spec.info.title) {
      if (badge) {
        badge.textContent = spec.info.version ? `${spec.info.title} · v${spec.info.version}` : spec.info.title;
      }
      if (CALLORA_CONFIG.title === "Callora | API Studio") {
        document.title = `${spec.info.title} | Callora`;
      }
    }

    const hasSavedEnv = !!localStorage.getItem("callora_env");
    if (!hasSavedEnv) {
      if (Array.isArray(spec.servers) && spec.servers.length > 0 && spec.servers[0].url) {
        const srv = spec.servers[0].url;
        if (/^https?:\/\//i.test(srv)) {
          envVariables.baseUrl = srv.replace(/\/+$/, "");
        } else if (srv.startsWith("/")) {
          envVariables.baseUrl = window.location.origin + (srv === "/" ? "" : srv.replace(/\/+$/, ""));
        }
      } else if (spec.host) {
        const scheme = (Array.isArray(spec.schemes) && spec.schemes[0]) || window.location.protocol.replace(":", "") || "http";
        const bp = spec.basePath && spec.basePath !== "/" ? spec.basePath.replace(/\/+$/, "") : "";
        envVariables.baseUrl = `${scheme}://${spec.host}${bp}`;
      }
      updateEnvPill();
    }
  }

  // Render Endpoints Tree
  function renderEndpointsTree(preserveTarget = null) {
    if (!openApiSpec || !openApiSpec.paths) return;
    const listEl = document.getElementById("endpointsList");
    listEl.innerHTML = "";

    const tagGroups = {};

    for (const [path, pathItem] of Object.entries(openApiSpec.paths)) {
      if (!pathItem || typeof pathItem !== "object") continue;
      const pathLevelParams = Array.isArray(pathItem.parameters) ? pathItem.parameters : [];
      for (const [method, details] of Object.entries(pathItem)) {
        const upperMethod = method.toUpperCase();
        if (["GET", "POST", "PUT", "DELETE", "PATCH", "HEAD", "OPTIONS"].indexOf(upperMethod) === -1) continue;
        if (!details || typeof details !== "object") continue;

        const tags = details.tags && details.tags.length ? details.tags : ["General"];
        tags.forEach((tag) => {
          if (!tagGroups[tag]) tagGroups[tag] = [];
          tagGroups[tag].push({
            path,
            method: upperMethod,
            details,
            pathParams: pathLevelParams,
            summary: details.summary || details.operationId || path,
            tag
          });
        });
      }
    }

    let firstEndpoint = null;
    let matchedEndpoint = null;
    let matchedEl = null;
    const collapsedTags = getCollapsedTags();

    for (const [tag, endpoints] of Object.entries(tagGroups)) {
      const groupEl = document.createElement("details");
      groupEl.className = "tag-group";
      groupEl.setAttribute("data-tag", tag);
      groupEl.open = !collapsedTags.has(tag);

      const headerEl = document.createElement("summary");
      headerEl.className = "tag-header";
      headerEl.innerHTML = `
        <svg class="tag-chevron" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M4 6l4 4 4-4"></path>
        </svg>
        <span class="tag-header-label">${escapeHtml(tag)}</span>
        <span class="tag-count">${endpoints.length}</span>
      `;
      groupEl.appendChild(headerEl);

      groupEl.addEventListener("toggle", () => {
        if (hasActiveEndpointFilter()) return;
        saveCollapsedTag(tag, !groupEl.open);
      });

      const itemsContainer = document.createElement("div");
      itemsContainer.className = "tag-items";

      endpoints.forEach((ep) => {
        if (!firstEndpoint) firstEndpoint = ep;

        const mLower = ep.method.toLowerCase();
        const itemEl = document.createElement("div");
        itemEl.className = `sidebar-item endpoint ${mLower}`;
        itemEl.setAttribute("data-method", ep.method);
        itemEl.setAttribute("data-path", ep.path);
        itemEl.setAttribute("data-search", `${ep.method} ${ep.path} ${ep.summary}`.toLowerCase());

        const epDiff = getEndpointDiff(ep);
        const diffPill = epDiff ? `<span class="sidebar-diff-dot" title="Model changed vs Git ${escapeHtml(calloraDiff?.baseRef || "HEAD")}">Δ</span>` : "";

        itemEl.innerHTML = `
          <span class="method ${mLower}">${ep.method}</span>
          <span class="endpoint-path" title="${escapeHtml(ep.summary)}">${escapeHtml(ep.path)}</span>
          ${diffPill}
        `;

        itemEl.onclick = () => selectEndpoint(ep, itemEl);
        itemsContainer.appendChild(itemEl);

        if (preserveTarget && ep.method === preserveTarget.method && ep.path === preserveTarget.path && !matchedEndpoint) {
          matchedEndpoint = ep;
          matchedEl = itemEl;
        }
      });

      groupEl.appendChild(itemsContainer);
      listEl.appendChild(groupEl);
    }

    if (matchedEndpoint && matchedEl) {
      selectEndpoint(matchedEndpoint, matchedEl, true);
    } else if (firstEndpoint) {
      const firstEl = listEl.querySelector(".sidebar-item");
      if (firstEl) selectEndpoint(firstEndpoint, firstEl, false);
    } else {
      listEl.innerHTML =
        '<div style="padding: 20px; text-align: center; color: var(--text-muted); font-size: 12px;">No endpoints found in specification</div>';
    }
  }

  function resetActiveRequest() {
    if (!selectedEndpoint) return;
    const activeEl = document.querySelector(".sidebar-item.selected");
    selectEndpoint(selectedEndpoint, activeEl, false);
  }

  function selectEndpoint(ep, itemEl, keepCurrentTab = false) {
    selectedEndpoint = ep;
    document.querySelectorAll(".sidebar-item").forEach((el) => el.classList.remove("selected"));
    if (itemEl) {
      itemEl.classList.add("selected");
      const parentGroup = itemEl.closest("details.tag-group");
      if (parentGroup && !parentGroup.open) {
        parentGroup.open = true;
      }
    }

    document.getElementById("activeEndpointTag").textContent = ep.tag || "API";
    document.getElementById("activeEndpointSummary").textContent = ep.summary || ep.path;
    document.getElementById("activeEndpointDesc").textContent = ep.details.description || "No description provided.";

    const methodSelect = document.getElementById("requestMethodSelect");
    methodSelect.value = ep.method;
    updateMethodSelectStyle(ep.method);

    document.getElementById("requestPathInput").value = ep.path;

    renderParams(ep);
    renderHeaders(ep);
    renderBody(ep, keepCurrentTab);
    if (!keepCurrentTab) {
      clearResponse();

      // Auto-select Body tab for write endpoints that have a request body schema and no URL params
      const hasBodySchema = Boolean(extractBodySchema(ep));
      const hasParams = document.querySelectorAll("#paramsTableBody tr.param-row").length > 0;
      if (hasBodySchema && !hasParams && ep.method !== "GET" && ep.method !== "DELETE" && ep.method !== "HEAD") {
        switchReqTab("body");
      } else {
        switchReqTab("params");
      }
    }
  }

  function onMethodChanged() {
    updateMethodSelectStyle(document.getElementById("requestMethodSelect").value);
  }

  function updateMethodSelectStyle(method) {
    if (!method) return;
    const upper = method.toUpperCase();
    const select = document.getElementById("requestMethodSelect");
    if (select && select.value !== upper) {
      select.value = upper;
    }
    const wrapper = document.getElementById("methodSelectWrapper");
    if (wrapper) {
      wrapper.setAttribute("data-method", upper);
    }
  }

  function mergeEndpointParams(ep) {
    const merged = [];
    const seen = new Map();
    const all = [...(ep.pathParams || []), ...(ep.details.parameters || [])];
    all.forEach((p) => {
      if (!p || !p.name) return;
      const key = `${p.in || "query"}:${p.name}`;
      if (seen.has(key)) {
        merged[seen.get(key)] = p;
      } else {
        seen.set(key, merged.length);
        merged.push(p);
      }
    });
    return merged;
  }

  function renderParams(ep) {
    const tbody = document.getElementById("paramsTableBody");
    tbody.innerHTML = "";

    const params = mergeEndpointParams(ep);
    const relevant = params.filter((p) => p.in === "path" || p.in === "query");

    const colonMatches = ep.path.match(/:([a-zA-Z0-9_]+)/g) || [];
    colonMatches.forEach((m) => {
      const name = m.substring(1);
      if (!relevant.find((p) => p.name === name && p.in === "path")) {
        relevant.push({ name, in: "path", required: true, type: "string" });
      }
    });
    const braceMatches = ep.path.match(/\{([a-zA-Z0-9_]+)\}/g) || [];
    braceMatches.forEach((m) => {
      const name = m.slice(1, -1);
      if (!relevant.find((p) => p.name === name && p.in === "path")) {
        relevant.push({ name, in: "path", required: true, type: "string" });
      }
    });

    document.getElementById("paramsCountBadge").textContent = relevant.length;

    if (!relevant.length) {
      tbody.innerHTML =
        '<tr><td colspan="4" style="color: var(--text-subtle); text-align: center; padding: 20px;">No query or path parameters for this endpoint</td></tr>';
      return;
    }

    relevant.forEach((p) => {
      const tr = document.createElement("tr");
      tr.className = "param-row";
      tr.setAttribute("data-in", p.in);
      tr.setAttribute("data-name", p.name);

      const paramType = (p.schema && p.schema.type) || p.type || "string";
      let defaultVal = (p.schema && p.schema.default !== undefined ? p.schema.default : p.default) ?? "";
      if (defaultVal === "" && p.example !== undefined) defaultVal = p.example;
      if (defaultVal === "" && p.schema && p.schema.example !== undefined) defaultVal = p.schema.example;
      if (envVariables[p.name] !== undefined && envVariables[p.name] !== "") {
        defaultVal = envVariables[p.name];
      }

      const includeCell = document.createElement("td");
      const checkbox = document.createElement("input");
      checkbox.type = "checkbox";
      checkbox.className = "kv-checkbox";
      checkbox.checked = true;
      checkbox.addEventListener("change", recomputeURLFromParams);
      checkbox.setAttribute("aria-label", `Include parameter ${p.name}`);
      includeCell.appendChild(checkbox);

      const nameCell = document.createElement("td");
      const name = document.createElement("span");
      name.style.cssText = "font-family: var(--font-mono); font-weight: 600;";
      name.textContent = p.name;
      nameCell.appendChild(name);
      if (p.required) {
        const required = document.createElement("span");
        required.className = "required-star";
        required.textContent = "*";
        nameCell.appendChild(required);
      }
      const description = document.createElement("div");
      description.style.cssText = "font-size: 10px; color: var(--text-muted);";
      description.textContent = `${p.in} param${p.description ? ` — ${p.description}` : ""}`;
      nameCell.appendChild(description);

      const valueCell = document.createElement("td");
      const valueInput = document.createElement("input");
      valueInput.type = "text";
      valueInput.className = "kv-input param-value";
      valueInput.value = String(defaultVal);
      valueInput.placeholder = paramType;
      valueInput.addEventListener("input", recomputeURLFromParams);
      valueInput.setAttribute("aria-label", `Value for ${p.name}`);
      valueCell.appendChild(valueInput);

      const typeCell = document.createElement("td");
      const typeBadge = document.createElement("span");
      typeBadge.className = "param-type-badge";
      typeBadge.textContent = paramType;
      typeCell.appendChild(typeBadge);

      tr.append(includeCell, nameCell, valueCell, typeCell);
      tbody.appendChild(tr);
    });

    recomputeURLFromParams();
  }

  function recomputeURLFromParams() {
    if (!selectedEndpoint) return;
    let path = selectedEndpoint.path;
    const queryParts = [];

    document.querySelectorAll("#paramsTableBody tr.param-row").forEach((tr) => {
      const checked = tr.querySelector(".kv-checkbox").checked;
      const name = tr.getAttribute("data-name");
      const inType = tr.getAttribute("data-in");
      const val = tr.querySelector(".param-value").value.trim();

      if (inType === "path") {
        path = path.replace(`{${name}}`, val || `{${name}}`);
        path = path.replace(`:${name}`, val || `:${name}`);
      } else if (inType === "query" && checked && val) {
        queryParts.push(`${encodeURIComponent(name)}=${encodeURIComponent(val)}`);
      }
    });

    if (queryParts.length) {
      path += (path.includes("?") ? "&" : "?") + queryParts.join("&");
    }

    document.getElementById("requestPathInput").value = path;
  }

  function onPathInputManual() {}

  function addCustomParam() {
    const tbody = document.getElementById("paramsTableBody");
    if (tbody.querySelector("td[colspan]")) tbody.innerHTML = "";
    const tr = document.createElement("tr");
    tr.className = "param-row";
    tr.setAttribute("data-in", "query");
    tr.innerHTML = `
      <td><input type="checkbox" class="kv-checkbox" checked onchange="recomputeURLFromParams()"></td>
      <td><input type="text" class="kv-input param-custom-key" placeholder="param_name" oninput="onCustomParamKeyChange(this)"></td>
      <td><input type="text" class="kv-input param-value" placeholder="value" oninput="recomputeURLFromParams()"></td>
      <td><span class="param-type-badge">custom</span></td>
    `;
    tbody.appendChild(tr);
  }

  function onCustomParamKeyChange(input) {
    input.closest("tr").setAttribute("data-name", input.value.trim());
    recomputeURLFromParams();
  }

  function renderHeaders(ep) {
    const tbody = document.getElementById("headersTableBody");
    tbody.innerHTML = "";

    const hasRequestBody =
      Boolean(ep.details.requestBody) || (ep.details.parameters || []).some((p) => p.in === "body");
    const defaultHeaders = [
      {
        key: "Content-Type",
        value: "application/json",
        active: hasRequestBody || (ep.method !== "GET" && ep.method !== "DELETE" && ep.method !== "HEAD")
      }
    ];

    mergeEndpointParams(ep)
      .filter((p) => p.in === "header")
      .forEach((hp) => {
        const val = (hp.schema && hp.schema.default) || hp.default || hp.example || "";
        defaultHeaders.push({
          key: hp.name,
          value: val,
          active: Boolean(hp.required || val)
        });
      });

    const hasOpSecurity = Array.isArray(ep.details.security) && ep.details.security.length > 0;
    const hasGlobalSecurity = !ep.details.security && Array.isArray(openApiSpec?.security) && openApiSpec.security.length > 0;
    if (hasOpSecurity || hasGlobalSecurity) {
      if (!defaultHeaders.some((h) => h.key.toLowerCase() === "authorization")) {
        defaultHeaders.push({
          key: "Authorization",
          value: envVariables.token ? `Bearer ${envVariables.token}` : "Bearer {{token}}",
          active: true
        });
      }
    }

    document.getElementById("headersCountBadge").textContent = defaultHeaders.length;
    defaultHeaders.forEach((h) => addHeaderRow(h.key, h.value, h.active));
  }

  function addHeaderRow(key = "", val = "", active = true) {
    const tbody = document.getElementById("headersTableBody");
    const tr = document.createElement("tr");
    tr.className = "header-row";
    tr.innerHTML = `
      <td><input type="checkbox" class="kv-checkbox" ${active ? "checked" : ""}></td>
      <td><input type="text" class="kv-input header-key" value="${String(key).replace(/"/g, "&quot;")}" placeholder="Header-Name"></td>
      <td><input type="text" class="kv-input header-val" value="${String(val).replace(/"/g, "&quot;")}" placeholder="Header-Value"></td>
    `;
    tbody.appendChild(tr);
  }

  function addCustomHeader() {
    addHeaderRow("", "", true);
  }

  function extractBodySchema(ep) {
    if (!ep || !ep.details) return null;
    if (ep.details.requestBody && ep.details.requestBody.content) {
      const content = ep.details.requestBody.content;
      if (content["application/json"] && content["application/json"].schema) {
        return content["application/json"].schema;
      }
      for (const media of Object.values(content)) {
        if (media && media.schema) return media.schema;
      }
    }
    const bodyParam = (ep.details.parameters || []).find((p) => p.in === "body");
    if (bodyParam && bodyParam.schema) {
      return bodyParam.schema;
    }
    return null;
  }

  function renderBody(ep, preserveView = false) {
    const textarea = document.getElementById("requestBodyTextarea");
    const help = document.getElementById("bodySchemaHelp");
    const diffBtn = document.getElementById("bodyViewDiffBtn");
    const diffBadge = document.getElementById("bodyDiffCountBadge");

    const schema = extractBodySchema(ep);
    const epDiff = getEndpointDiff(ep);

    if (diffBtn && diffBadge) {
      if (epDiff) {
        const changeCount = Array.isArray(epDiff.changes) ? epDiff.changes.length : 0;
        diffBtn.style.display = "inline-flex";
        diffBadge.textContent = changeCount > 0 ? `${changeCount}` : epDiff.status;
      } else {
        diffBtn.style.display = "none";
      }
    }

    renderBodyDiffPanel(epDiff);
    if (!preserveView || !epDiff) {
      switchBodyView("editor");
    } else {
      switchBodyView(currentBodyView);
    }

    if (!schema && (ep.method === "GET" || ep.method === "DELETE" || ep.method === "HEAD")) {
      textarea.value = "";
      help.textContent = "This method typically does not include a request body.";
      return;
    }

    if (schema) {
      const schemaName = schema.$ref ? schema.$ref.split("/").pop() : schema.type || "inline";
      help.innerHTML = `Schema: <code>${escapeHtml(schemaName)}</code>`;
      generateMockBody();
    } else {
      textarea.value = "{}";
      help.textContent = "No schema specified for request body.";
    }
  }

  function switchBodyView(mode) {
    const textarea = document.getElementById("requestBodyTextarea");
    const diffContainer = document.getElementById("bodyDiffContainer");
    const editorBtn = document.getElementById("bodyViewEditorBtn");
    const diffBtn = document.getElementById("bodyViewDiffBtn");

    const showDiff = mode === "diff" && Boolean(getEndpointDiff(selectedEndpoint));
    currentBodyView = showDiff ? "diff" : "editor";

    if (textarea) textarea.style.display = showDiff ? "none" : "block";
    if (diffContainer) diffContainer.style.display = showDiff ? "flex" : "none";
    if (editorBtn) editorBtn.classList.toggle("active", !showDiff);
    if (diffBtn) diffBtn.classList.toggle("active", showDiff);
  }

  function applyNewDiffModelToBody() {
    const epDiff = getEndpointDiff(selectedEndpoint);
    if (!epDiff || epDiff.newModel === undefined) return;
    const textarea = document.getElementById("requestBodyTextarea");
    if (textarea) {
      textarea.value = JSON.stringify(epDiff.newModel, null, 2);
    }
    switchBodyView("editor");
  }

  function renderBodyDiffPanel(epDiff) {
    const container = document.getElementById("bodyDiffContainer");
    if (!container) return;
    if (!epDiff) {
      container.innerHTML = "";
      return;
    }

    const baseRef = calloraDiff?.baseRef || "HEAD";
    const changes = Array.isArray(epDiff.changes) ? epDiff.changes : [];
    const oldPretty = epDiff.oldModel !== undefined
      ? JSON.stringify(epDiff.oldModel, null, 2)
      : `// Not present in ${baseRef} (${epDiff.status})`;
    const newPretty = epDiff.newModel !== undefined
      ? JSON.stringify(epDiff.newModel, null, 2)
      : `// Removed from working tree`;

    const oldKeys = new Set(changes.filter((c) => c.kind === "removed" || c.kind === "changed").map((c) => leafFieldName(c.path)));
    const newKeys = new Set(changes.filter((c) => c.kind === "added" || c.kind === "changed").map((c) => leafFieldName(c.path)));
    const changedKeys = new Set(changes.filter((c) => c.kind === "changed").map((c) => leafFieldName(c.path)));

    const chipsHtml = changes.map((c) => {
      const sym = c.kind === "added" ? "+" : c.kind === "removed" ? "-" : "~";
      const typeLabel = c.kind === "added"
        ? c.newType
        : c.kind === "removed"
          ? c.oldType
          : `${c.oldType} → ${c.newType}`;
      return `<span class="diff-field-chip ${escapeHtml(c.kind)}">${sym} ${escapeHtml(c.path)}${typeLabel ? `: ${escapeHtml(typeLabel)}` : ""}</span>`;
    }).join("");

    container.innerHTML = `
      <div class="body-diff-summary">
        <div class="body-diff-meta">
          <strong>Git Model Diff (${escapeHtml(baseRef)} → Working Tree)</strong>
          <span>·</span>
          <span>Status: <code>${escapeHtml(epDiff.status)}</code></span>
          ${epDiff.schema ? `<span>· Schema: <code>${escapeHtml(epDiff.schema)}</code></span>` : ""}
        </div>
        ${epDiff.newModel !== undefined ? '<button type="button" class="nav-pill" onclick="applyNewDiffModelToBody()">Use New JSON</button>' : ""}
      </div>
      ${chipsHtml ? `<div class="body-diff-changes">${chipsHtml}</div>` : ""}
      <div class="body-diff-columns">
        <div class="body-diff-col">
          <div class="body-diff-col-head">
            <span>Old JSON (${escapeHtml(baseRef)})</span>
            ${epDiff.oldSchema ? `<code>${escapeHtml(epDiff.oldSchema)}</code>` : ""}
          </div>
          <pre class="body-diff-pre">${formatDiffJsonLines(oldPretty, oldKeys, changedKeys, "removed")}</pre>
        </div>
        <div class="body-diff-col">
          <div class="body-diff-col-head">
            <span>New JSON (Current)</span>
            ${epDiff.schema ? `<code>${escapeHtml(epDiff.schema)}</code>` : ""}
          </div>
          <pre class="body-diff-pre">${formatDiffJsonLines(newPretty, newKeys, changedKeys, "added")}</pre>
        </div>
      </div>
    `;
  }

  function leafFieldName(path) {
    if (!path) return "";
    const parts = path.split(".");
    return parts[parts.length - 1].replace(/\[\]$/, "");
  }

  function formatDiffJsonLines(prettyText, highlightKeys, changedKeys, defaultKind) {
    return prettyText.split("\n").map((line) => {
      const m = line.match(/^\s*"([^"]+)":/);
      if (m && highlightKeys.has(m[1])) {
        const cls = changedKeys.has(m[1]) ? "changed" : defaultKind;
        return `<span class="diff-line ${cls}">${escapeHtml(line)}</span>`;
      }
      return `<span class="diff-line">${escapeHtml(line)}</span>`;
    }).join("");
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function generateMockBody() {
    if (!selectedEndpoint || !openApiSpec) return;
    const schema = extractBodySchema(selectedEndpoint);
    if (!schema) {
      document.getElementById("requestBodyTextarea").value = "{}";
      return;
    }
    const mock = resolveSchemaMock(schema, new Set());
    document.getElementById("requestBodyTextarea").value = JSON.stringify(mock, null, 2);
  }

  function lookupSchemaRef(ref) {
    if (!ref || !openApiSpec) return null;
    if (ref.startsWith("#/components/schemas/")) {
      const name = ref.slice("#/components/schemas/".length);
      return openApiSpec.components?.schemas?.[name] || null;
    }
    if (ref.startsWith("#/definitions/")) {
      const name = ref.slice("#/definitions/".length);
      return openApiSpec.definitions?.[name] || null;
    }
    return null;
  }

  function resolveSchemaMock(schema, visited = new Set()) {
    if (!schema) return {};
    if (schema.example !== undefined) return schema.example;

    if (schema.$ref) {
      if (visited.has(schema.$ref)) return {};
      const nextVisited = new Set(visited);
      nextVisited.add(schema.$ref);
      const target = lookupSchemaRef(schema.$ref);
      return target ? resolveSchemaMock(target, nextVisited) : {};
    }

    if (Array.isArray(schema.allOf) && schema.allOf.length > 0) {
      const merged = {};
      schema.allOf.forEach((sub) => {
        const part = resolveSchemaMock(sub, visited);
        if (part && typeof part === "object" && !Array.isArray(part)) {
          Object.assign(merged, part);
        }
      });
      return merged;
    }

    if (Array.isArray(schema.oneOf) && schema.oneOf.length > 0) {
      return resolveSchemaMock(schema.oneOf[0], visited);
    }
    if (Array.isArray(schema.anyOf) && schema.anyOf.length > 0) {
      return resolveSchemaMock(schema.anyOf[0], visited);
    }

    if (schema.type === "object" || schema.properties) {
      const obj = {};
      for (const [propName, propDef] of Object.entries(schema.properties || {})) {
        obj[propName] = resolvePropertyMock(propName, propDef, visited);
      }
      return obj;
    }

    if (schema.type === "array") {
      return schema.items ? [resolveSchemaMock(schema.items, visited)] : [];
    }

    return resolvePropertyMock("value", schema, visited);
  }

  function resolvePropertyMock(propName, propDef, visited) {
    if (!propDef) return "";
    if (propDef.example !== undefined) return propDef.example;
    if (propDef.default !== undefined) return propDef.default;
    if (Array.isArray(propDef.enum) && propDef.enum.length > 0) return propDef.enum[0];
    if (propDef.$ref || propDef.allOf || propDef.oneOf || propDef.anyOf || propDef.properties) {
      return resolveSchemaMock(propDef, visited);
    }
    if (propDef.type === "array") {
      return propDef.items ? [resolveSchemaMock(propDef.items, visited)] : [];
    }
    if (propDef.type === "integer" || propDef.type === "number") {
      return propDef.format === "double" || propDef.format === "float" || propDef.type === "number" ? 10.5 : 1;
    }
    if (propDef.type === "boolean") return true;
    if (propDef.type === "object") return {};

    const lower = propName.toLowerCase();
    if (propDef.format === "email" || lower.includes("email")) return "user@example.com";
    if (propDef.format === "uuid" || lower === "uuid") return "550e8400-e29b-41d4-a716-446655440000";
    if (propDef.format === "date-time") return new Date().toISOString();
    if (propDef.format === "date") return new Date().toISOString().slice(0, 10);
    if (propDef.format === "uri" || propDef.format === "url" || lower.includes("url")) return "https://example.com";
    if (lower.includes("phone")) return "+919876543210";
    if (lower.includes("otp")) return "123456";
    if (lower === "_id" || lower === "id" || lower.endsWith("id")) return "6748a1b2c3d4e5f607182930";
    if (lower.includes("password")) return "Secret@123";
    if (lower.includes("city")) return "Chennai";
    if (lower.includes("state")) return "Tamil Nadu";
    if (lower.includes("country")) return "India";
    if (lower.includes("postal") || lower.includes("zip")) return "600040";
    if (lower.includes("name")) return "Sample Name";
    if (lower.includes("status")) return "active";
    return `sample_${propName}`;
  }

  function formatRequestBodyJSON() {
    const textarea = document.getElementById("requestBodyTextarea");
    try {
      const parsed = JSON.parse(textarea.value);
      textarea.value = JSON.stringify(parsed, null, 2);
    } catch (err) {
      alert("Invalid JSON: " + err.message);
    }
  }

  function onAuthTypeChange() {
    const val = document.getElementById("authTypeSelect").value;
    document.getElementById("bearerTokenGroup").style.display = val === "bearer" || val === "inherit" ? "flex" : "none";
  }

  function onAuthTokenInput() {
    updateAuthHeaderInTable(document.getElementById("authBearerTokenInput").value.trim());
  }

  function saveTokenToEnv() {
    const token = document.getElementById("authBearerTokenInput").value.trim();
    if (!token) return alert("Please paste a token first.");
    envVariables.token = token;
    localStorage.setItem("callora_env", JSON.stringify(envVariables));
    updateAuthPill();
    updateAuthHeaderInTable(token);
    alert("Token saved to Environment ({{token}}).");
  }

  function clearToken() {
    document.getElementById("authBearerTokenInput").value = "";
    envVariables.token = "";
    localStorage.setItem("callora_env", JSON.stringify(envVariables));
    updateAuthPill();
    updateAuthHeaderInTable("");
  }

  function updateAuthHeaderInTable(token) {
    document.querySelectorAll("#headersTableBody tr.header-row").forEach((tr) => {
      const k = tr.querySelector(".header-key").value.trim();
      if (k.toLowerCase() === "authorization") {
        tr.querySelector(".header-val").value = token ? `Bearer ${token}` : "Bearer {{token}}";
      }
    });
  }

  async function executeRequest() {
    const sendBtn = document.getElementById("sendBtn");
    sendBtn.classList.add("loading");
    sendBtn.innerHTML = "<span>Sending...</span>";

    const method = document.getElementById("requestMethodSelect").value;
    let rawPath = interpolateVariables(document.getElementById("requestPathInput").value);
    const url = envVariables.baseUrl.replace(/\/+$/, "") + "/" + rawPath.replace(/^\/+/, "");

    const headers = {};
    document.querySelectorAll("#headersTableBody tr.header-row").forEach((tr) => {
      if (tr.querySelector(".kv-checkbox").checked) {
        const k = tr.querySelector(".header-key").value.trim();
        let v = tr.querySelector(".header-val").value.trim();
        if (k) {
          headers[k] = interpolateVariables(v);
        }
      }
    });

    let body = undefined;
    if (method !== "GET" && method !== "DELETE" && method !== "HEAD") {
      const rawBody = document.getElementById("requestBodyTextarea").value.trim();
      if (rawBody) body = interpolateVariables(rawBody);
    }

    const startTime = performance.now();
    try {
      const fetchOptions = { method, headers, credentials: "include" };
      if (body) fetchOptions.body = body;

      const response = await fetch(url, fetchOptions);
      const elapsed = Math.round(performance.now() - startTime);

      const status = response.status;
      const statusText = response.statusText || getStandardStatusText(status);
      const headersObj = {};
      response.headers.forEach((v, k) => {
        headersObj[k] = v;
      });

      const blob = await response.blob();
      const size = formatBytes(blob.size);
      const text = await blob.text();

      let parsedJson = null;
      try {
        parsedJson = JSON.parse(text);
      } catch (e) {}

      renderResponse(status, statusText, elapsed, size, text, parsedJson, headersObj);
      checkForTokenInResponse(parsedJson);
      saveRequestHistory({
        method,
        url,
        status,
        statusText,
        time: elapsed,
        timestamp: new Date().toLocaleTimeString()
      });
    } catch (err) {
      const elapsed = Math.round(performance.now() - startTime);
      renderErrorResponse(err, elapsed);
    } finally {
      sendBtn.classList.remove("loading");
      sendBtn.innerHTML = '<span>Send</span><span class="kbd-shortcut">⌘↵</span>';
    }
  }

  function interpolateVariables(str) {
    if (!str) return str;
    return str.replace(/\{\{([a-zA-Z0-9_]+)\}\}/g, (match, key) => {
      return envVariables[key] !== undefined ? envVariables[key] : match;
    });
  }

  function statusClassForCode(status) {
    if (status < 300) return "s2xx";
    if (status < 400) return "s3xx";
    if (status < 500) return "s4xx";
    return "s5xx";
  }

  function timeClassForMs(elapsed) {
    if (elapsed < 200) return "fast";
    if (elapsed <= 1000) return "ok";
    return "slow";
  }

  function renderResponse(status, statusText, elapsed, size, rawText, json, headers) {
    document.getElementById("responseEmptyState").style.display = "none";
    document.getElementById("resTabsBar").style.display = "flex";
    document.getElementById("resStatusBadge").style.display = "inline-flex";
    document.getElementById("resTimeMetric").style.display = "inline-flex";
    document.getElementById("resSizeMetric").style.display = "inline-flex";
    document.getElementById("copyResBtn").style.display = "inline-flex";

    const badge = document.getElementById("resStatusBadge");
    badge.textContent = `${status} ${statusText}`;
    badge.className = "status " + statusClassForCode(status);

    const timeVal = document.getElementById("resTimeVal");
    timeVal.textContent = `${elapsed}ms`;
    timeVal.className = "time " + timeClassForMs(elapsed);

    document.getElementById("resSizeVal").textContent = size;

    const prettyEl = document.getElementById("responseContentPretty");
    const rawEl = document.getElementById("responseContentRaw");

    if (json !== null) {
      prettyEl.innerHTML = syntaxHighlightJSON(json);
      rawEl.textContent = JSON.stringify(json, null, 2);
    } else {
      prettyEl.textContent = rawText;
      rawEl.textContent = rawText;
    }

    const headersBody = document.getElementById("resHeadersTableBody");
    headersBody.innerHTML = "";
    const headerKeys = Object.keys(headers);
    document.getElementById("resHeadersCount").textContent = headerKeys.length;

    headerKeys.sort().forEach((k) => {
      const tr = document.createElement("tr");
      tr.innerHTML = `<td style="font-family: var(--font-mono); font-weight: 600;">${k}</td><td style="font-family: var(--font-mono); color: var(--text-muted);">${headers[k]}</td>`;
      headersBody.appendChild(tr);
    });

    switchResTab("pretty");
  }

  function renderErrorResponse(err, elapsed) {
    document.getElementById("responseEmptyState").style.display = "none";
    document.getElementById("resTabsBar").style.display = "flex";
    document.getElementById("resStatusBadge").style.display = "inline-flex";
    document.getElementById("resTimeMetric").style.display = "inline-flex";
    document.getElementById("resSizeMetric").style.display = "none";
    document.getElementById("copyResBtn").style.display = "none";

    const badge = document.getElementById("resStatusBadge");
    badge.textContent = "Error: Network / CORS Failure";
    badge.className = "status s5xx";

    const timeVal = document.getElementById("resTimeVal");
    timeVal.textContent = `${elapsed}ms`;
    timeVal.className = "time " + timeClassForMs(elapsed);

    document.getElementById("responseContentPretty").innerHTML = `
      <div style="color: var(--error); padding: 10px;">
        <p><strong>Failed to fetch:</strong> ${err.message}</p>
        <p style="color: var(--text-muted); font-size: 11px; margin-top: 6px;">
          Common reasons: Server not running on ${envVariables.baseUrl}, or CORS blocked.
        </p>
      </div>
    `;
    switchResTab("pretty");
  }

  function clearResponse() {
    document.getElementById("responseEmptyState").style.display = "flex";
    document.getElementById("resTabsBar").style.display = "none";
    document.getElementById("resStatusBadge").style.display = "none";
    document.getElementById("resTimeMetric").style.display = "none";
    document.getElementById("resSizeMetric").style.display = "none";
    document.getElementById("copyResBtn").style.display = "none";
    document.getElementById("responseContentPretty").style.display = "none";
    document.getElementById("responseContentRaw").style.display = "none";
    document.getElementById("responseContentHeaders").style.display = "none";
    document.getElementById("quickTokenBanner").style.display = "none";
  }

  function checkForTokenInResponse(json) {
    detectedTokenInLastResponse = null;
    if (!json || typeof json !== "object") return;
    const banner = document.getElementById("quickTokenBanner");

    if (json.token && typeof json.token === "string") {
      detectedTokenInLastResponse = json.token;
    } else if (json.accessToken && typeof json.accessToken === "string") {
      detectedTokenInLastResponse = json.accessToken;
    } else if (json.access_token && typeof json.access_token === "string") {
      detectedTokenInLastResponse = json.access_token;
    } else if (json.jwt && typeof json.jwt === "string") {
      detectedTokenInLastResponse = json.jwt;
    } else if (json.data && typeof json.data === "object") {
      detectedTokenInLastResponse = json.data.token || json.data.accessToken || json.data.access_token || null;
    }

    banner.style.display = detectedTokenInLastResponse ? "flex" : "none";
  }

  function useDetectedToken() {
    if (!detectedTokenInLastResponse) return;
    envVariables.token = detectedTokenInLastResponse;
    localStorage.setItem("callora_env", JSON.stringify(envVariables));
    updateAuthPill();
    updateAuthHeaderInTable(detectedTokenInLastResponse);
    document.getElementById("quickTokenBanner").style.display = "none";
    alert("Token set as active environment Bearer token!");
  }

  function syntaxHighlightJSON(json) {
    if (typeof json !== "string") {
      json = JSON.stringify(json, undefined, 2);
    }
    json = json.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
    return json.replace(
      /("(\\u[a-zA-Z0-9]{4}|\\[^u]|[^\\"])*"(\s*:)?|\b(true|false|null)\b|-?\d+(?:\.\d*)?(?:[eE][+\-]?\d+)?|[{}\[\],:])/g,
      function (match) {
        let cls = "json-punct";
        if (/^"/.test(match)) {
          cls = /:$/.test(match) ? "json-key" : "json-string";
        } else if (/^-?\d/.test(match)) {
          cls = "json-number";
        } else if (/true|false/.test(match)) {
          cls = "json-bool";
        } else if (/null/.test(match)) {
          cls = "json-null";
        }
        return '<span class="' + cls + '">' + match + "</span>";
      }
    );
  }

  function copyCurl() {
    const method = document.getElementById("requestMethodSelect").value;
    const rawPath = interpolateVariables(document.getElementById("requestPathInput").value);
    const url = envVariables.baseUrl.replace(/\/+$/, "") + "/" + rawPath.replace(/^\/+/, "");

    let curl = `curl -X ${method} "${url}"`;
    document.querySelectorAll("#headersTableBody tr.header-row").forEach((tr) => {
      if (tr.querySelector(".kv-checkbox").checked) {
        const k = tr.querySelector(".header-key").value.trim();
        let v = tr.querySelector(".header-val").value.trim();
        if (k) {
          curl += ` \\\n  -H "${k}: ${interpolateVariables(v)}"`;
        }
      }
    });

    if (method !== "GET" && method !== "DELETE" && method !== "HEAD") {
      const rawBody = document.getElementById("requestBodyTextarea").value.trim();
      if (rawBody) {
        curl += ` \\\n  -d '${interpolateVariables(rawBody).replace(/'/g, `'\\''`)}'`;
      }
    }

    navigator.clipboard.writeText(curl).then(() => {
      alert("Copied ready-to-run cURL command to clipboard!");
    });
  }

  function copyResponse() {
    const raw = document.getElementById("responseContentRaw").textContent;
    navigator.clipboard.writeText(raw).then(() => {
      const btn = document.getElementById("copyResBtn");
      const prev = btn.innerHTML;
      btn.innerHTML = '<i data-lucide="check" class="icon-12"></i><span>Copied</span>';
      refreshIcons();
      setTimeout(() => {
        btn.innerHTML = prev;
        refreshIcons();
      }, 1500);
    });
  }

  function loadSavedHistory() {
    try {
      const saved = localStorage.getItem("callora_history");
      if (saved) requestHistory = JSON.parse(saved);
    } catch (e) {}
    renderHistoryList();
  }

  function saveRequestHistory(item) {
    requestHistory.unshift(item);
    if (requestHistory.length > 50) requestHistory = requestHistory.slice(0, 50);
    localStorage.setItem("callora_history", JSON.stringify(requestHistory));
    renderHistoryList();
  }

  function renderHistoryList() {
    document.getElementById("historyCount").textContent = requestHistory.length;
    const listEl = document.getElementById("historyList");
    listEl.innerHTML = "";

    if (!requestHistory.length) {
      listEl.innerHTML =
        '<div style="padding: 20px; text-align: center; color: var(--text-muted); font-size: 12px;">No request history yet</div>';
      return;
    }

    requestHistory.forEach((h) => {
      const mLower = h.method.toLowerCase();
      const itemEl = document.createElement("div");
      itemEl.className = `sidebar-item endpoint ${mLower}`;
      itemEl.innerHTML = `
        <span class="method ${mLower}">${h.method}</span>
        <span class="endpoint-path" title="${h.url}">${h.url.replace(/^https?:\/\/[^\/]+/, "")}</span>
        <span class="status ${statusClassForCode(h.status)}" style="font-size: 10px; padding: 1px 5px;">${h.status}</span>
      `;
      itemEl.onclick = () => {
        document.getElementById("requestMethodSelect").value = h.method;
        updateMethodSelectStyle(h.method);
        document.getElementById("requestPathInput").value = h.url.replace(/^https?:\/\/[^\/]+/, "");
        switchSidebarTab("endpoints");
      };
      listEl.appendChild(itemEl);
    });
  }

  function switchSidebarTab(tab) {
    document.getElementById("tabEndpointsBtn").classList.toggle("active", tab === "endpoints");
    document.getElementById("tabHistoryBtn").classList.toggle("active", tab === "history");
    document.getElementById("sidebarSearchSection").style.display = tab === "endpoints" ? "block" : "none";
    document.getElementById("endpointsList").style.display = tab === "endpoints" ? "block" : "none";
    document.getElementById("historyList").style.display = tab === "history" ? "block" : "none";
  }

  function switchReqTab(tab) {
    ["params", "headers", "body", "auth"].forEach((t) => {
      document.getElementById(`reqTab${capitalize(t)}Btn`).classList.toggle("active", t === tab);
      document.getElementById(`reqArea${capitalize(t)}`).style.display = t === tab ? "block" : "none";
    });
  }

  function switchResTab(tab) {
    ["pretty", "raw", "headers"].forEach((t) => {
      document.getElementById(`resTab${capitalize(t)}Btn`).classList.toggle("active", t === tab);
      document.getElementById(`responseContent${capitalize(t)}`).style.display = t === tab ? "block" : "none";
    });
  }

  function switchToAuthTab() {
    switchReqTab("auth");
  }

  function setMethodFilter(method) {
    currentMethodFilter = method;
    document.querySelectorAll(".method-filter-btn").forEach((btn) => {
      btn.classList.toggle("active", btn.getAttribute("data-method") === method);
    });
    filterEndpoints();
  }

  function filterEndpoints() {
    const q = document.getElementById("endpointSearchInput").value.toLowerCase().trim();
    const hasActiveFilter = Boolean(q) || currentMethodFilter !== "ALL";
    const collapsedTags = getCollapsedTags();

    document.querySelectorAll("#endpointsList .sidebar-item").forEach((item) => {
      const itemMethod = item.getAttribute("data-method");
      const matchesMethod = currentMethodFilter === "ALL" || itemMethod === currentMethodFilter;
      const matchesQuery = !q || item.getAttribute("data-search").includes(q);
      item.style.display = matchesMethod && matchesQuery ? "flex" : "none";
    });

    document.querySelectorAll(".tag-group").forEach((group) => {
      const visibleItems = group.querySelectorAll('.sidebar-item:not([style*="display: none"])');
      group.style.display = visibleItems.length ? "block" : "none";
      if (group.tagName === "DETAILS") {
        const tag = group.getAttribute("data-tag") || "";
        group.open = hasActiveFilter ? visibleItems.length > 0 : !collapsedTags.has(tag);
      }
    });
  }

  function openEnvModal() {
    const tbody = document.getElementById("envTableBody");
    tbody.innerHTML = "";
    for (const [k, v] of Object.entries(envVariables)) {
      addEnvRow(k, v);
    }
    const dialog = document.getElementById("envModal");
    if (dialog && !dialog.open) {
      dialog.showModal();
      refreshIcons();
    }
  }

  function closeEnvModal() {
    const dialog = document.getElementById("envModal");
    if (dialog && dialog.open) {
      dialog.close();
    }
  }

  function addEnvRow(key = "", val = "") {
    const tbody = document.getElementById("envTableBody");
    const tr = document.createElement("tr");
    tr.innerHTML = `
      <td><input type="text" class="kv-input env-key" value="${String(key).replace(/"/g, "&quot;")}" placeholder="variableName"></td>
      <td><input type="text" class="kv-input env-val" value="${String(val).replace(/"/g, "&quot;")}" placeholder="value"></td>
      <td><button type="button" class="nav-pill" style="padding: 2px 6px; color: var(--error);" onclick="this.closest('tr').remove()" aria-label="Remove variable">&times;</button></td>
    `;
    tbody.appendChild(tr);
  }

  function initKeyboardShortcuts() {
    document.addEventListener("keydown", (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
        e.preventDefault();
        executeRequest();
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        toggleSidebar(true);
        switchSidebarTab("endpoints");
        document.getElementById("endpointSearchInput").focus();
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "b") {
        e.preventDefault();
        toggleSidebar();
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        loadSpec(true);
      }
    });
  }

  function capitalize(s) {
    return s.charAt(0).toUpperCase() + s.slice(1);
  }

  function formatBytes(bytes) {
    if (bytes === 0) return "0 B";
    const k = 1024;
    const sizes = ["B", "KB", "MB"];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + " " + sizes[i];
  }

  function getStandardStatusText(code) {
    const texts = {
      200: "OK",
      201: "Created",
      204: "No Content",
      400: "Bad Request",
      401: "Unauthorized",
      403: "Forbidden",
      404: "Not Found",
      409: "Conflict",
      500: "Internal Server Error",
      502: "Bad Gateway",
      503: "Service Unavailable"
    };
    return texts[code] || "Response";
  }

  function resetToHome() {
    if (window.location.hash) {
      window.history.replaceState(null, "", window.location.pathname + window.location.search);
    }
    loadSpec(true);
  }

  Object.assign(window, {
    resetToHome,
    openEnvModal,
    closeEnvModal,
    saveEnvironment,
    addEnvRow,
    switchToAuthTab,
    loadSpec,
    toggleTheme,
    toggleSidebar,
    switchSidebarTab,
    filterEndpoints,
    setMethodFilter,
    copyCurl,
    resetActiveRequest,
    onMethodChanged,
    onPathInputManual,
    executeRequest,
    switchReqTab,
    switchResTab,
    addCustomParam,
    onCustomParamKeyChange,
    recomputeURLFromParams,
    addCustomHeader,
    generateMockBody,
    formatRequestBodyJSON,
    switchBodyView,
    applyNewDiffModelToBody,
    onAuthTypeChange,
    onAuthTokenInput,
    saveTokenToEnv,
    clearToken,
    useDetectedToken,
    copyResponse
  });
})();
