/* ============================================================
   Supabase 연결 — 모든 페이지가 이 파일 하나로 DB 에 연결한다
   공개해도 되는 값은 Project URL 과 Publishable key 두 가지뿐이다
   (Secret key · DB 비밀번호는 절대 여기에 넣지 않는다)
   ============================================================ */
const SUPABASE_URL = "https://ncisxcswsayssivxyvrr.supabase.co";
const SUPABASE_KEY = "sb_publishable_HbndzDSMia65ngJ-Onj5Cw_eWmwbt7D";

const db = supabase.createClient(SUPABASE_URL, SUPABASE_KEY);

// 연결 확인 — F12 콘솔에 상품 수를 찍는다
db.from("shop_products").select("id", { count: "exact", head: true }).then(({ count, error }) => {
  if (error) console.error("연결 실패:", error.message);
  else console.log(`연결 성공: 상품 ${count}개`);
});
