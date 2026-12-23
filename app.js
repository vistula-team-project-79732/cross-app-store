// API address comes from config.js
// (can be changed with ?api=... for local testing)
const params = new URLSearchParams(location.search);
const API = params.get("api") || APP_CONFIG.API_BASE;

let products = [];

function $(id) {
  return document.getElementById(id);
}

// escape text before putting it into html
function esc(text) {
  const div = document.createElement("div");
  div.textContent = text == null ? "" : text;
  return div.innerHTML;
}

function price(p) {
  return Number(p).toFixed(2) + " PLN";
}

async function api(path, method, data) {
  const options = { method: method || "GET" };
  if (data) {
    options.headers = { "Content-Type": "application/json" };
    options.body = JSON.stringify(data);
  }
  const res = await fetch(API + path, options);
  if (res.status == 204) return null;
  const json = await res.json();
  if (!res.ok) throw new Error(json.error || "Error " + res.status);
  return json;
}

// ---------- our products ----------

async function loadProducts() {
  try {
    products = await api("/products");
  } catch (e) {
    $("local-list").innerHTML = "";
    $("local-status").textContent = "Could not load products: " + e.message;
    return;
  }

  $("local-status").textContent = products.length == 0 ? "No books yet." : "";
  let html = "";
  for (const p of products) {
    html += `<div class="card">
      <h3>${esc(p.name)}</h3>
      <p class="category">${esc(p.category)}</p>
      <p>${esc(p.description)}</p>
      <p class="price">${price(p.price)}</p>
      <button onclick="editProduct(${p.id})">Edit</button>
      <button onclick="deleteProduct(${p.id})">Delete</button>
    </div>`;
  }
  $("local-list").innerHTML = html;
}

function editProduct(id) {
  const p = products.find((x) => x.id == id);
  $("f-id").value = p.id;
  $("f-name").value = p.name;
  $("f-description").value = p.description;
  $("f-price").value = p.price;
  $("f-category").value = p.category;
  window.scrollTo(0, 0);
}

function resetForm() {
  $("product-form").reset();
  $("f-id").value = "";
  $("form-error").textContent = "";
}

async function saveProduct(event) {
  event.preventDefault();
  $("form-error").textContent = "";

  const data = {
    name: $("f-name").value.trim(),
    description: $("f-description").value.trim(),
    price: Number($("f-price").value),
    category: $("f-category").value.trim() || "Books",
  };

  if (data.name == "") {
    $("form-error").textContent = "Title is required";
    return;
  }
  if ($("f-price").value == "" || data.price < 0) {
    $("form-error").textContent = "Price must be 0 or more";
    return;
  }

  const id = $("f-id").value;
  try {
    if (id) {
      await api("/products/" + id, "PUT", data);
    } else {
      await api("/products", "POST", data);
    }
    resetForm();
    loadProducts();
  } catch (e) {
    $("form-error").textContent = e.message;
  }
}

async function deleteProduct(id) {
  if (!confirm("Delete this product?")) return;
  try {
    await api("/products/" + id, "DELETE");
  } catch (e) {
    alert(e.message);
  }
  loadProducts();
}

// ---------- external supplier products ----------
// our backend calls the partner API, the browser only calls /external

async function loadExternal() {
  let data;
  try {
    data = await api("/external");
  } catch (e) {
    data = { available: false, items: [] };
  }

  if (!data.available) {
    $("external-warning").hidden = false;
    $("external-status").textContent = "";
    $("external-list").innerHTML = "";
    return;
  }

  $("external-warning").hidden = true;
  $("external-status").textContent = data.items.length + " products from the supplier.";
  let html = "";
  for (const p of data.items) {
    html += `<div class="card">
      <h3>${esc(p.name)}</h3>
      <p class="category">${esc(p.category)}</p>
      <p>${esc(p.description)}</p>
      <p class="price">${price(p.price)}</p>
    </div>`;
  }
  $("external-list").innerHTML = html;
}

$("product-form").addEventListener("submit", saveProduct);
$("btn-cancel").addEventListener("click", resetForm);
$("btn-refresh-external").addEventListener("click", loadExternal);

loadProducts();
loadExternal();
