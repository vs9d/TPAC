import { forwardRef, useImperativeHandle, useRef, useState } from "react";
import { View, type HostInstance } from "react-native";
import { captureRef } from "react-native-view-shot";
import { Artboard, type ArtboardProps } from "./artboard";
import type { StudioView } from "@/lib/studio/model";

type Base = Omit<ArtboardProps, "view" | "width" | "interactive" | "guides" | "selected" | "focus" | "location">;
export interface ExportHandle {
  /** Renders each view of the piece off-screen and returns JPEG data URLs (900 × 1050, like the website's previews). */
  capture: (piece: Base, views: StudioView[], thumb?: boolean) => Promise<{ shots: Partial<Record<StudioView, string>>; thumb?: string }>;
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Hidden stage the previews are drawn on: same artboard, no guides, no selection, full size. */
export const ExportStage = forwardRef<ExportHandle>(function ExportStage(_, ref) {
  const [job, setJob] = useState<{ piece: Base; view: StudioView; key: number } | null>(null);
  const shot = useRef<HostInstance>(null);
  const loads = useRef(0);
  useImperativeHandle(ref, () => ({
    capture: async (piece, views, thumb) => {
      const shots: Partial<Record<StudioView, string>> = {};
      let small: string | undefined;
      for (const view of views) {
        loads.current = 0;
        setJob({ piece, view, key: Date.now() });
        // the garment photo and every uploaded picture must be on screen before the shot
        const need = 1 + piece.objs.filter((o) => o.kind === "image" && !o.svg && !o.hidden).length + Object.values(piece.fixed ?? {}).filter(Boolean).length;
        for (let t = 0; t < 40 && loads.current < need; t++) await wait(100);
        await wait(250);
        if (!shot.current) throw new Error("capture");
        shots[view] = await captureRef(shot.current, { format: "jpg", quality: 0.86, result: "data-uri", width: 900, height: 1050 });
        if (thumb && view === views[0]) small = await captureRef(shot.current, { format: "jpg", quality: 0.8, result: "data-uri", width: 360, height: 420 });
      }
      setJob(null);
      return { shots: Object.fromEntries(Object.entries(shots).map(([k, v]) => [k, v!.startsWith("data:") ? v : `data:image/jpeg;base64,${v}`])), thumb: small };
    },
  }));
  if (!job) return null;
  return (
    // behind everything, still laid out (a view that isn't drawn can't be photographed)
    <View pointerEvents="none" style={{ position: "absolute", left: 0, top: 0, zIndex: -1, opacity: 1 }}>
      <Artboard key={job.key} ref={shot} {...job.piece} view={job.view} location="front" width={600} interactive={false} guides={false}
        onImageLoad={() => { loads.current += 1; }} />
    </View>
  );
});
