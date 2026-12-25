import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowLeftOutlined, CameraOutlined, CloudUploadOutlined, DeleteOutlined, SearchOutlined, CloseOutlined, ExpandOutlined } from "@ant-design/icons";
import api from "../api/axios";
import { readGallery, watchGallery, uploadImage, notifyGallery } from "../api/gallery";
import "./files.css";

function size(bytes) {
  return bytes < 1048576 ? Math.ceil(bytes / 1024) + " KB" : (bytes / 1048576).toFixed(1) + " MB";
}

function PhotoDialog({ item, mode, close, removed }) {
  const ref = useRef(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    const dialog = ref.current;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  async function confirm() {
    setBusy(true);
    try {
      await api.delete("/api/gallery/" + item.id);
      notifyGallery();
      removed(item.id);
    } catch (e) {
      setError(e.response?.data?.detail || "删除失败，请重试");
      setBusy(false);
    }
  }
  return <dialog className={'library-dialog ' + mode} ref={ref} aria-label={mode === "remove" ? "删除照片" : "查看原图"}
    onCancel={e => { e.preventDefault(); if (!busy) close(); }}>
    {mode === "remove" ? <>
      <img src={item.src} alt="" className="remove-thumb" />
      <h2>确认删除这张照片？</h2>
      <strong>{item.name}</strong>
      <p>照片将从文件中心和所有人的照片墙移除，原图会移入服务器回收目录。</p>
      <div className="library-row">
        <button disabled={busy} onClick={close}>取消</button>
        <button disabled={busy} className="danger" onClick={confirm}>{busy ? "删除中…" : "确认删除"}</button>
      </div>
    </> : <>
      <div className="library-row">
        <strong>{item.name}</strong>
        {item.loggedIn ? <a href={item.original} target="_blank" rel="noreferrer">新窗口查看</a> : <Link to="/?next=files">登录查看原图</Link>}
        <button aria-label="关闭" onClick={close}><CloseOutlined /></button>
      </div>
      <img className="full-photo" alt={item.name} src={item.loggedIn ? item.original : item.src} onError={() => setError("原图读取失败，请重新登录或刷新列表。")} />
    </>}
    {error && <p role="alert">{error}</p>}
  </dialog>;
}

export default function Files() {
  const [items, setItems] = useState(null);
  const [loggedIn, setLoggedIn] = useState(false);
  const [query, setQuery] = useState("");
  const [dialog, show] = useState(null);
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const picker = useRef(null);
  const request = useRef(0);
  const refresh = useCallback(async () => {
    const id = ++request.current;
    try {
      const data = await readGallery();
      if (id === request.current) {
        setItems(data.photos);
        setLoggedIn(data.loggedIn);
      }
    } catch {
      if (id === request.current) setStatus("图片清单暂时无法读取，请稍后刷新");
    }
  }, []);
  useEffect(() => {
    queueMicrotask(refresh);
    return watchGallery(refresh);
  }, [refresh]);

  async function upload(event) {
    const files = [...event.target.files];
    event.target.value = "";
    if (!files.length) return;
    let count = 0;
    setBusy(true);
    try {
      for (const file of files) {
        setStatus(`正在上传 ${count + 1} / ${files.length}`);
        await uploadImage(file);
        count++;
      }
      setStatus(`已上传 ${count} 张，照片墙已同步`);
    } catch (e) {
      setStatus(`已上传 ${count} 张。${e.response?.data?.detail || e.message}`);
    } finally {
      await refresh();
      setBusy(false);
    }
  }

  const list = (items || []).filter(i => i.name.toLowerCase().includes(query.trim().toLowerCase()));
  return <main className="library">
    <div className="library-shell">
      <nav className="library-row">
        <Link to="/guide"><ArrowLeftOutlined /> 返回导航页</Link>
        <Link to="/photography"><CameraOutlined /> 照片墙</Link>
      </nav>
      <header><h1>文件中心</h1><p>Memories · Moments · Life</p></header>
      <section className="library-toolbar">
        <strong>全部照片 <small>{items?.length ?? "…"}</small></strong>
        <label><SearchOutlined /><input type="search" placeholder="搜索文件名" aria-label="搜索文件名" value={query} onChange={e => setQuery(e.target.value)}/></label>
        <input ref={picker} type="file" hidden multiple accept="image/jpeg,image/png,image/gif,image/webp" onChange={upload}/>
        {loggedIn ? <button className="upload" disabled={busy} onClick={() => picker.current.click()}><CloudUploadOutlined /> 上传照片</button>
          : <Link className="upload" to="/?next=files">登录管理</Link>}
      </section>
      <p role="status">{status || (items && !loggedIn ? "登录后可查看原图、上传和管理照片" : "")}</p>
      <section className="library-grid">
        {list.map(item => <article key={item.id}>
          <button className="thumb" aria-label={(loggedIn ? "查看原图 " : "预览 ") + item.name} onClick={() => show({ item, mode:"view" })}>
            <img loading="lazy" src={item.src} alt={item.name} />
            <ExpandOutlined />
          </button>
          <div className="library-meta">
            <strong title={item.name}>{item.name}</strong>
            <small>{size(item.size)}</small>
            {loggedIn ? <button onClick={() => show({item,mode:"view"})}>查看原图</button> : <Link to="/?next=files">登录查看原图</Link>}
            {item.deletable && <button className="trash" aria-label={"删除 " + item.name} onClick={() => show({item,mode:"remove"})}><DeleteOutlined /> 删除</button>}
          </div>
        </article>)}
      </section>
      {!list.length && <p>{!items ? (status ? "" : "正在读取照片…") : query ? "没有匹配的文件" : "还没有照片"}</p>}
      {dialog && <PhotoDialog {...dialog} close={() => show(null)} removed={id => {
        show(null);
        setItems(prev => prev.filter(item => item.id !== id));
        setStatus("已移入回收目录，照片墙已同步");
        refresh();
      }}/>}
    </div>
  </main>;
}
