/* ============================================================
   MINT BEAN 쇼핑몰 기능 — Supabase(db.js 의 db) 와 연결된 버전
   표: shop_profiles(회원) · shop_products(상품) · shop_orders(주문) · shop_order_items(주문 상세)
   ============================================================ */

// 등급 — DB 의 grade 값은 WELCOME · SILVER · GOLD · VIP, 화면에는 한글로만 바꿔 보여 준다
const GRADES = {
  WELCOME: { label: "웰컴", rate: 1, min: 0 },
  SILVER: { label: "실버", rate: 3, min: 50000 },
  GOLD: { label: "골드", rate: 5, min: 150000 },
  VIP: { label: "VIP", rate: 7, min: 300000 },
};
const CATEGORIES = ["전체", "커피", "에이드·스무디", "티", "원두"];
const DEFAULT_IMG = "img/hero1.svg";
// 화면 설명용 문구 (상품 데이터는 DB 에서 읽는다)
const DESCRIPTIONS = {
  "아메리카노": "고소한 하우스 블렌드로 내린 기본 커피",
  "카페 라떼": "부드러운 우유와 에스프레소의 조화",
  "바닐라 라떼": "천연 바닐라빈 시럽을 넣은 달콤한 라떼",
  "콜드브루": "12시간 저온 추출한 깔끔한 커피",
  "레몬 에이드": "생레몬을 직접 짜서 만든 상큼한 에이드",
  "딸기 스무디": "국내산 딸기를 통째로 갈아 만든 스무디",
  "얼그레이 티": "베르가못 향이 은은한 홍차",
  "하우스 블렌드 원두 500g": "매장에서 쓰는 고소하고 묵직한 원두",
};

/* ===== 상태 ===== */
let products = [];   // shop_products 에서 읽어 온 상품
let session = null;  // 로그인 세션
let profile = null;  // shop_profiles 의 내 한 줄
let cart = [];       // 장바구니는 브라우저에 둔다 [{ id, qty }]
try { cart = JSON.parse(localStorage.getItem("mintbean_cart")) || []; } catch (e) { cart = []; }

/* ===== 도우미 ===== */
const $ = (sel) => document.querySelector(sel);
const won = (n) => Number(n).toLocaleString("ko-KR") + "원";
const findProduct = (id) => products.find((p) => p.id === id);
const gradeInfo = (code) => GRADES[code] || GRADES.WELCOME;
function saveCart() { try { localStorage.setItem("mintbean_cart", JSON.stringify(cart)); } catch (e) {} }
function toast(msg) {
  const t = $("#toast"); t.textContent = msg; t.classList.add("on");
  clearTimeout(t.timer); t.timer = setTimeout(() => t.classList.remove("on"), 2600);
}
function esc(s) {
  return String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}
// Supabase 오류를 한글 안내문으로
function koError(error) {
  const m = (error && error.message) || "";
  if (/already registered|already been registered/i.test(m)) return "이미 가입한 이메일이에요.";
  if (/Invalid login credentials/i.test(m)) return "이메일 또는 비밀번호가 맞지 않아요.";
  if (/Email not confirmed/i.test(m)) return "이메일 확인이 켜져 있어요. Supabase 에서 Confirm email 을 꺼 주세요.";
  if (/rate limit/i.test(m)) return "잠시 뒤에 다시 시도해 주세요. (요청이 너무 많아요)";
  if (/Password should be at least/i.test(m)) return "비밀번호는 6자 이상이어야 해요.";
  if (/valid email|invalid format/i.test(m)) return "이메일 형식을 확인해 주세요.";
  if (/Invalid API key/i.test(m)) return "연결 키가 잘못됐어요. db.js 의 Publishable key 를 확인해 주세요.";
  return "오류가 났어요: " + m;
}

/* ===== 창 열고 닫기 ===== */
function openModal(title, html) {
  $("#modalTitle").textContent = title;
  $("#modalBody").innerHTML = html;
  $("#modal").classList.add("on");
  $("#modal").setAttribute("aria-hidden", "false");
}
function closeModal() {
  $("#modal").classList.remove("on");
  $("#modal").setAttribute("aria-hidden", "true");
}
document.addEventListener("click", (e) => {
  if (e.target.closest("[data-close]") || e.target.id === "modal") closeModal();
});
document.addEventListener("keydown", (e) => { if (e.key === "Escape") closeModal(); });

