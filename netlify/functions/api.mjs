import { getStore } from "@netlify/blobs";

const fail = (status) => new Response(null, { status });

export default async (req, context) => {
  const store = getStore({ name: "haute-coline", consistency: "strong" });
  const { pathname } = new URL(req.url);
  const { id } = context.params;

  // 누구나: 목록 보기
  if (req.method === "GET" && pathname === "/api/items") {
    const { blobs } = await store.list({ prefix: "item/" });
    const items = await Promise.all(blobs.map((b) => store.get(b.key, { type: "json" })));
    return Response.json(items.filter(Boolean));
  }
  // 누구나: 0번 대표사진
  if (req.method === "GET" && pathname === "/api/home") {
    return Response.json((await store.get("home", { type: "json" })) || { photo: null });
  }
  // 누구나: 사진 보기
  if (req.method === "GET" && id && pathname.startsWith("/api/photo/")) {
    const photo = await store.get("photo/" + id, { type: "arrayBuffer" });
    if (!photo) return fail(404);
    return new Response(photo, {
      headers: { "Content-Type": "image/jpeg", "Cache-Control": "public, max-age=31536000, immutable" },
    });
  }

  // 여기부터는 관리자만
  const password = Netlify.env.get("ADMIN_PASSWORD");
  const given = decodeURIComponent(req.headers.get("x-password") || "");
  if (!password || given !== password) return fail(401);

  if (req.method === "POST" && pathname === "/api/login") return fail(204);

  if (req.method === "PUT" && pathname === "/api/home") {
    const { photo } = await req.json();
    const old = await store.get("home", { type: "json" });
    await store.setJSON("home", { photo });
    if (old?.photo && old.photo !== photo) await store.delete("photo/" + old.photo);
    return Response.json({ photo });
  }
  if (req.method === "POST" && pathname === "/api/photo") {
    const newId = crypto.randomUUID();
    await store.set("photo/" + newId, await req.arrayBuffer());
    return Response.json({ id: newId });
  }
  if (req.method === "POST" && pathname === "/api/items") {
    const { title, sub, photos, videos = [] } = await req.json();
    const item = { id: crypto.randomUUID(), title, sub, photos, videos };
    await store.setJSON("item/" + item.id, item);
    return Response.json(item);
  }
  // 수정: 목록에서 뺀 사진은 저장소에서도 삭제
  if (req.method === "PUT" && id && pathname.startsWith("/api/items/")) {
    const old = await store.get("item/" + id, { type: "json" });
    if (!old) return fail(404);
    const { title, sub, photos, videos = [] } = await req.json();
    const item = { id, title, sub, photos, videos };
    await store.setJSON("item/" + id, item);
    await Promise.all(old.photos.filter((p) => !photos.includes(p)).map((p) => store.delete("photo/" + p)));
    return Response.json(item);
  }
  if (req.method === "DELETE" && id && pathname.startsWith("/api/items/")) {
    const item = await store.get("item/" + id, { type: "json" });
    if (item) {
      await Promise.all(item.photos.map((p) => store.delete("photo/" + p)));
      await store.delete("item/" + id);
    }
    return fail(204);
  }
  return fail(404);
};

export const config = {
  path: ["/api/items", "/api/items/:id", "/api/photo", "/api/photo/:id", "/api/login", "/api/home"],
};
