import api from "./axios";
const photoModules = import.meta.glob(
  "../generated-wall/*.webp",
  {
    eager: true,
    query: "?url",
    import: "default",
  }
);
async function makePreview(file) {
  const image = await createImageBitmap(file);
  const scale = Math.min(1, 700 / Math.max(image.width, image.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(image.width * scale));
  canvas.height = Math.max(1, Math.round(image.height * scale));
  canvas.getContext("2d").drawImage(image, 0, 0, canvas.width, canvas.height);
  image.close();
  return new Promise((resolve, reject) => {
    canvas.toBlob(blob => {
      if (blob?.type === "image/webp") resolve(blob);
      else canvas.toBlob(jpeg => {
        if (jpeg?.type === "image/jpeg") resolve(jpeg);
        else reject(Error("生成预览图失败"));
      }, "image/jpeg", 0.82);
    }, "image/webp", 0.8);
  });
}

export async function readGallery() {
  const { items, loggedIn } = await api.get("/api/gallery");
  if (!Array.isArray(items)) throw Error("照片列表不可用");
  const photos = items.map(item => ({
    ...item, loggedIn,
    src: item.preview || photoModules[`../generated-wall/${item.id}.webp`] || item.original,
  }));
  return { photos, loggedIn };
}

export function notifyGallery() {
  localStorage.setItem("gallery-updated", String(Date.now()));
}

export function watchGallery(refresh) {
  const onStorage = e => { if (e.key === "gallery-updated") refresh(); };
  const timer = setInterval(() => { if (!document.hidden) refresh(); }, 30000);
  window.addEventListener("focus", refresh);
  window.addEventListener("storage", onStorage);
  return () => {
    clearInterval(timer);
    window.removeEventListener("focus", refresh);
    window.removeEventListener("storage", onStorage);
  };
}

export async function uploadImage(file) {
  if (file.size > 10 * 1024 * 1024) throw Error("单张照片不能超过 10 MB");
  const form = new FormData();
  form.append("file", file);
  const preview = await makePreview(file);
  form.append("preview", preview, preview.type === "image/jpeg" ? "preview.jpg" : "preview.webp");
  const result = await api.post("/api/photos/upload", form, { timeout: 90000 });
  if (!result.success) throw Error(result.message);
  notifyGallery();
}