/* ===== 첫 화면 슬라이드 (6초마다) ===== */
const slides = document.querySelectorAll(".slide");
let current = 0;
let slideTimer;
slides.forEach((_, i) => {
  const b = document.createElement("button");
  b.setAttribute("aria-label", (i + 1) + "번 사진");
  b.addEventListener("click", () => { showSlide(i); startSlide(); });
  $("#dots").appendChild(b);
});
function showSlide(i) {
  slides[current].classList.remove("on"); $("#dots").children[current].classList.remove("on");
  current = (i + slides.length) % slides.length;
  slides[current].classList.add("on"); $("#dots").children[current].classList.add("on");
}
function startSlide() { clearInterval(slideTimer); slideTimer = setInterval(() => showSlide(current + 1), 6000); }
$("#dots").children[0].classList.add("on");
startSlide();

/* ============================================================
   상품 — shop_products 에서 읽기
   ============================================================ */
let currentCat = "전체";
async function loadProducts() {
  $("#productGrid").innerHTML = `<div class="empty">불러오는 중…</div>`;
  let query = db.from("shop_products").select("*").eq("is_active", true).order("id");
  if (currentCat !== "전체") query = query.eq("category", currentCat);
  const word = $("#search").value.trim();
  if (word) query = query.ilike("name", `%${word}%`);
  const { data, error } = await query;
  if (error) { $("#productGrid").innerHTML = `<div class="empty">${esc(koError(error))}</div>`; return; }
  data.forEach((p) => { if (!findProduct(p.id)) products.push(p); else Object.assign(findProduct(p.id), p); });
  renderProducts(data);
}
function renderProducts(list) {
  if (!list.length) { $("#productGrid").innerHTML = `<div class="empty">상품이 없습니다.</div>`; return; }
  $("#productGrid").innerHTML = list.map((p) => {
    const soldOut = p.stock <= 0;
    return `
    <article class="card">
      <img src="${esc(p.image_url || DEFAULT_IMG)}" alt="${esc(p.name)}" data-detail="${p.id}" loading="lazy" onerror="this.src='${DEFAULT_IMG}'">
      <div class="card-body">
        <span class="tag">${esc(p.category)}</span>
        <h3>${esc(p.name)}</h3>
        <p>${esc(DESCRIPTIONS[p.name] || "")}</p>
        <div class="price">${won(p.price)}</div>
        <div class="card-btns">
          <button class="btn btn-line" data-detail="${p.id}">상세</button>
          <button class="btn btn-brown" data-add="${p.id}" ${soldOut ? "disabled" : ""}>${soldOut ? "품절" : "담기"}</button>
        </div>
      </div>
    </article>`; }).join("");
}
function renderTabs() {
  $("#tabs").innerHTML = CATEGORIES.map((c) =>
    `<button class="tab ${c === currentCat ? "on" : ""}" data-tab="${c}">${c}</button>`).join("");
}
$("#tabs").addEventListener("click", (e) => {
  const b = e.target.closest("[data-tab]"); if (!b) return;
  currentCat = b.dataset.tab; renderTabs(); loadProducts();
});
document.querySelectorAll(".slide [data-cat]").forEach((a) => a.addEventListener("click", () => {
  currentCat = a.dataset.cat; renderTabs(); loadProducts();
}));
let searchTimer;
$("#search").addEventListener("input", () => { clearTimeout(searchTimer); searchTimer = setTimeout(loadProducts, 300); });

/* ===== 상품 상세 — id 로 한 건만 읽기 ===== */
document.addEventListener("click", async (e) => {
  const d = e.target.closest("[data-detail]"); if (!d) return;
  const { data: p, error } = await db.from("shop_products").select("*").eq("id", Number(d.dataset.detail)).single();
  if (error) return toast(koError(error));
  const soldOut = p.stock <= 0;
  openModal(p.name, `
    <div class="detail">
      <img src="${esc(p.image_url || DEFAULT_IMG)}" alt="${esc(p.name)}">
      <span class="tag">${esc(p.category)}</span>
      <p>${esc(DESCRIPTIONS[p.name] || "")}</p>
      <div class="row"><span>가격</span><strong>${won(p.price)}</strong></div>
      <div class="row"><span>재고</span><span>${soldOut ? "품절" : p.stock + "개"}</span></div>
      <button class="btn btn-mint full" data-add="${p.id}" ${soldOut ? "disabled" : ""} style="margin-top:12px">장바구니 담기</button>
    </div>`);
});

