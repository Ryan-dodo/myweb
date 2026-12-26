import { Link } from "react-router-dom";

import { useEffect, useRef, useState } from "react";
import "./photography.css";


import { readGallery, uploadImage, watchGallery } from "../api/gallery";

// ========================================
// 随机打乱数组
// ========================================

function shuffleArray(array) {

  const result = [...array];

  for (let i = result.length - 1; i > 0; i--) {

    const j =
      Math.floor(
        Math.random() * (i + 1)
      );

    [result[i], result[j]] =
      [result[j], result[i]];
  }

  return result;
}


// ========================================
// 计算两个照片位置之间的距离
// ========================================

function getDistance(a, b) {

  const dx =
    a.left - b.left;

  const dy =
    a.top - b.top;

  return Math.sqrt(
    dx * dx + dy * dy
  );
}


// ========================================
// 生成一张照片的位置
//
// existingPhotos：已经落下的照片
// ========================================

function createPhotoData(
  src,
  index,
  existingPhotos
) {

  const maxAttempts = 40;

  let bestPosition = null;

  let bestScore = -Infinity;


  // ======================================
  // 随机寻找合适的位置
  // ======================================

  for (
    let attempt = 0;
    attempt < maxAttempts;
    attempt++
  ) {

    const candidate = {

      // 左右随机
      left:
        10 +
        Math.random() * 80,

      // 上下随机
      //
      // 18%：
      // 避开顶部标题
      //
      // 55%：
      // 不让照片过于靠近底部
      top:
        18 +
        Math.random() * 55,
    };


    // ====================================
    // 第一张照片
    // ====================================

    if (
      existingPhotos.length === 0
    ) {

      bestPosition =
        candidate;

      break;
    }


    // ====================================
    // 计算距离最近的照片
    // ====================================

    let minDistance =
      Infinity;


    existingPhotos.forEach(
      (photo) => {

        const distance =
          getDistance(
            candidate,
            photo
          );

        minDistance =
          Math.min(
            minDistance,
            distance
          );
      }
    );


    // ====================================
    // 保存目前最分散的位置
    // ====================================

    if (
      minDistance >
      bestScore
    ) {

      bestScore =
        minDistance;

      bestPosition =
        candidate;
    }


    // ====================================
    // 已经足够分散
    // 直接使用
    // ====================================

    if (
      minDistance > 18
    ) {

      bestPosition =
        candidate;

      break;
    }
  }


  // ======================================
  // 安全检查
  // ======================================

  if (!bestPosition) {

    bestPosition = {

      left:
        20 +
        Math.random() * 60,

      top:
        25 +
        Math.random() * 45,
    };
  }


  // ======================================
  // 最终限制位置
  // ======================================

  const left =
    Math.max(
      10,
      Math.min(
        90,
        bestPosition.left
      )
    );


  const top =
    Math.max(
      18,
      Math.min(
        73,
        bestPosition.top
      )
    );


  // ======================================
  // 照片大小
  // ======================================

  let width;


  if (index < 10) {

    // 前期稍小
    // 减少重叠

    width =
      190 +
      Math.random() * 100;

  } else {

    // 后期稍微大一点

    width =
      210 +
      Math.random() * 140;
  }


  // ======================================
  // 随机旋转
  // ======================================

  const rotate =
    -15 +
    Math.random() * 30;


  // ======================================
  // 返回照片数据
  // ======================================

  return {

    id:
      `${src}-${index}-${Date.now()}-${Math.random()}`,

    src,

    left,

    top,

    width,

    rotate,

    zIndex:
      index + 1,


  };
}


// ========================================
// 主页面
// ========================================

// Sample the whole stage. Keep the first sufficiently spaced point so the
// distribution stays irregular instead of always picking the farthest corner.
function mobileLanding(photo, placed, stage) {
  const w = stage.clientWidth;
  const h = stage.clientHeight;
  const width = Math.min(215, w * (0.42 + Math.random() * 0.14));
  const imageWidth = Math.min(width - 16, (h * 0.39) * photo.ratio, 244 * photo.ratio);
  const cardWidth = imageWidth + 16;
  const cardHeight = imageWidth / photo.ratio + 16;
  const edge = cardWidth / 2 + cardHeight * 0.13 + 6;
  const half = cardHeight / 2 + cardWidth * 0.13 + 6;
  const spacing = Math.min(w, h) * (0.21 + Math.random() * 0.09);
  let best;
  for (let i = 0; i < 32; i++) {
    const u = Math.random();
    const v = Math.random();
    const x = edge + u * (w - 2 * edge);
    const y = half + v * (h - 2 * half);
    const distance = Math.min(...placed.map(p => Math.hypot(x - p.x, y - p.y)));
    if (!best || distance > best.distance) best = { u, v, x, y, distance };
    if (distance > spacing) break;
  }
  return { ...best, width };
}

