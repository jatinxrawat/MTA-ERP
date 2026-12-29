import { useEffect, useRef, useState } from "react";
import { Check, RotateCcw, ZoomIn, ZoomOut } from "lucide-react";
import { Button, Modal } from "./ui/index.jsx";

function formatBytes(bytes) {
  if (!bytes) return "0 B";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

const PREVIEW_SIZE = 240;

/**
 * Reusable square image crop & auto-compression modal.
 * Accepts source images of ANY file size, crops interactively in the browser,
 * reduces resolution to `outputSize × outputSize`, and compresses to JPEG so
 * the uploaded photograph is always lightweight.
 */
export function ImageCropModal({
  file,
  title = "Crop Photograph",
  outputSize = 360,
  quality = 0.78,
  busy = false,
  error = "",
  onCancel,
  onConfirm,
}) {
  const [imgSrc, setImgSrc] = useState("");
  const [zoom, setZoom] = useState(1);
  const [offsetX, setOffsetX] = useState(0);
  const [offsetY, setOffsetY] = useState(0);
  const [processing, setProcessing] = useState(false);
  const [localError, setLocalError] = useState("");
  const [dims, setDims] = useState(null);
  const imgRef = useRef(null);
  const dragRef = useRef(null);

  useEffect(() => {
    if (!file) return;
    const url = URL.createObjectURL(file);
    setImgSrc(url);
    setZoom(1);
    setOffsetX(0);
    setOffsetY(0);
    setLocalError("");
    setDims(null);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  if (!file) return null;

  function onPointerDown(e) {
    e.currentTarget.setPointerCapture?.(e.pointerId);
    dragRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      origX: offsetX,
      origY: offsetY,
    };
  }

  function onPointerMove(e) {
    if (!dragRef.current) return;
    const dx = e.clientX - dragRef.current.startX;
    const dy = e.clientY - dragRef.current.startY;
    setOffsetX(Math.max(-180, Math.min(180, Math.round(dragRef.current.origX + dx))));
    setOffsetY(Math.max(-180, Math.min(180, Math.round(dragRef.current.origY + dy))));
  }

  function onPointerUp() {
    dragRef.current = null;
  }

  function resetCrop() {
    setZoom(1);
    setOffsetX(0);
    setOffsetY(0);
  }

  async function handleConfirm() {
    const img = imgRef.current;
    if (!img || !img.naturalWidth) {
      setLocalError("Image is still loading. Please try again.");
      return;
    }
    setProcessing(true);
    setLocalError("");
    try {
      const canvas = document.createElement("canvas");
      canvas.width = outputSize;
      canvas.height = outputSize;
      const ctx = canvas.getContext("2d");

      const iw = img.naturalWidth;
      const ih = img.naturalHeight;
      // Scale offsets from the 240px preview frame to the output canvas size
      const ratio = outputSize / PREVIEW_SIZE;
      const baseScale = Math.max(outputSize / iw, outputSize / ih) * zoom;
      const drawW = iw * baseScale;
      const drawH = ih * baseScale;
      const dx = (outputSize - drawW) / 2 + offsetX * ratio;
      const dy = (outputSize - drawH) / 2 + offsetY * ratio;

      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, outputSize, outputSize);
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(img, dx, dy, drawW, drawH);

      const encode = (q) =>
        new Promise((resolve) => canvas.toBlob((b) => resolve(b), "image/jpeg", q));

      let blob = await encode(quality);
      // Step down quality slightly if a very busy image is still above ~120 KB
      if (blob && blob.size > 120 * 1024) {
        blob = await encode(0.65);
      }
      if (blob && blob.size > 120 * 1024) {
        blob = await encode(0.55);
      }
      if (!blob) throw Error("Could not process cropped photograph.");

      const baseName = (file.name || "photo").replace(/\.[^.]+$/, "");
      const croppedFile = new File([blob], `${baseName}-cropped.jpg`, {
        type: "image/jpeg",
      });
      const dataUrl = canvas.toDataURL("image/jpeg", quality);

      await onConfirm({
        blob,
        file: croppedFile,
        dataUrl,
        sizeBytes: blob.size,
        width: outputSize,
        height: outputSize,
      });
    } catch (err) {
      setLocalError(err.message);
    } finally {
      setProcessing(false);
    }
  }

  const working = busy || processing;
  const shownError = error || localError;

  return (
    <Modal title={title} onClose={onCancel}>
      <div style={{ display: "grid", gap: 12, justifyItems: "center" }}>
        <div
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
          title="Drag to reposition photo"
          style={{
            width: PREVIEW_SIZE,
            height: PREVIEW_SIZE,
            borderRadius: 16,
            overflow: "hidden",
            border: "2px solid var(--accent)",
            position: "relative",
            background: "#0f172a",
            cursor: "grab",
            touchAction: "none",
            userSelect: "none",
          }}
        >
          {imgSrc && (
            <img
              ref={imgRef}
              src={imgSrc}
              alt="Crop preview"
              draggable={false}
              onLoad={(e) => {
                setDims({
                  w: e.currentTarget.naturalWidth,
                  h: e.currentTarget.naturalHeight,
                });
              }}
              style={{
                width: "100%",
                height: "100%",
                objectFit: "cover",
                pointerEvents: "none",
                transform: `translate(${offsetX}px, ${offsetY}px) scale(${zoom})`,
                transformOrigin: "center",
              }}
            />
          )}
        </div>

        <small className="muted" style={{ textAlign: "center" }}>
          Original: {formatBytes(file.size)}
          {dims ? ` (${dims.w}×${dims.h})` : ""} · Auto-resized to{" "}
          <strong>
            {outputSize}×{outputSize}
          </strong>{" "}
          JPEG (drag photo or use sliders)
        </small>

        <div className="actions" style={{ flexWrap: "wrap", justifyContent: "center" }}>
          <Button
            type="button"
            icon={ZoomOut}
            disabled={working}
            onClick={() => setZoom((z) => Math.max(1, Number((z - 0.15).toFixed(2))))}
          >
            Zoom Out
          </Button>
          <Button
            type="button"
            icon={ZoomIn}
            disabled={working}
            onClick={() => setZoom((z) => Math.min(3, Number((z + 0.15).toFixed(2))))}
          >
            Zoom In
          </Button>
          <Button type="button" icon={RotateCcw} disabled={working} onClick={resetCrop}>
            Reset
          </Button>
        </div>

        <div style={{ display: "grid", gap: 6, width: "100%" }}>
          <label style={{ fontSize: 12 }}>
            Zoom ({zoom.toFixed(2)}×)
            <input
              type="range"
              min={1}
              max={3}
              step={0.05}
              value={zoom}
              onChange={(e) => setZoom(Number(e.target.value))}
              style={{ width: "100%" }}
            />
          </label>
          <label style={{ fontSize: 12 }}>
            Horizontal ({offsetX}px)
            <input
              type="range"
              min={-150}
              max={150}
              value={offsetX}
              onChange={(e) => setOffsetX(Number(e.target.value))}
              style={{ width: "100%" }}
            />
          </label>
          <label style={{ fontSize: 12 }}>
            Vertical ({offsetY}px)
            <input
              type="range"
              min={-150}
              max={150}
              value={offsetY}
              onChange={(e) => setOffsetY(Number(e.target.value))}
              style={{ width: "100%" }}
            />
          </label>
        </div>

        {shownError && <p className="error" style={{ margin: 0 }}>{shownError}</p>}

        <div className="actions" style={{ justifyContent: "center" }}>
          <Button type="button" disabled={working} onClick={onCancel}>
            Cancel
          </Button>
          <Button
            type="button"
            kind="primary"
            icon={Check}
            disabled={working}
            onClick={handleConfirm}
          >
            {working ? "Compressing & uploading…" : "Crop & Upload"}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