/* ============================================================
   장바구니 (브라우저 저장) — 표의 상품 id 를 담는다
   ============================================================ */
document.addEventListener("click", (e) => {
  const b = e.target.closest("[data-add]"); if (!b) return;
  const id = Number(b.dataset.add);
  const p = findProduct(id); if (!p) return;
  const item = cart.find((c) => c.id === id);
  if ((item ? item.qty : 0) >= p.stock) return toast("재고보다 많이 담을 수 없어요");
  if (item) item.qty++; else cart.push({ id, qty: 1 });
  saveCart(); updateCartCount(); toast(`🛒 ${p.name}을(를) 담았어요`);
});
function cartLines() {
  // 같은 상품은 한 줄로 합치고, 표에 없는 상품은 뺀다
  const merged = {};
  cart.forEach((c) => { if (findProduct(c.id)) merged[c.id] = (merged[c.id] || 0) + c.qty; });
  return Object.entries(merged).map(([id, qty]) => ({ id: Number(id), qty }));
}
const cartTotal = () => cartLines().reduce((sum, c) => sum + findProduct(c.id).price * c.qty, 0);
function updateCartCount() { $("#cartCount").textContent = cart.reduce((s, c) => s + c.qty, 0); }
async function openCart() {
  // 장바구니 상품 정보가 아직 없으면 표에서 읽어 온다
  const missing = cart.map((c) => c.id).filter((id) => !findProduct(id));
  if (missing.length) {
    const { data } = await db.from("shop_products").select("*").in("id", missing);
    (data || []).forEach((p) => products.push(p));
  }
  cart = cartLines(); saveCart(); updateCartCount();
  if (!cart.length) return openModal("장바구니", `<div class="empty">장바구니가 비어 있어요.</div>`);
  const rate = profile ? gradeInfo(profile.grade).rate : 1;
  openModal("장바구니", `
    ${cart.map((c) => { const p = findProduct(c.id); return `
      <div class="line">
        <img src="${esc(p.image_url || DEFAULT_IMG)}" alt="">
        <div><strong>${esc(p.name)}</strong><small>${won(p.price)} × ${c.qty} = ${won(p.price * c.qty)}</small></div>
        <div class="qty">
          <button data-qty="${c.id}" data-d="-1" aria-label="빼기">−</button><span>${c.qty}</span>
          <button data-qty="${c.id}" data-d="1" aria-label="더하기">+</button>
          <button class="del" data-del="${c.id}">삭제</button>
        </div>
      </div>`; }).join("")}
    <div class="row total" style="margin-top:12px"><span>합계</span><span>${won(cartTotal())}</span></div>
    <p class="note">${profile ? `적립 예정 ${Math.floor(cartTotal() * rate / 100).toLocaleString()}P (${gradeInfo(profile.grade).label} ${rate}%)` : "로그인하면 포인트가 적립돼요."}</p>
    <button class="btn btn-mint full" id="checkoutBtn">체험 결제하기</button>
    <p class="note">※ 실제 결제는 하지 않고 주문 내역만 남겨요.</p>`);
}
$("#cartBtn").addEventListener("click", openCart);
$("#modal").addEventListener("click", (e) => {
  const q = e.target.closest("[data-qty]");
  const del = e.target.closest("[data-del]");
  if (q) {
    const item = cart.find((c) => c.id === Number(q.dataset.qty));
    const next = item.qty + Number(q.dataset.d);
    if (next > findProduct(item.id).stock) return toast("재고보다 많이 담을 수 없어요");
    item.qty = next;
    if (item.qty <= 0) cart = cart.filter((c) => c !== item);
  } else if (del) {
    cart = cart.filter((c) => c.id !== Number(del.dataset.del));
  } else return;
  saveCart(); updateCartCount(); openCart();
});

/* ============================================================
   체험 결제 — shop_orders 1줄 + shop_order_items 여러 줄 저장
   ============================================================ */
