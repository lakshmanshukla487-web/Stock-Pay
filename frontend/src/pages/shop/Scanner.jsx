import { useEffect, useRef, useState } from "react";
import { Camera, ImageUp } from "lucide-react";
import { useText } from "../../i18n.jsx";
import { Button } from "../../ui.jsx";

async function readQr(source, width, height) {
  const { default: jsQR } = await import("jsqr");
  const scale = Math.min(1, 1200 / Math.max(width, height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(width * scale); canvas.height = Math.round(height * scale);
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
  const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height);
  return jsQR(pixels.data, canvas.width, canvas.height)?.data || null;
}

export default function Scanner({ onRead }) {
  const { t } = useText();
  const [on, setOn] = useState(false);
  const [problem, setProblem] = useState(null);
  const video = useRef(null), photo = useRef(null), done = useRef(onRead);
  done.current = onRead;

  useEffect(() => {
    if (!on) return undefined;
    let stream, timer, stopped = false;
    (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" }, audio: false });
        if (stopped) { stream.getTracks().forEach((x) => x.stop()); return; }
        video.current.srcObject = stream;
        await video.current.play();
        const look = async () => {
          if (stopped) return;
          const v = video.current;
          const text = v?.videoWidth ? await readQr(v, v.videoWidth, v.videoHeight) : null;
          if (stopped) return;
          if (text) { setOn(false); done.current(text); } else timer = setTimeout(look, 180);
        };
        look();
      } catch { if (!stopped) { setOn(false); setProblem("pay.scan_blocked"); } }
    })();
    return () => { stopped = true; clearTimeout(timer); stream?.getTracks().forEach((x) => x.stop()); };
  }, [on]);

  const fromPhoto = async (file) => {
    if (!file) return;
    setProblem(null);
    try {
      const image = await createImageBitmap(file);
      const text = await readQr(image, image.width, image.height);
      if (text) done.current(text); else setProblem("pay.scan_none");
    } catch { setProblem("pay.scan_none"); }
  };

  return (
    <div className="stack">
      {on ? <>
        <div className="camera"><video ref={video} playsInline muted /></div>
        <p className="small muted" style={{ textAlign: "center" }}>{t("pay.scan_hint")}</p>
        <Button kind="second" onClick={() => setOn(false)}>{t("pay.scan_stop")}</Button>
      </> : <div className="pair">
        <Button size="big" onClick={() => { setProblem(null); setOn(true); }}><Camera size={21} aria-hidden="true" />{t("pay.scan")}</Button>
        <Button size="big" kind="second" onClick={() => photo.current.click()}><ImageUp size={21} aria-hidden="true" />{t("pay.scan_photo")}</Button>
      </div>}
      <input ref={photo} type="file" accept="image/*" hidden onChange={(e) => { fromPhoto(e.target.files[0]); e.target.value = ""; }} />
      {problem && <p className="error" role="alert">{t(problem)}</p>}
    </div>
  );
}
