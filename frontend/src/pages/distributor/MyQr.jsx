import { QRCodeSVG } from "qrcode.react";
import { Printer } from "lucide-react";
import { useApi } from "../../api.js";
import { useText } from "../../i18n.jsx";
import { Button, CopyButton, Load } from "../../ui.jsx";

export default function MyQr() {
  const { t } = useText();
  const state = useApi("distributor/home", { every: 0 });
  return (
    <div className="page narrow">
      <Load state={state} height={420}>
        {(h) => (
          <div className="slip stack" style={{ textAlign: "center" }}>
            <h1>{t("dist.qr_title")}</h1>
            <div className="qr"><QRCodeSVG value={h.qr} level="M" size={240} fgColor="#1b2559" title={h.name} /></div>
            <h2>{h.name}</h2>
            <div className="copyline" style={{ background: "var(--white)", textAlign: "left" }}><span>{h.vpa}</span><CopyButton text={h.vpa} /></div>
            <p>{t("dist.qr_body")}</p>
            <Button kind="second" className="noprint" onClick={() => window.print()}><Printer size={19} aria-hidden="true" />{t("go.print")}</Button>
          </div>
        )}
      </Load>
    </div>
  );
}
