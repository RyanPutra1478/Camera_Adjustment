import React, { useState, useEffect, useRef, useCallback } from "react";
import "./CameraFilter.css";
import { useFilters } from "./hooks/useFilters";
import {
  useCamera,
  VIRTUAL_DEVICE_ID,
  UPLOADED_IMAGE_ID,
} from "./hooks/useCamera";
import { WebGLCanvas, WebGLCanvasFinal } from "./components/WebGLCanvas";

const SERVER_URL = `ws://localhost:8080`;

const downloadImage = (base64Data, filename) => {
  const link = document.createElement("a");
  link.href = base64Data;
  link.download = filename;

  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  console.log(`Downloading snapshot: ${filename}`);
};

const CameraFilter = () => {
  const { filters, handleFilterChange, filtersRef, resetFilters } =
    useFilters();
  const {
    videoRef,
    devices,
    selectedDeviceId,
    error,
    isLoading,
    handleDeviceChange,
  } = useCamera();

  const hpImageRef = useRef(null);
  const uploadedImageRef = useRef(null);
  const wsRef = useRef(null);
  const highResCanvasRef = useRef();

  const [serverIp, setServerIp] = useState("Connecting...");
  const [isFlashing, setIsFlashing] = useState(false);

  const sendSliderToHP = useCallback((currentFilters) => {
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(
        JSON.stringify({ source: "web", payload: currentFilters })
      );
    }
  }, []);

  useEffect(() => {
    sendSliderToHP(filtersRef.current);
  }, [filters, sendSliderToHP, filtersRef]);

  const [lastSnapshotTime, setLastSnapshotTime] = useState(0);

  const [snapshotStatus, setSnapshotStatus] = useState("");

  const [reconnectKey, setReconnectKey] = useState(0);

  const handleReSync = () => {
    setSnapshotStatus("Re-syncing...");
    setReconnectKey(prev => prev + 1);
  };

  useEffect(() => {
    console.log(`[WS] Connecting to ${SERVER_URL}...`);
    const ws = new WebSocket(SERVER_URL);
    wsRef.current = ws;

    ws.onopen = () => {
      console.log("[WS] Connected to server.");
      setServerIp("Requesting IP...");
      sendSliderToHP(filtersRef.current);
      ws.send(JSON.stringify({ source: "web", type: "REQUEST_IP" }));
    };

    ws.onmessage = (event) => {
      try {
        const data = JSON.parse(event.data);

        if (data.source === "server" && data.type === "SERVER_IP") {
          setServerIp(data.payload);
          setSnapshotStatus("");
        } else if (data.source === "hp" && (data.type === "raw_snapshot" || data.type === "snapshot")) {
          const payloadSize = data.payload.length;
          console.log(`[WS] Received snapshot from HP: ${payloadSize} characters`);
          setSnapshotStatus(`Receiving ${Math.round(payloadSize/1024)}KB...`);
          
          if (hpImageRef.current) {
            let src = data.payload;
            if (src && !src.startsWith('data:')) {
              src = `data:image/jpeg;base64,${src}`;
            }
            
            hpImageRef.current.onload = () => {
              console.log("[WS] HP Image loaded into DOM element.");
              setSnapshotStatus("Snapshot Loaded!");
              setLastSnapshotTime(Date.now());
              
              if (selectedDeviceId !== VIRTUAL_DEVICE_ID) {
                console.log("[WS] Auto-switching to HP Camera source.");
                setSelectedDeviceId(VIRTUAL_DEVICE_ID);
              }
              
              setTimeout(() => setSnapshotStatus(""), 2000);
            };
            hpImageRef.current.onerror = (e) => {
                console.error("[WS] Image Load Error:", e);
                setSnapshotStatus("Load Error");
            };
            hpImageRef.current.src = src;
          }
        }
      } catch (e) {
        console.error("[WS] Message error:", e);
      }
    };

    ws.onclose = () => {
      console.log("Disconnected from WebSocket server.");
      setServerIp("Disconnected");
    };
    ws.onerror = (err) => {
      console.error("WebSocket Error:", err);
      setServerIp("Error");
    };

    return () => {
      ws.close();
      wsRef.current = null;
    };
  }, [sendSliderToHP, filtersRef, reconnectKey]);

  const handleFileChange = (event) => {
    const file = event.target.files[0];
    if (file && file.type.startsWith("image/")) {
      const reader = new FileReader();
      reader.onload = (e) => {
        if (uploadedImageRef.current) {
          uploadedImageRef.current.src = e.target.result;
          uploadedImageRef.current.onload = () => {
            handleDeviceChange({ target: { value: UPLOADED_IMAGE_ID } });
          };
        }
      };
      reader.readAsDataURL(file);
    }
  };

  const handleCapture = () => {
    const highResCanvas = highResCanvasRef.current;
    if (!highResCanvas) {
      console.error("Canvas high-res tidak ditemukan");
      return;
    }

    // Trigger flash animation
    setIsFlashing(true);
    setTimeout(() => setIsFlashing(false), 500);

    const dataURL = highResCanvas.toDataURL("image/jpeg", 0.95);
    const timestamp = new Date().toISOString().replace(/:/g, "-");
    downloadImage(dataURL, `capture_${timestamp}.jpg`);
  };

  const [aspectRatio, setAspectRatio] = useState(16 / 9);

  useEffect(() => {
    const updateRatio = () => {
      if (selectedDeviceId === VIRTUAL_DEVICE_ID && hpImageRef.current) {
        const { naturalWidth, naturalHeight } = hpImageRef.current;
        if (naturalHeight > 0) setAspectRatio(naturalWidth / naturalHeight);
      } else if (selectedDeviceId === UPLOADED_IMAGE_ID && uploadedImageRef.current) {
        const { naturalWidth, naturalHeight } = uploadedImageRef.current;
        if (naturalHeight > 0) setAspectRatio(naturalWidth / naturalHeight);
      } else if (videoRef.current) {
        const { videoWidth, videoHeight } = videoRef.current;
        if (videoHeight > 0) setAspectRatio(videoWidth / videoHeight);
      }
    };

    const interval = setInterval(updateRatio, 1000);
    return () => clearInterval(interval);
  }, [selectedDeviceId]);

  return (
    <div className="app-container">
      <header className="header">
        <div>
          <h1 className="h1">Studio Cam</h1>
          <p className="p">Professional Real-time Filter System</p>
        </div>
        <div className="header-meta">
          <div className="status-badge">Live</div>
        </div>
      </header>

      <main className="main-layout">
        <section className="preview-container">
          <div className="canvas-wrapper" style={{ aspectRatio: aspectRatio }}>
            <div className={`flash-overlay ${isFlashing ? "flash-active" : ""}`} />
            
            {isLoading && <div className="overlay">Loading Camera...</div>}
            {error && <div className="overlay error-text">Error: {error}</div>}

            <WebGLCanvas
              videoRef={videoRef}
              hpImageRef={hpImageRef}
              uploadedImageRef={uploadedImageRef}
              selectedDeviceId={selectedDeviceId}
              filters={filters}
              lastSnapshotTime={lastSnapshotTime}
            />

            <WebGLCanvasFinal
              ref={highResCanvasRef}
              videoRef={videoRef}
              hpImageRef={hpImageRef}
              uploadedImageRef={uploadedImageRef}
              selectedDeviceId={selectedDeviceId}
              filters={filters}
              lastSnapshotTime={lastSnapshotTime}
            />
          </div>

          <div className="capture-btn-container">
            <button className="capture-button" onClick={handleCapture} title="Capture Image" />
          </div>

          {/* Hidden Elements */}
          <video ref={videoRef} style={{ display: "none" }} playsInline autoPlay muted />
          <img ref={hpImageRef} style={{ display: "none" }} alt="HP Snapshot" />
          <img ref={uploadedImageRef} style={{ display: "none" }} alt="Uploaded Static" />
        </section>

        <aside className="controls-container">
          <div className="control-section">
            <h2 className="h2">Input Source</h2>
            <select
              value={selectedDeviceId}
              onChange={handleDeviceChange}
              className="select"
              disabled={devices.length === 0}
            >
              {devices.map((device) => (
                <option key={device.deviceId} value={device.deviceId}>
                  {device.label || `Camera ${devices.indexOf(device) + 1}`}
                </option>
              ))}
            </select>

            {selectedDeviceId === UPLOADED_IMAGE_ID && (
              <label className="upload-button">
                Upload Image
                <input
                  type="file"
                  accept="image/*"
                  style={{ display: "none" }}
                  onChange={handleFileChange}
                />
              </label>
            )}

            {selectedDeviceId === VIRTUAL_DEVICE_ID && (
              <div className="ip-display">
                <span>Remote IP:</span>
                <strong>{serverIp}</strong>
                {snapshotStatus && (
                  <div className="snapshot-status-toast">
                    {snapshotStatus}
                  </div>
                )}
                <button 
                  className="resync-button"
                  onClick={handleReSync}
                  title="Refresh WebSocket Connection"
                >
                  Refresh Connection
                </button>
              </div>
            )}
          </div>

          <div className="control-section">
            <h2 className="h2">Post Processing</h2>
            <div className="controls-grid">
              {Object.keys(filters).map((key) => {
                const props = {
                  brightness: { min: 0, max: 200, unit: "%" },
                  contrast: { min: 0, max: 200, unit: "%" },
                  saturation: { min: 0, max: 200, unit: "%" },
                  hue: { min: 0, max: 360, unit: "°" },
                  temperature: { min: -100, max: 100, unit: "" },
                  tint: { min: -100, max: 100, unit: "" },
                  vibrance: { min: -100, max: 100, unit: "" },
                  sharpness: { min: 0, max: 100, unit: "" },
                }[key];
                return (
                  <div key={key} className="control-group">
                    <label className="label">
                      <span>{key.charAt(0).toUpperCase() + key.slice(1)}</span>
                      <span>{filters[key]}{props.unit}</span>
                    </label>
                    <input
                      type="range"
                      className="camera-processor-slider"
                      name={key}
                      min={props.min}
                      max={props.max}
                      value={filters[key]}
                      onChange={handleFilterChange}
                    />
                  </div>
                );
              })}
            </div>
          </div>

          <div className="control-section" style={{ marginTop: "auto" }}>
            <button className="reset-button" onClick={resetFilters}>
              Reset All Adjustments
            </button>
          </div>
        </aside>
      </main>
    </div>
  );
};

export default CameraFilter;