$("#modal").addEventListener("click", async (e) => {
  if (e.target.id !== "checkoutBtn") return;
  if (!session) { toast("결제하려면 먼저 로그인해 주세요"); return openLogin(); }
  const btn = e.target; btn.disabled = true; btn.textContent = "저장하는 중…";
  const lines = cartLines();
  const total = lines.reduce((s, c) => s + findProduct(c.id).price * c.qty, 0);

  // ① 주문 한 줄 — user_id · status 는 DB 가 자동으로 넣는다
  const { data: order, error: e1 } = await db.from("shop_orders").insert({ total }).select().single();
  if (e1) { btn.disabled = false; btn.textContent = "체험 결제하기"; return toast(koError(e1)); }

  // ② 주문 상세 여러 줄
  const items = lines.map((c) => ({ order_id: order.id, product_id: c.id, qty: c.qty, unit_price: findProduct(c.id).price }));
  const { error: e2 } = await db.from("shop_order_items").insert(items);
  if (e2) { btn.disabled = false; btn.textContent = "체험 결제하기"; return toast(koError(e2)); }

  const rate = gradeInfo(profile && profile.grade).rate;
  cart = []; saveCart(); updateCartCount();
  openModal("주문 완료", `
    <p>✅ 주문이 저장됐어요. (실제로 돈은 나가지 않아요)</p>
    <div class="info">
      <div class="row"><span>주문 번호</span><strong>#${order.id}</strong></div>
      <div class="row"><span>합계</span><strong>${won(order.total)}</strong></div>
      <div class="row"><span>상태</span><span>${esc(order.status)}</span></div>
      <div class="row"><span>적립 예정</span><span>${Math.floor(total * rate / 100).toLocaleString()}P</span></div>
    </div>
    <p class="note">포인트는 관리자가 확인한 뒤 반영돼요.</p>
    <button class="btn btn-brown full" data-close>확인</button>`);
});

/* ============================================================
   회원가입 · 로그인 · 로그아웃 — Supabase Auth
   ============================================================ */
function openLogin() {
  openModal("로그인", `
    <div class="field"><label for="lEmail">이메일</label><input id="lEmail" type="email" autocomplete="email"></div>
    <div class="field"><label for="lPw">비밀번호</label><input id="lPw" type="password" autocomplete="current-password"></div>
    <button class="btn btn-mint full" id="loginBtn">로그인</button>
    <div class="switch">처음이신가요? <a href="#" id="toJoin">회원가입</a></div>`);
}
function openJoin() {
  openModal("회원가입", `
    <p class="note" style="margin-top:0">가입하면 웰컴 등급으로 시작하고 3,000P를 드려요.</p>
    <div class="field"><label for="jName">이름</label><input id="jName" autocomplete="name"></div>
    <div class="field"><label for="jPhone">연락처</label><input id="jPhone" type="tel" placeholder="010-0000-0000"></div>
    <div class="field"><label for="jEmail">이메일</label><input id="jEmail" type="email" autocomplete="email"></div>
    <div class="field"><label for="jPw">비밀번호 (6자 이상, 실습용 비밀번호)</label><input id="jPw" type="password" autocomplete="new-password"></div>
    <button class="btn btn-mint full" id="joinBtn">가입하기</button>
    <div class="switch">이미 회원이신가요? <a href="#" id="toLogin">로그인</a></div>`);
}
$("#modal").addEventListener("click", async (e) => {
  if (e.target.id === "toJoin") { e.preventDefault(); openJoin(); }
  if (e.target.id === "toLogin") { e.preventDefault(); openLogin(); }

  if (e.target.id === "joinBtn") {
    const name = $("#jName").value.trim(), phone = $("#jPhone").value.trim();
    const email = $("#jEmail").value.trim(), password = $("#jPw").value;
    if (!name) return toast("이름을 입력해 주세요");
    if (password.length < 6) return toast("비밀번호는 6자 이상이어야 해요");
    e.target.disabled = true;
    const { data, error } = await db.auth.signUp({ email, password, options: { data: { name, phone } } });
    e.target.disabled = false;
    if (error) return toast(koError(error));
    if (!data.session) return toast("이메일 확인이 켜져 있어요. Supabase 에서 Confirm email 을 꺼 주세요.");
    closeModal(); toast(`${name}님 환영해요! 3,000P가 적립됐어요`);
  }

  if (e.target.id === "loginBtn") {
    const email = $("#lEmail").value.trim(), password = $("#lPw").value;
    e.target.disabled = true;
    const { error } = await db.auth.signInWithPassword({ email, password });
    e.target.disabled = false;
    if (error) return toast(koError(error));
    closeModal(); toast("로그인했어요");
  }
});
$("#authBtn").addEventListener("click", async (e) => {
  e.preventDefault();
  if (session) { await db.auth.signOut(); toast("로그아웃했어요"); }
  else openLogin();
});

