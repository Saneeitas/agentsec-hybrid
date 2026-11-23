import { useEffect, useRef } from "react";

export type NoticeKind = "success" | "error";

const SUCCESS_AUTO_CLOSE_MS = 4000;

export function NoticeModal({ kind, text, onClose }: { kind: NoticeKind; text: string; onClose: () => void }) {
  const okButton = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    okButton.current?.focus();
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") onClose(); };
    document.addEventListener("keydown", onKey);
    const timer = kind === "success" ? setTimeout(onClose, SUCCESS_AUTO_CLOSE_MS) : undefined;
    return () => { document.removeEventListener("keydown", onKey); if (timer) clearTimeout(timer); };
  }, [kind, text, onClose]);

  const title = kind === "success" ? "Success" : "Something went wrong";
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className={`modal ${kind}`}
        role={kind === "error" ? "alertdialog" : "dialog"}
        aria-modal="true"
        aria-labelledby="notice-modal-title"
        aria-describedby="notice-modal-text"
        onClick={(event) => event.stopPropagation()}
      >
        <span className="modal-icon" aria-hidden="true">{kind === "success" ? "✓" : "!"}</span>
        <h2 id="notice-modal-title">{title}</h2>
        <p id="notice-modal-text">{text}</p>
        <button ref={okButton} type="button" onClick={onClose}>OK</button>
      </div>
    </div>
  );
}