function mobileLimit() {
  const { innerWidth: w, innerHeight: h } = window;
  if (!window.matchMedia("(max-width: 768px), (pointer: coarse) and (max-height: 500px)").matches) return null;
  const rows = Math.max(1, Math.min(3, Math.round((h - 140) / 245)));
  return 3 * rows * (w > h ? 3 : 2);
}

export default function Photography() {
  const stage = useRef(null);
  const [photos, setPhotos] = useState(null);

  // 已经落下的照片
  // ======================================

  const [photoItems, setPhotoItems] =
    useState([]);


  // ======================================
  // 一张一张落下
  // ======================================

  const [autoReplay, setAutoReplay] = useState(false);
  const [loadedBatch, setLoadedBatch] = useState(null);
  const [failed, setFailed] = useState(0);

  useEffect(() => {
    if (!photos) return;
    let stopped = false;
    let cursor = 0;
    const mobile = mobileLimit();
    const limit = mobile ?? photos.length;
    let scheduled = 0;
    let nextDrop = 0;
    const pending = new Set();
    const placed = [];

    async function load() {
      while (!stopped && scheduled < limit && cursor < photos.length) {
        const image = new Image();
        pending.add(image);
        image.src = photos[cursor++];
        const timeout = setTimeout(() => image.removeAttribute("src"), 20000);
        try {
          await image.decode();
        } catch {
          if (!stopped) setFailed(n => n + 1);
          continue;
        } finally {
          clearTimeout(timeout);
          pending.delete(image);
        }
        if (stopped || scheduled >= limit) return;
        scheduled++;
        // Reserve one animation slot only after the pixels are ready.
        const now = performance.now();
        const start = Math.max(now, nextDrop);
        nextDrop = start + 420 + Math.random() * 200;
        await new Promise(resolve => setTimeout(resolve, start - now));
        if (stopped) return;
        const index = placed.length;
        const photo = createPhotoData(image.src, index, placed);
        photo.ratio = image.naturalWidth / image.naturalHeight;
        if (mobile) Object.assign(photo, mobileLanding(photo, placed, stage.current));
        photo.duration = 1.75 + Math.random() * 0.35;
        placed.push(photo);
        setPhotoItems([...placed]);
      }
    }

    const loaders = Array.from({ length: Math.min(3, photos.length) }, load);
    Promise.all(loaders).then(() => {
      if (!stopped && placed.length) setLoadedBatch(photos);
    });
    return () => {
      stopped = true;
      pending.forEach(image => image.removeAttribute("src"));
    };
  }, [photos]);

  useEffect(() => {
    let previous = window.innerWidth;
    function relayout() {
      if (previous === window.innerWidth) return;
      previous = window.innerWidth;
      setPhotoItems([]);
      setFailed(0);
      setPhotos(current => current && [...current]);
    }
    window.addEventListener("resize", relayout);
    return () => window.removeEventListener("resize", relayout);
  }, []);

  const [uploading, setUploading] = useState(false);
  const [notice, setNotice] = useState("");
  const [round, setRound] = useState(0);
  const recent = useRef([]);
  const [signedIn, setSignedIn] = useState(false);

  useEffect(() => {
    let active = true;
    let request = 0;
    async function refresh(force = false) {
      const id = ++request;
      let list;
      try {
        const data = await readGallery();
        if (!active || request !== id) return;
        list = data.photos;
        setSignedIn(data.loggedIn);
        setNotice("");
        if (!force && list.map(i => i.id).join() === recent.current?.map(i => i.id).join()) return;
        recent.current = list;
      } catch {
        if (!active || request !== id) return;
        list = recent.current || [];
        setNotice("暂时无法更新照片，重新播放可重试");
      }
      const sources = list.map(item => item.src);
      setFailed(0);
      setPhotoItems([]);
      setPhotos([...sources.slice(0, 3), ...shuffleArray(sources.slice(3))]);
    }
    refresh(true);
    const stop = watchGallery(() => refresh());
    return () => { active = false; stop(); };
  }, [round]);

  const handleRestart = () => setRound(value => value + 1);

  useEffect(() => {
    if (!autoReplay || !photos || loadedBatch !== photos || !photoItems.length) return;
    let cancelled = false;
    let timer;
    // Wait for the actual falls, including any delayed by image decoding.
    const falls = Array.from(stage.current.querySelectorAll(".falling-photo"))
      .flatMap(node => node.getAnimations().map(animation => animation.finished));
    Promise.allSettled(falls).then(() => {
      if (cancelled) return;
      timer = setTimeout(() => {
        const shown = new Set(photoItems.map(item => item.src));
        const remaining = photos.filter(src => !shown.has(new URL(src, document.baseURI).href));
        // Rotate unseen photos to the front before reusing this batch.
        setFailed(0);
        setPhotoItems([]);
        setPhotos([...remaining, ...shuffleArray([...shown])]);
      }, 2000);
    });
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [autoReplay, loadedBatch, photos, photoItems, round]);

  async function handleUpload(event) {
    const files = Array.from(event.target.files);
    event.target.value = "";
    if (!files.length || uploading) return;
    setUploading(true);
    let saved = 0;
    try {
      for (const file of files) {
        await uploadImage(file);
        saved++;
      }
    } catch (error) {
      const reason = error.response?.status === 413 ? "图片超过服务器上传限制" :
        error.response?.data?.detail || error.message;
      alert(`已上传 ${saved} 张。${reason}`);
    } finally {
      setUploading(false);
      if (saved) handleRestart();
    }
  }


  // 页面
  // ========================================

  return (

    <div
      className="photography-page"
    >


      {/* ================================ */}
      {/* 背景霓虹 */}
      {/* ================================ */}

      <div
        className="photo-glow photo-glow-1"
      />

      <div
        className="photo-glow photo-glow-2"
      />

      <div
        className="photo-glow photo-glow-3"
      />

      <div
        className="photo-glow photo-glow-4"
      />


      {/* ================================ */}
      {/* 页面标题 */}
      {/* ================================ */}

      <header
        className="photography-header"
      >

        <h1>
          📷 照片墙
        </h1>

        <p>
          Memories · Moments · Life
        </p>

      </header>


      {/* ================================ */}
      {/* 照片区域 */}
      {/* ================================ */}

      <main
        ref={stage}
        className="photo-stage"
      >

        {(!photos || photos.length > 0) && photoItems.length === 0 && (
          <div className="wall-progress" role="status">
            {failed === photos?.length ? "照片加载失败，请点击重新播放" : "正在准备照片…"}
          </div>
        )}

        {photoItems.map(
          (photo) => (

            <div
              key={photo.id}

              className="falling-photo"

              style={{

                "--u": photo.u,
                "--v": photo.v,
                "--ratio": photo.ratio,
                "--fall-time": `${photo.duration}s`,
                "--photo-left":
                  `${photo.left}%`,

                "--photo-top":
                  `${photo.top}%`,

                "--photo-width":
                  `${photo.width}px`,

                "--photo-rotate":
                  `${photo.rotate}deg`,

                "--photo-z":
                  photo.zIndex,
              }}
            >

              <div
                className="photo-card"
              >

                <img
                  src={photo.src}
                  alt="照片"
                  draggable="false"
                />

              </div>

            </div>

          )
        )}


        {/* ============================== */}
        {/* 没有照片 */}
        {/* ============================== */}

        {photos?.length === 0 &&
          photoItems.length === 0 && (

            <div
              className="empty-photo"
            >

              <div
                className="empty-icon"
              >
                📷
              </div>

              <h2>
                还没有照片
              </h2>

              <p>
                点击上传照片，添加第一张回忆
              </p>

            </div>

          )}

      </main>


      {/* ================================ */}
      {/* 照片墙工具栏 */}
      {/* ================================ */}

      <div
        className="photo-controls"
      >


        {notice && <span role="status" className="wall-notice">{notice}</span>}
        <Link className="photo-control-button photo-guide-link" to="/files">
          <span aria-hidden="true">▦</span> 文件中心
        </Link>
        {/* 上传 */}

        {!signedIn ? <Link className="photo-control-button photo-guide-link" to="/?next=files">
          <span aria-hidden="true">＋</span> 登录上传
        </Link> : <label
          className="photo-control-button"
        >

          <span>
            ＋
          </span>

          <span>
            {uploading ? "上传中…" : "上传照片"}
          </span>

          <input
            type="file"
            disabled={uploading}
            accept="image/jpeg,image/png,image/webp,image/gif"
            multiple
            onChange={
              handleUpload
            }
          />

        </label>}


        {/* 重新播放 */}

        <button
          className="photo-control-button"
          onClick={
            handleRestart
          }
        >

          <span>
            ↻
          </span>

          <span>
            重新播放
          </span>

        </button>

        <button
          type="button"
          className="photo-control-button wall-replay"
          role="switch"
          aria-checked={autoReplay}
          onClick={() => setAutoReplay(value => !value)}
        >
          <span className="wall-switch" aria-hidden="true" />
          <span>自动重播</span>
        </button>

        <Link className="photo-control-button photo-guide-link" to="/guide">
          <span aria-hidden="true">←</span>
          <span>返回导航页</span>
        </Link>


      </div>

    </div>
  );
}
