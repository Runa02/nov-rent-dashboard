import { ScanQrCode, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { resolveOrderQr } from "./orderQr.js";

const scanningMessage = "Arahkan kamera ke QR pesanan Ambil Sendiri.";

function cameraErrorMessage(error) {
  if (error.name === "NotAllowedError" || error.name === "SecurityError") {
    return "Izinkan akses kamera di pengaturan browser, lalu buka pemindai lagi.";
  }
  if (error.name === "NotFoundError") return "Kamera tidak ditemukan di perangkat ini.";
  return "Kamera tidak dapat digunakan. Tutup aplikasi lain yang memakai kamera, lalu coba lagi.";
}

function OrderQrDialog({ onClose }) {
  const dialogRef = useRef(null);
  const videoRef = useRef(null);
  const navigate = useNavigate();
  const [message, setMessage] = useState("Membuka kamera...");

  useEffect(() => {
    dialogRef.current.showModal();
  }, []);

  useEffect(() => {
    if (!navigator.mediaDevices?.getUserMedia) {
      setMessage("Kamera memerlukan browser yang mendukung akses kamera melalui HTTPS atau localhost.");
      return;
    }

    const dialog = dialogRef.current;
    const video = videoRef.current;
    let closed = false;
    let stream;
    let nextFrame;
    let lastCode = "";

    const stopCamera = () => {
      window.clearTimeout(nextFrame);
      stream?.getTracks().forEach((track) => track.stop());
      if (video.srcObject === stream) video.srcObject = null;
      stream = undefined;
    };

    const reportCameraError = (error) => {
      stopCamera();
      if (!closed) setMessage(cameraErrorMessage(error));
    };

    const startCamera = async () => {
      try {
        const { default: readQr } = await import("jsqr");
        if (closed) return;
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: "environment" } },
          audio: false,
        });
        if (closed) {
          stopCamera();
          return;
        }

        video.srcObject = stream;
        await video.play();
        if (closed) return;

        const canvas = document.createElement("canvas");
        const context = canvas.getContext("2d", { willReadFrequently: true });
        if (!context) throw new Error("Pemindai kamera tidak tersedia.");
        setMessage(scanningMessage);

        const scan = async () => {
          if (closed || !dialog.open) return;
          if (video.readyState >= 2 && video.videoWidth && video.videoHeight) {
            const scale = Math.min(1, 900 / Math.max(video.videoWidth, video.videoHeight));
            const width = Math.max(1, Math.round(video.videoWidth * scale));
            const height = Math.max(1, Math.round(video.videoHeight * scale));
            if (canvas.width !== width) canvas.width = width;
            if (canvas.height !== height) canvas.height = height;
            context.drawImage(video, 0, 0, width, height);
            const { data } = context.getImageData(0, 0, width, height);
            const code = readQr(data, width, height)?.data || "";

            if (code && code !== lastCode) {
              setMessage("Mencari pesanan...");
              try {
                const result = await resolveOrderQr(code);
                if (closed || !dialog.open) return;
                if (result.id) {
                  stopCamera();
                  dialog.close();
                  navigate(`/admin/orders?detail=${encodeURIComponent(result.id)}`);
                  return;
                }
                setMessage(result.message);
              } catch {
                if (!closed) setMessage("Gagal mencari pesanan. Arahkan kamera kembali ke QR untuk mencoba lagi.");
              }
            }
            lastCode = code;
          }
          if (!closed) queueScan(150);
        };
        const queueScan = (delay) => {
          nextFrame = window.setTimeout(() => scan().catch(reportCameraError), delay);
        };
        queueScan(0);
      } catch (error) {
        reportCameraError(error);
      }
    };

    startCamera();
    return () => {
      closed = true;
      stopCamera();
    };
  }, [navigate]);

  return (
    <dialog
      ref={dialogRef}
      onClose={onClose}
      aria-labelledby="order-qr-title"
      className="fixed inset-0 m-auto w-[calc(100%-2rem)] max-w-md rounded-xl bg-white p-5 text-slate-700 shadow-2xl backdrop:bg-slate-950/55"
    >
      <div className="mb-3 flex items-center justify-between gap-3">
        <h2 id="order-qr-title" className="text-base font-bold text-slate-800">Scan QR Pesanan</h2>
        <button
          type="button"
          aria-label="Tutup pemindai QR"
          onClick={() => dialogRef.current.close()}
          className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100"
        >
          <X size={18} />
        </button>
      </div>
      <video ref={videoRef} playsInline muted className="aspect-[4/3] w-full rounded-lg bg-slate-950 object-contain" />
      <p role="status" className="mt-3 text-sm text-slate-600">{message}</p>
    </dialog>
  );
}

export default function OrderQrButton() {
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);

  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
        className="inline-flex shrink-0 items-center gap-2 rounded-lg bg-blue-600 px-3 py-2 font-semibold text-white hover:bg-blue-700 focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2"
      >
        <ScanQrCode size={16} /> Scan QR
      </button>
      {open && <OrderQrDialog onClose={close} />}
    </>
  );
}