// 내 회원 정보(shop_profiles 의 내 한 줄) 읽기
async function loadProfile() {
  if (!session) { profile = null; return; }
  const { data, error } = await db.from("shop_profiles").select("*").eq("id", session.user.id).single();
  profile = error ? null : data;
}
function renderAuth() {
  $("#authBtn").textContent = session
    ? `${(profile && profile.name) || session.user.email} 님 · 로그아웃`
    : "로그인 · 회원가입";
}
// 로그인 상태가 바뀔 때마다 (가입 · 로그인 · 로그아웃 · 새로고침)
db.auth.onAuthStateChange((_event, s) => {
  session = s;
  setTimeout(async () => { await loadProfile(); renderAuth(); renderGrades(); }, 0);
});

/* ============================================================
   마이페이지 — 내 정보 · 이름/연락처 수정 · 주문 내역
   ============================================================ */
$("#myBtn").addEventListener("click", async (e) => {
  e.preventDefault();
  if (!session) { toast("로그인이 필요해요"); return openLogin(); }
  await loadProfile();
  if (!profile) return toast("회원 정보를 불러오지 못했어요");
  const g = gradeInfo(profile.grade);
  const { data: orders, error } = await db.from("shop_orders")
    .select("id, total, status, created_at, shop_order_items(qty, unit_price, shop_products(name))")
    .order("created_at", { ascending: false });
  openModal("마이페이지", `
    <div class="info">
      <div class="row"><span>이메일</span><span>${esc(profile.email)}</span></div>
      <div class="row"><span>등급</span><strong>${g.label} (${g.rate}% 적립)</strong></div>
      <div class="row"><span>포인트</span><strong>${Number(profile.points).toLocaleString()}P</strong></div>
    </div>
    <div class="field"><label for="mName">이름</label><input id="mName" value="${esc(profile.name)}"></div>
    <div class="field"><label for="mPhone">연락처</label><input id="mPhone" value="${esc(profile.phone)}"></div>
    <button class="btn btn-line full" id="saveMe" style="margin-bottom:16px">이름 · 연락처 저장</button>
    <h4 style="margin:0 0 8px">주문 내역</h4>
    ${error ? `<p class="note">${esc(koError(error))}</p>` : !orders.length ? `<p class="note">아직 주문이 없어요.</p>` :
      orders.map((o) => `
      <div class="order">
        <div class="row"><strong>#${o.id}</strong><span>${new Date(o.created_at).toLocaleDateString("ko-KR")} · ${esc(o.status)}</span></div>
        <div class="note">${o.shop_order_items.map((i) => `${esc(i.shop_products ? i.shop_products.name : "상품")} × ${i.qty}`).join(", ")}</div>
        <div class="row"><span></span><strong>${won(o.total)}</strong></div>
      </div>`).join("")}`);
});
$("#modal").addEventListener("click", async (e) => {
  if (e.target.id !== "saveMe") return;
  const name = $("#mName").value.trim(), phone = $("#mPhone").value.trim();
  if (!name) return toast("이름을 입력해 주세요");
  // grade · points · role 은 보내지 않는다 (DB 가 막아 둠)
  const { error } = await db.from("shop_profiles").update({ name, phone }).eq("id", session.user.id);
  if (error) return toast(koError(error));
  await loadProfile(); renderAuth(); toast("저장했어요");
});

/* ===== 멤버십 등급 표시 ===== */
function renderGrades() {
  const mine = profile ? profile.grade : null;
  $("#grades").innerHTML = Object.entries(GRADES).map(([code, g]) => `
    <div class="grade ${code === mine ? "me" : ""}">
      <h3>${g.label}</h3>
      <div class="rate">${g.rate}%</div>
      <small>${g.min ? "누적 " + won(g.min) + " 이상" : "가입 즉시"}</small>
    </div>`).join("");
}

/* ===== 모바일 메뉴 ===== */
$("#menuBtn").addEventListener("click", () => $("#nav").classList.toggle("open"));
document.querySelectorAll("#nav a").forEach((a) => a.addEventListener("click", () => $("#nav").classList.remove("open")));

/* ===== 시작 ===== */
renderTabs();
renderGrades();
updateCartCount();
loadProducts();
