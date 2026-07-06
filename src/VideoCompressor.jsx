import { useState, useRef, useCallback } from "react";

const formatSize = (bytes) => {
  if (!bytes) return "0 B";
  if (bytes < 1024) return bytes + " B";
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + " KB";
  return (bytes / (1024 * 1024)).toFixed(2) + " MB";
};

const formatDuration = (secs) => {
  const m = Math.floor(secs / 60);
  const s = Math.floor(secs % 60);
  return `${m}:${s.toString().padStart(2, "0")}`;
};

export default function VideoCompressor() {
  const [video, setVideo] = useState(null);
  const [dragging, setDragging] = useState(false);
  const [quality, setQuality] = useState(70);
  const [resolution, setResolution] = useState("original");
  const [status, setStatus] = useState("idle"); // idle | compressing | done | error
  const [progress, setProgress] = useState(0);
  const [result, setResult] = useState(null);
  const [errorMsg, setErrorMsg] = useState("");
  const fileInputRef = useRef();
  const videoRef = useRef();
  const canvasRef = useRef();
  const animFrameRef = useRef();
  const mediaRecorderRef = useRef();
  const chunksRef = useRef([]);

  const handleFile = (file) => {
    if (!file || !file.type.startsWith("video/")) {
      setErrorMsg("Please upload a valid video file.");
      return;
    }
    if (file.size > 500 * 1024 * 1024) {
      setErrorMsg("File too large. Max 500 MB.");
      return;
    }
    setErrorMsg("");
    setResult(null);
    setStatus("idle");
    const url = URL.createObjectURL(file);
    const vid = document.createElement("video");
    vid.src = url;
    vid.onloadedmetadata = () => {
      setVideo({
        file,
        url,
        name: file.name,
        size: file.size,
        duration: vid.duration,
        width: vid.videoWidth,
        height: vid.videoHeight,
      });
    };
  };

  const onDrop = useCallback((e) => {
    e.preventDefault();
    setDragging(false);
    const file = e.dataTransfer.files[0];
    handleFile(file);
  }, []);

  const onDragOver = (e) => { e.preventDefault(); setDragging(true); };
  const onDragLeave = () => setDragging(false);

  const getScaledDims = (w, h) => {
    if (resolution === "original") return [w, h];
    if (resolution === "1080p") return w > 1920 ? [1920, Math.round(h * 1920 / w)] : [w, h];
    if (resolution === "720p") return w > 1280 ? [1280, Math.round(h * 1280 / w)] : [w, h];
    if (resolution === "480p") return w > 854 ? [854, Math.round(h * 854 / w)] : [w, h];
    if (resolution === "360p") return w > 640 ? [640, Math.round(h * 640 / w)] : [w, h];
    return [w, h];
  };

  const compress = async () => {
    if (!video) return;
    setStatus("compressing");
    setProgress(0);
    chunksRef.current = [];

    const vid = document.createElement("video");
    vid.src = video.url;
    vid.muted = true;
    vid.playsInline = true;

    await new Promise((res) => { vid.onloadedmetadata = res; });

    const [tw, th] = getScaledDims(video.width, video.height);
    const canvas = canvasRef.current;
    canvas.width = tw;
    canvas.height = th;
    const ctx = canvas.getContext("2d");

    const stream = canvas.captureStream(30);
    const audioBitsPerSecond = quality > 60 ? 128000 : quality > 30 ? 96000 : 64000;
    const videoBitsPerSecond = Math.round((quality / 100) * 5000000);

    let mr;
    const mimeTypes = [
      "video/webm;codecs=vp9",
      "video/webm;codecs=vp8",
      "video/webm",
    ];
    const mime = mimeTypes.find((m) => MediaRecorder.isTypeSupported(m)) || "video/webm";

    try {
      mr = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond, audioBitsPerSecond });
    } catch {
      mr = new MediaRecorder(stream);
    }
    mediaRecorderRef.current = mr;

    mr.ondataavailable = (e) => { if (e.data.size > 0) chunksRef.current.push(e.data); };
    mr.onstop = () => {
      const blob = new Blob(chunksRef.current, { type: mime });
      const url = URL.createObjectURL(blob);
      const savings = Math.max(0, Math.round((1 - blob.size / video.size) * 100));
      setResult({ blob, url, size: blob.size, mime, savings, width: tw, height: th });
      setStatus("done");
      setProgress(100);
      cancelAnimationFrame(animFrameRef.current);
    };

    mr.start(500);
    vid.currentTime = 0;
    await new Promise((res) => { vid.onseeked = res; vid.currentTime = 0; });

    const draw = () => {
      if (vid.ended || vid.paused) return;
      ctx.drawImage(vid, 0, 0, tw, th);
      const p = Math.min(99, Math.round((vid.currentTime / video.duration) * 100));
      setProgress(p);
      animFrameRef.current = requestAnimationFrame(draw);
    };

    vid.onended = () => { mr.stop(); };
    vid.play();
    draw();
  };

  const download = () => {
    if (!result) return;
    const ext = result.mime.includes("mp4") ? "mp4" : "webm";
    const a = document.createElement("a");
    a.href = result.url;
    a.download = video.name.replace(/\.[^.]+$/, "") + "_compressed." + ext;
    a.click();
  };

  const reset = () => {
    setVideo(null);
    setResult(null);
    setStatus("idle");
    setProgress(0);
    setErrorMsg("");
    cancelAnimationFrame(animFrameRef.current);
  };

  return (
    <div style={{ fontFamily: "'DM Sans', 'Segoe UI', sans-serif", minHeight: "100vh", background: "#0a0a0f", color: "#e8e8f0", padding: "2rem 1rem" }}>
      <canvas ref={canvasRef} style={{ display: "none" }} />

      {/* Header */}
      <div style={{ maxWidth: 700, margin: "0 auto 2.5rem" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 14, marginBottom: 6 }}>
          <div style={{ width: 40, height: 40, borderRadius: 12, background: "linear-gradient(135deg, #6c63ff 0%, #3ecfb5 100%)", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 20 }}>
            ▶
          </div>
          <div>
            <h1 style={{ margin: 0, fontSize: 26, fontWeight: 700, letterSpacing: -0.5, color: "#fff" }}>Video Compressor</h1>
            <p style={{ margin: 0, fontSize: 13, color: "#8888aa" }}>Client-side · No upload · Privacy-first</p>
          </div>
        </div>
      </div>

      <div style={{ maxWidth: 700, margin: "0 auto", display: "flex", flexDirection: "column", gap: 20 }}>

        {/* Drop Zone */}
        {!video && (
          <div
            onDrop={onDrop}
            onDragOver={onDragOver}
            onDragLeave={onDragLeave}
            onClick={() => fileInputRef.current.click()}
            style={{
              border: `2px dashed ${dragging ? "#6c63ff" : "#2a2a3f"}`,
              borderRadius: 18,
              padding: "3.5rem 2rem",
              textAlign: "center",
              cursor: "pointer",
              background: dragging ? "rgba(108,99,255,0.07)" : "#111120",
              transition: "all 0.2s",
            }}
          >
            <div style={{ fontSize: 48, marginBottom: 12 }}>🎬</div>
            <p style={{ margin: "0 0 6px", fontWeight: 600, fontSize: 17, color: "#e0e0ff" }}>
              Drag & drop your video here
            </p>
            <p style={{ margin: "0 0 20px", fontSize: 13, color: "#5f5f80" }}>
              MP4, WebM, MOV, AVI · Up to 500 MB
            </p>
            <button style={{
              background: "linear-gradient(135deg, #6c63ff, #3ecfb5)",
              border: "none",
              borderRadius: 10,
              padding: "10px 24px",
              color: "#fff",
              fontWeight: 600,
              fontSize: 14,
              cursor: "pointer",
            }}>
              Browse Files
            </button>
            <input ref={fileInputRef} type="file" accept="video/*" style={{ display: "none" }} onChange={(e) => handleFile(e.target.files[0])} />
          </div>
        )}

        {errorMsg && (
          <div style={{ background: "#2a1020", border: "1px solid #7a2040", borderRadius: 12, padding: "12px 16px", color: "#ff6b8a", fontSize: 14 }}>
            ⚠ {errorMsg}
          </div>
        )}

        {/* Video Info + Controls */}
        {video && (
          <div style={{ background: "#111120", borderRadius: 18, border: "1px solid #1e1e35", overflow: "hidden" }}>
            {/* Preview */}
            <video
              ref={videoRef}
              src={video.url}
              controls
              style={{ width: "100%", maxHeight: 280, background: "#000", display: "block" }}
            />
            {/* Meta */}
            <div style={{ padding: "1rem 1.25rem", borderBottom: "1px solid #1e1e35" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: 8 }}>
                <div>
                  <p style={{ margin: 0, fontWeight: 600, fontSize: 15, color: "#e0e0ff", wordBreak: "break-all" }}>{video.name}</p>
                  <p style={{ margin: "4px 0 0", fontSize: 13, color: "#6060a0" }}>
                    {formatDuration(video.duration)} · {video.width}×{video.height} · {formatSize(video.size)}
                  </p>
                </div>
                <button onClick={reset} style={{ background: "transparent", border: "1px solid #2a2a4f", borderRadius: 8, padding: "5px 12px", color: "#8080c0", fontSize: 13, cursor: "pointer" }}>
                  ✕ Remove
                </button>
              </div>
            </div>

            {/* Settings */}
            <div style={{ padding: "1.25rem" }}>
              <div style={{ marginBottom: 20 }}>
                <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 8 }}>
                  <label style={{ fontSize: 13, fontWeight: 600, color: "#a0a0c0" }}>QUALITY</label>
                  <span style={{ fontSize: 15, fontWeight: 700, color: quality > 60 ? "#3ecfb5" : quality > 30 ? "#f0b429" : "#ff6b6b" }}>
                    {quality}%
                  </span>
                </div>
                <input
                  type="range" min={10} max={90} step={1} value={quality}
                  onChange={(e) => setQuality(+e.target.value)}
                  style={{ width: "100%", accentColor: "#6c63ff", height: 4, cursor: "pointer" }}
                />
                <div style={{ display: "flex", justifyContent: "space-between", marginTop: 4, fontSize: 11, color: "#40405a" }}>
                  <span>Smaller file</span><span>Higher quality</span>
                </div>
              </div>

              <div style={{ marginBottom: 20 }}>
                <label style={{ fontSize: 13, fontWeight: 600, color: "#a0a0c0", display: "block", marginBottom: 8 }}>RESOLUTION</label>
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                  {["original", "1080p", "720p", "480p", "360p"].map((r) => (
                    <button
                      key={r}
                      onClick={() => setResolution(r)}
                      style={{
                        background: resolution === r ? "linear-gradient(135deg, #6c63ff, #3ecfb5)" : "transparent",
                        border: `1px solid ${resolution === r ? "transparent" : "#2a2a4f"}`,
                        borderRadius: 8,
                        padding: "6px 14px",
                        color: resolution === r ? "#fff" : "#6060a0",
                        fontWeight: resolution === r ? 700 : 400,
                        fontSize: 13,
                        cursor: "pointer",
                        transition: "all 0.15s",
                      }}
                    >
                      {r === "original" ? "Original" : r}
                    </button>
                  ))}
                </div>
              </div>

              {/* Estimate */}
              <div style={{ background: "#0d0d1a", borderRadius: 12, padding: "12px 16px", marginBottom: 20, display: "flex", gap: 24, flexWrap: "wrap" }}>
                {[
                  { label: "Original", val: formatSize(video.size) },
                  { label: "Est. reduction", val: `~${Math.round((1 - quality / 100) * 60 + 10)}%` },
                  { label: "Resolution", val: resolution === "original" ? `${video.width}×${video.height}` : resolution },
                ].map(({ label, val }) => (
                  <div key={label}>
                    <p style={{ margin: 0, fontSize: 11, color: "#40405a", textTransform: "uppercase", letterSpacing: 0.5 }}>{label}</p>
                    <p style={{ margin: "2px 0 0", fontSize: 16, fontWeight: 700, color: "#c0c0e0" }}>{val}</p>
                  </div>
                ))}
              </div>

              <button
                onClick={compress}
                disabled={status === "compressing"}
                style={{
                  width: "100%",
                  padding: "14px",
                  background: status === "compressing"
                    ? "linear-gradient(135deg, #3a3860, #206060)"
                    : "linear-gradient(135deg, #6c63ff, #3ecfb5)",
                  border: "none",
                  borderRadius: 12,
                  color: "#fff",
                  fontWeight: 700,
                  fontSize: 16,
                  cursor: status === "compressing" ? "not-allowed" : "pointer",
                  transition: "opacity 0.2s",
                  letterSpacing: 0.3,
                }}
              >
                {status === "compressing" ? `Compressing… ${progress}%` : "⚡ Compress Video"}
              </button>
            </div>
          </div>
        )}

        {/* Progress Bar */}
        {status === "compressing" && (
          <div style={{ background: "#111120", borderRadius: 12, border: "1px solid #1e1e35", padding: "1rem 1.25rem" }}>
            <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 8, fontSize: 13, color: "#8080a0" }}>
              <span>Processing frames…</span>
              <span style={{ fontWeight: 700, color: "#6c63ff" }}>{progress}%</span>
            </div>
            <div style={{ height: 6, background: "#1e1e35", borderRadius: 999, overflow: "hidden" }}>
              <div style={{ height: "100%", width: progress + "%", background: "linear-gradient(90deg, #6c63ff, #3ecfb5)", borderRadius: 999, transition: "width 0.3s" }} />
            </div>
          </div>
        )}

        {/* Result */}
        {status === "done" && result && (
          <div style={{ background: "#0d1a12", border: "1px solid #1e3a2a", borderRadius: 18, overflow: "hidden" }}>
            <div style={{ padding: "1rem 1.25rem", borderBottom: "1px solid #1e3a2a" }}>
              <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 12 }}>
                <span style={{ fontSize: 18 }}>✅</span>
                <span style={{ fontWeight: 700, fontSize: 16, color: "#3ecfb5" }}>Compression Complete!</span>
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 12 }}>
                {[
                  { label: "Original", val: formatSize(video.size), color: "#6060a0" },
                  { label: "Compressed", val: formatSize(result.size), color: "#3ecfb5" },
                  { label: "Saved", val: result.savings + "%", color: result.savings > 0 ? "#6cff9a" : "#ff6b6b" },
                ].map(({ label, val, color }) => (
                  <div key={label} style={{ background: "#0a120e", borderRadius: 10, padding: "10px 12px" }}>
                    <p style={{ margin: 0, fontSize: 11, color: "#3a5a4a", textTransform: "uppercase", letterSpacing: 0.5 }}>{label}</p>
                    <p style={{ margin: "4px 0 0", fontSize: 18, fontWeight: 800, color }}>{val}</p>
                  </div>
                ))}
              </div>
            </div>
            <div style={{ padding: "1rem 1.25rem" }}>
              <video src={result.url} controls style={{ width: "100%", borderRadius: 10, background: "#000", display: "block", marginBottom: 14 }} />
              <div style={{ display: "flex", gap: 10 }}>
                <button
                  onClick={download}
                  style={{
                    flex: 1,
                    padding: "12px",
                    background: "linear-gradient(135deg, #1e7a55, #3ecfb5)",
                    border: "none",
                    borderRadius: 10,
                    color: "#fff",
                    fontWeight: 700,
                    fontSize: 15,
                    cursor: "pointer",
                  }}
                >
                  ⬇ Download Video
                </button>
                <button
                  onClick={reset}
                  style={{
                    padding: "12px 20px",
                    background: "transparent",
                    border: "1px solid #2a2a4f",
                    borderRadius: 10,
                    color: "#8080c0",
                    fontWeight: 600,
                    fontSize: 14,
                    cursor: "pointer",
                  }}
                >
                  New
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Features strip */}
        {!video && (
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))", gap: 12 }}>
            {[
              { icon: "🔒", label: "100% Private", desc: "Runs in browser" },
              { icon: "⚡", label: "Fast", desc: "Canvas-based" },
              { icon: "🎛", label: "Adjustable", desc: "Quality & resolution" },
              { icon: "📥", label: "Download", desc: "One-click save" },
            ].map(({ icon, label, desc }) => (
              <div key={label} style={{ background: "#111120", border: "1px solid #1e1e35", borderRadius: 14, padding: "14px 14px" }}>
                <div style={{ fontSize: 22, marginBottom: 6 }}>{icon}</div>
                <p style={{ margin: 0, fontWeight: 700, fontSize: 13, color: "#c0c0e0" }}>{label}</p>
                <p style={{ margin: "2px 0 0", fontSize: 12, color: "#40405a" }}>{desc}</p>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
