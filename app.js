// Frontend logic: talks ONLY to our own REST API (config.js -> API_BASE).
(() => {
  "use strict";

  const params = new URLSearchParams(location.search);
  const API = (params.get("api") || window.APP_CONFIG.API_BASE).replace(/\/+$/, "");
  const TIMEOUT_MS = 10000;

  const $ = (id) => document.getElementById(id);
  const priceFmt = new Intl.NumberFormat("pl-PL", { style: "currency", currency: "PLN" });
  const dateFmt = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short" });

  let localProducts = [];

  function escapeHtml(value) {
    return String(value ?? "").replace(/[&<>"']/g, (c) => (
      { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]
    ));
  }

  function formatPrice(p) {
    const n = Number(p);
    return Number.isFinite(n) ? priceFmt.format(n) : escapeHtml(p);
  }

  function formatDate(iso) {
    const d = new Date(iso);
    return isNaN(d) ? "" : dateFmt.format(d);
  }

  async function api(path, options = {}) {
    const res = await fetch(API + path, {
      ...options,
      // Content-Type only when there is a body, so simple GETs need no CORS preflight.
      headers: { ...(options.body ? { "Content-Type": "application/json" } : {}), ...(options.headers || {}) },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (res.status === 204) return null;
    let body = null;
    try { body = await res.json(); } catch { /* empty body */ }
    if (!res.ok) {
      const err = new Error((body && body.error) || `HTTP ${res.status}`);
      err.status = res.status;
      throw err;
    }
    return body;
  }

  // ---------- Our products ----------
  async function loadLocal() {
    const status = $("local-status");
    status.className = "status";
    status.textContent = "Loading…";
    try {
      localProducts = await api("/products");
      renderLocal();
    } catch (e) {
      $("local-table").classList.add("hidden");
      status.className = "status error";
      status.textContent = `Could not load our products: ${e.message}`;
    }
  }

  function renderLocal() {
    const tbody = $("local-table").querySelector("tbody");
    const status = $("local-status");
    if (localProducts.length === 0) {
      $("local-table").classList.add("hidden");
      status.textContent = "No books yet. Click “+ Add book” to create one.";
      return;
    }
    status.textContent = `${localProducts.length} book(s) in our store.`;
    tbody.innerHTML = localProducts.map((p) => `
      <tr>
        <td>${escapeHtml(p.id)}</td>
        <td class="name">${escapeHtml(p.name)}</td>
        <td>${escapeHtml(p.description)}</td>
        <td>${escapeHtml(p.category)}</td>
        <td class="num">${formatPrice(p.price)}</td>
        <td class="muted">${formatDate(p.updatedAt)}</td>
        <td class="row-actions">
          <button class="btn btn-small" data-edit="${escapeHtml(p.id)}">Edit</button>
          <button class="btn btn-small btn-danger" data-delete="${escapeHtml(p.id)}">Delete</button>
        </td>
      </tr>`).join("");
    $("local-table").classList.remove("hidden");
  }

  function openForm(product) {
    $("form-title").textContent = product ? `Edit book #${product.id}` : "Add a new book";
    $("f-id").value = product ? product.id : "";
    $("f-name").value = product ? product.name : "";
    $("f-price").value = product ? product.price : "";
    $("f-category").value = product ? product.category : "Books";
    $("f-description").value = product ? product.description : "";
    $("form-error").textContent = "";
    $("product-form").classList.remove("hidden");
    $("f-name").focus();
  }

  function closeForm() {
    $("product-form").classList.add("hidden");
    $("product-form").reset();
  }

  async function saveForm(event) {
    event.preventDefault();
    const errorBox = $("form-error");
    errorBox.textContent = "";

    const name = $("f-name").value.trim();
    const priceRaw = $("f-price").value.trim();
    const price = Number(priceRaw);
    if (!name) { errorBox.textContent = "Name is required."; return; }
    if (priceRaw === "" || !Number.isFinite(price) || price < 0) {
      errorBox.textContent = "Price must be a number greater than or equal to 0.";
      return;
    }

    const body = JSON.stringify({
      name,
      description: $("f-description").value.trim(),
      price,
      category: $("f-category").value.trim() || "Books",
    });
    const id = $("f-id").value;
    $("btn-save").disabled = true;
    try {
      if (id) await api(`/products/${encodeURIComponent(id)}`, { method: "PUT", body });
      else await api("/products", { method: "POST", body });
      closeForm();
      await loadLocal();
    } catch (e) {
      errorBox.textContent = `Saving failed: ${e.message}`;
    } finally {
      $("btn-save").disabled = false;
    }
  }

  async function deleteProduct(id) {
    const p = localProducts.find((x) => String(x.id) === String(id));
    if (!confirm(`Delete “${p ? p.name : "#" + id}”?`)) return;
    try {
      await api(`/products/${encodeURIComponent(id)}`, { method: "DELETE" });
    } catch (e) {
      if (e.status !== 404) alert(`Delete failed: ${e.message}`);
    }
    await loadLocal();
  }

  // ---------- External supplier products ----------
  async function loadExternal() {
    const status = $("external-status");
    const warning = $("external-warning");
    const table = $("external-table");
    status.className = "status";
    status.textContent = "Loading…";
    $("external-source").textContent = "";
    try {
      const data = await api("/external");
      if (!data || data.available !== true) throw new Error("unavailable");
      warning.classList.add("hidden");
      const items = Array.isArray(data.items) ? data.items : [];
      if (data.source) $("external-source").textContent = `Source: ${data.source}`;
      if (items.length === 0) {
        table.classList.add("hidden");
        status.textContent = "The supplier has no products at the moment.";
        return;
      }
      status.textContent = `${items.length} product(s) from the external supplier.`;
      table.querySelector("tbody").innerHTML = items.map((p) => `
        <tr>
          <td>${escapeHtml(p.id)}</td>
          <td class="name">${escapeHtml(p.name)}</td>
          <td>${escapeHtml(p.description)}</td>
          <td>${escapeHtml(p.category)}</td>
          <td class="num">${formatPrice(p.price)}</td>
        </tr>`).join("");
      table.classList.remove("hidden");
    } catch {
      table.classList.add("hidden");
      warning.classList.remove("hidden");
      status.textContent = "";
    }
  }

  // ---------- Wiring ----------
  $("btn-new").addEventListener("click", () => openForm(null));
  $("btn-cancel").addEventListener("click", closeForm);
  $("product-form").addEventListener("submit", saveForm);
  $("btn-refresh-external").addEventListener("click", loadExternal);
  $("local-table").addEventListener("click", (e) => {
    const editId = e.target.getAttribute("data-edit");
    const deleteId = e.target.getAttribute("data-delete");
    if (editId) openForm(localProducts.find((p) => String(p.id) === editId));
    if (deleteId) deleteProduct(deleteId);
  });

  // Both sections load independently, so a partner outage never blocks local data.
  loadLocal();
  loadExternal();
})();
