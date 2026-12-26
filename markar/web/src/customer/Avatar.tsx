import { useRef, useState } from "react";
import { Camera, Trash2 } from "lucide-react";
import { L } from "../shared/i18n";
import { Button, Sheet, useToast } from "../shared/ui";
import { api } from "./ctx";

/** Shrinks a phone photo to a 512px square JPEG (smaller upload, and no location data from the camera). */
async function squareJpeg(file: File, size = 512): Promise<Blob> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((ok, fail) => { const i = new Image(); i.onload = () => ok(i); i.onerror = fail; i.src = url; });
    const side = Math.min(img.naturalWidth, img.naturalHeight);
    const c = document.createElement("canvas"); c.width = c.height = Math.min(size, side);
    c.getContext("2d")!.drawImage(img, (img.naturalWidth - side) / 2, (img.naturalHeight - side) / 2, side, side, 0, 0, c.width, c.height);
    return await new Promise<Blob>((ok, fail) => c.toBlob((b) => (b ? ok(b) : fail(new Error("image"))), "image/jpeg", 0.86));
  } finally { URL.revokeObjectURL(url); }
}

export function CustomerAvatar({ me, size = "md" }: { me?: { name?: string | null; avatar_url?: string | null } | null; size?: "md" | "lg" }) {
  return (
    <div className={`avatar ${size === "lg" ? "lg" : ""}`}>
      {me?.avatar_url ? <img src={me.avatar_url} alt="" /> : (me?.name || "م").slice(0, 1)}
    </div>
  );
}

/** The profile avatar with a camera badge: pick a new photo, or remove the current one. */
export function AvatarPicker({ me, onChange }: { me: any; onChange: (m: any) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [menu, setMenu] = useState(false);
  const pickFile = () => { setMenu(false); input.current?.click(); };
  const upload = async (f: File) => {
    setBusy(true);
    try {
      const fd = new FormData(); fd.append("file", await squareJpeg(f), "avatar.jpg");
      onChange(await api.upload("/customer/me/avatar", fd)); toast.success(L("تم تحديث صورتك", "Photo updated"));
    } catch (e: any) { toast.error(e?.message === "image" ? L("ما گدرنا نقرأ الصورة، جرّب صورة ثانية", "Couldn't read that image") : e.message); }
    finally { setBusy(false); }
  };
  return (
    <>
      <button className={`avatar-pick ${busy ? "busy" : ""}`} aria-label={L("الصورة الشخصية", "Profile photo")} onClick={() => (me?.avatar_url ? setMenu(true) : pickFile())}>
        <CustomerAvatar me={me} size="lg" />
        <span className="avatar-cam"><Camera size={14} /></span>
      </button>
      <input ref={input} type="file" accept="image/*" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) void upload(f); e.target.value = ""; }} />
      <Sheet open={menu} onClose={() => setMenu(false)} title={L("الصورة الشخصية", "Profile photo")}>
        <div className="stack">
          <div style={{ display: "grid", placeItems: "center" }}><div className="avatar" style={{ width: 120, height: 120 }}>{me?.avatar_url && <img src={me.avatar_url} alt="" />}</div></div>
          <Button variant="primary" block icon={<Camera size={18} />} onClick={pickFile}>{L("تغيير الصورة", "Change photo")}</Button>
          <Button variant="secondary" block icon={<Trash2 size={18} />} loading={busy} onClick={async () => {
            setBusy(true);
            try { onChange(await api.del("/customer/me/avatar")); setMenu(false); } catch (e: any) { toast.error(e.message); } finally { setBusy(false); }
          }}>{L("حذف الصورة", "Remove photo")}</Button>
        </div>
      </Sheet>
    </>
  );
}
