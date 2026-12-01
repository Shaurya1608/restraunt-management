"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { QrCode, Camera, ArrowLeft, ArrowRight } from "lucide-react";
import { Card } from "@/components/ui/primitives";

function extractTableToken(rawValue = "") {
  const trimmed = rawValue.trim();
  if (!trimmed) return "";
  try {
    const url = new URL(trimmed);
    const parts = url.pathname.split("/").filter(Boolean);
    const orderIdx = parts.indexOf("order");
    if (orderIdx !== -1 && parts[orderIdx + 1]) {
      return parts[orderIdx + 1];
    }
  } catch {
    // Not a full URL; treat as raw token or relative path
  }
  const match = trimmed.match(/order\/([^/?#]+)/i);
  if (match?.[1]) return match[1];
  return trimmed;
}

export default function CustomerQrScannerPage() {
  const router = useRouter();
  const videoRef = useRef(null);
  const streamRef = useRef(null);

  const [scanning, setScanning] = useState(false);
  const [cameraSupported, setCameraSupported] = useState(true);
  const [statusMsg, setStatusMsg] = useState("Point your camera at a table QR code or enter the code below.");
  const [manualInput, setManualInput] = useState("");

  useEffect(() => {
    if (typeof window !== "undefined" && !("BarcodeDetector" in window)) {
      setCameraSupported(false);
    }
    return () => {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
      }
    };
  }, []);

  async function startCameraScan() {
    if (!navigator.mediaDevices?.getUserMedia) {
      setStatusMsg("Camera access is unavailable here (HTTPS or localhost required). Enter the table code below.");
      setCameraSupported(false);
      return;
    }

    try {
      setStatusMsg("Starting camera...");
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "environment" }
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      setScanning(true);
      setStatusMsg("Scanning for table QR code...");

      if (!("BarcodeDetector" in window)) {
        setStatusMsg("Live QR detection is unsupported in this browser. Use your phone's camera app or enter the code below.");
        return;
      }

      const detector = new window.BarcodeDetector({ formats: ["qr_code"] });
      const tick = async () => {
        if (!streamRef.current || !videoRef.current) return;
        try {
          const codes = await detector.detect(videoRef.current);
          if (codes.length > 0 && codes[0].rawValue) {
            const token = extractTableToken(codes[0].rawValue);
            if (token) {
              streamRef.current.getTracks().forEach((t) => t.stop());
              router.push(`/order/${token}`);
              return;
            }
          }
        } catch {}
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    } catch {
      setStatusMsg("Camera permission denied or unavailable. Enter your table QR code below.");
    }
  }

  function handleManualSubmit(e) {
    e.preventDefault();
    const token = extractTableToken(manualInput);
    if (!token) return;
    router.push(`/order/${token}`);
  }

  return (
    <div className="flex min-h-screen flex-col justify-center bg-[#F8FAFC] px-4 py-10">
      <div className="mx-auto w-full max-w-md">
        <Link
          href="/"
          className="mb-4 inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-900"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to TableOS
        </Link>

        <Card className="p-6">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-slate-900 text-white">
              <QrCode className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-lg font-semibold text-slate-900">Scan Table QR Code</h1>
              <p className="text-xs text-slate-500">Order food &amp; pay right from your table</p>
            </div>
          </div>

          <div className="mt-5 overflow-hidden rounded-2xl border border-slate-200 bg-slate-950">
            {scanning ? (
              <video ref={videoRef} className="h-64 w-full object-cover" playsInline muted />
            ) : (
              <div className="flex h-52 flex-col items-center justify-center p-6 text-center text-slate-300">
                <Camera className="h-8 w-8 text-slate-400" />
                <p className="mt-2 text-xs text-slate-400">{statusMsg}</p>
                {cameraSupported ? (
                  <button
                    type="button"
                    onClick={startCameraScan}
                    className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-white px-4 py-2 text-xs font-semibold text-slate-900 hover:bg-slate-100"
                  >
                    <Camera className="h-3.5 w-3.5" />
                    Enable Camera Scanner
                  </button>
                ) : null}
              </div>
            )}
          </div>

          <form onSubmit={handleManualSubmit} className="mt-5 space-y-2.5 border-t border-slate-100 pt-4">
            <label className="block text-xs font-medium text-slate-700">
              Or paste Table QR link / token
            </label>
            <div className="flex gap-2">
              <input
                type="text"
                required
                placeholder="e.g. tbl-Yhz2cYMOW5"
                value={manualInput}
                onChange={(e) => setManualInput(e.target.value)}
                className="flex-1 rounded-xl border border-slate-200 px-3 py-2 text-xs outline-none focus:border-slate-900"
              />
              <button
                type="submit"
                className="inline-flex items-center gap-1 rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800"
              >
                Open
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </form>
        </Card>
      </div>
    </div>
  );
}
