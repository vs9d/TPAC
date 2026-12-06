/**
 * The 3D office floor: two team zones of desks, the company-brain shelf and the decisions pinboard.
 * Plain three.js, loaded only on the office page. HTML labels are positioned over the canvas each frame.
 */
import type * as THREE from "three";
import type { OfficeTeam } from "@/lib/office/content";

export type Pick = number | "board" | "brain";
export interface OfficeSceneOptions {
  teams: OfficeTeam[];
  /** One label element per desk (same order as teams), then the board label, then the brain label. */
  labels: () => (HTMLElement | null)[];
  zoneLabels: () => (HTMLElement | null)[];
  onPick: (p: Pick) => void;
  onCompact: (compact: boolean) => void;
}
export interface OfficeScene { focus: (i: number, fly: boolean) => void; setNotes: (n: number) => void; setPanel: (p: "side" | "bottom" | null) => void; dispose: () => void }

/** Desk spots per zone (x for the operations zone; marketing mirrors to +x). Six per team. */
const SPOTS: [number, number][] = [[-11.4, 1.6], [-7.6, 1.6], [-3.8, 1.6], [-9.5, -3.4], [-5.7, -3.4], [-13.3, -3.4]];

export async function mountOfficeScene(host: HTMLElement, o: OfficeSceneOptions): Promise<OfficeScene | null> {
  const probe = document.createElement("canvas");
  if (!(probe.getContext("webgl2") || probe.getContext("webgl"))) return null;
  const T = await import("three");
  const { OrbitControls } = await import("three/examples/jsm/controls/OrbitControls.js");

  const renderer = new T.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFSoftShadowMap;
  renderer.outputColorSpace = T.LinearSRGBColorSpace;
  T.ColorManagement.enabled = false;
  renderer.domElement.style.cssText = "display:block;width:100%;height:100%;touch-action:none;cursor:grab";
  host.prepend(renderer.domElement);

  const scene = new T.Scene();
  const camera = new T.PerspectiveCamera(42, 1, 0.1, 200);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.maxPolarAngle = 1.32;
  controls.minDistance = 5;
  controls.maxDistance = 64;
  const homeTarget = new T.Vector3(0, 0.6, -1);
  controls.target.copy(homeTarget);
  const home = () => {
    const a = (host.clientWidth || 1) / (host.clientHeight || 1);
    const k = Math.min(2.9, Math.max(1, 1.65 / a));
    return new T.Vector3(0, 15.5 * k, 18.5 * k);
  };
  camera.position.copy(home());

  const M = (hex: string) => new T.MeshStandardMaterial({ color: new T.Color(hex), roughness: 0.85, metalness: 0 });
  const mats = {
    floor: M("#efe9df"), wall: M("#f6f2ea"), rugMk: M("#f3dcc0"), rugOp: M("#d6e6dc"), desk: M("#e9e1d3"), edge: M("#3a2d22"), leg: M("#2a2f2c"), chair: M("#1f2623"),
    skin: [M("#c99a74"), M("#8d5f3f"), M("#e0b48f"), M("#a9765a")], pine: M("#376352"), pineD: M("#24433a"), amber: M("#e3963c"), amberD: M("#b86f1c"), paper: M("#fbfaf7"),
    cork: M("#d9b98d"), book: [M("#376352"), M("#e3963c"), M("#0c1210"), M("#b86f1c"), M("#5fa88a")], pot: M("#c8b9a4"), leaf: M("#4f7a5f"),
  };
  const geos: { dispose(): void }[] = [];
  const box = (w: number, h: number, d: number, m: THREE.Material, x: number, y: number, z: number, cast = true) => {
    const g = new T.BoxGeometry(w, h, d); geos.push(g);
    const mesh = new T.Mesh(g, m); mesh.position.set(x, y, z); mesh.castShadow = cast; mesh.receiveShadow = true; return mesh;
  };
  const mesh = (g: THREE.BufferGeometry, m: THREE.Material) => { geos.push(g); const x = new T.Mesh(g, m); x.castShadow = true; return x; };

  scene.add(new T.HemisphereLight(0xfff6e8, 0x8a8f86, 2.4));
  const sun = new T.DirectionalLight(0xffffff, 2.6);
  sun.position.set(-9, 18, 10);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  Object.assign(sun.shadow.camera, { left: -18, right: 18, top: 14, bottom: -14, near: 1, far: 50 });
  sun.shadow.bias = -0.0008;
  scene.add(sun);

  const floor = mesh(new T.PlaneGeometry(32, 24), mats.floor); floor.rotation.x = -Math.PI / 2; floor.castShadow = false; floor.receiveShadow = true; scene.add(floor);
  scene.add(box(32, 4, 0.3, mats.wall, 0, 2, -12, false));
  scene.add(box(0.3, 4, 24, mats.wall, 16, 2, 0, false));
  for (const [m, x] of [[mats.rugMk, 7.6], [mats.rugOp, -7.6]] as const) {
    const r = mesh(new T.PlaneGeometry(12.4, 11), m); r.rotation.x = -Math.PI / 2; r.position.set(x, 0.01, -0.5); r.castShadow = false; r.receiveShadow = true; scene.add(r);
  }

  const clickables: THREE.Object3D[] = [];
  const anchors: THREE.Vector3[] = [];
  const pads: THREE.MeshBasicMaterial[] = [];
  const deskAt: { x: number; z: number }[] = [];
  const used = { marketing: 0, ops: 0 };
  o.teams.forEach((team, i) => {
    const mk = team === "marketing";
    const s = SPOTS[used[team]++ % SPOTS.length]!;
    const x = mk ? -s[0] : s[0], z = s[1];
    const g = new T.Group(); g.position.set(x, 0, z);
    g.add(box(2.4, 0.12, 1.2, mats.desk, 0, 0.95, 0));
    g.add(box(2.4, 0.04, 0.04, mats.edge, 0, 0.93, 0.6, false));
    for (const [lx, lz] of [[-1.1, -0.5], [1.1, -0.5], [-1.1, 0.5], [1.1, 0.5]] as const) g.add(box(0.08, 0.9, 0.08, mats.leg, lx, 0.45, lz));
    const lid = box(0.9, 0.58, 0.04, mk ? mats.amber : mats.pine, 0.25, 1.3, -0.05); lid.rotation.x = 0.18; g.add(lid);
    g.add(box(0.9, 0.04, 0.6, mats.leg, 0.25, 1.03, 0.2));
    g.add(box(0.5, 0.02, 0.36, mats.paper, -0.7, 1.02, 0.15));
    const mug = mesh(new T.CylinderGeometry(0.09, 0.08, 0.2, 16), mk ? mats.pineD : mats.amberD); mug.position.set(-0.95, 1.11, -0.3); g.add(mug);
    g.add(box(0.9, 0.1, 0.8, mats.chair, 0, 0.6, -1.05));
    g.add(box(0.9, 0.9, 0.1, mats.chair, 0, 1.05, -1.5));
    g.add(box(0.08, 0.55, 0.08, mats.leg, 0, 0.3, -1.05));
    const body = mesh(new T.CylinderGeometry(0.34, 0.42, 0.95, 20), mk ? mats.amber : mats.pine); body.position.set(0, 1.15, -1.05); g.add(body);
    const head = mesh(new T.SphereGeometry(0.28, 24, 16), mats.skin[i % 4]!); head.position.set(0, 1.9, -1.05); g.add(head);
    const padMat = new T.MeshBasicMaterial({ color: 0xe3963c, transparent: true, opacity: 0 }); pads.push(padMat);
    const pad = mesh(new T.CircleGeometry(1.9, 40), padMat); pad.castShadow = false; pad.rotation.x = -Math.PI / 2; pad.position.set(0, 0.02, -0.3); g.add(pad);
    g.traverse((c) => { c.userData.pick = i; if ((c as THREE.Mesh).isMesh) clickables.push(c); });
    scene.add(g);
    deskAt.push({ x, z });
    anchors.push(new T.Vector3(x, 2.65, z - 0.6));
  });

  // decisions pinboard on the back wall: one note per waiting decision (up to 12)
  const board = new T.Group(); board.position.set(0, 0, -11.8);
  board.add(box(6.4, 3.4, 0.16, mats.amberD, 0, 2.3, 0));
  board.add(box(6, 3, 0.1, mats.cork, 0, 2.3, 0.1));
  const notes = Array.from({ length: 12 }, (_, k) => {
    const n = box(0.75, 0.75, 0.03, k % 3 ? mats.paper : mats.amber, -2.3 + (k % 6) * 0.92, 3.15 - Math.floor(k / 6) * 1.1, 0.18, false);
    n.rotation.z = (((k * 37) % 11) - 5) * 0.02; n.visible = false; board.add(n); return n;
  });
  board.traverse((c) => { c.userData.pick = "board"; if ((c as THREE.Mesh).isMesh) clickables.push(c); });
  scene.add(board);
  anchors.push(new T.Vector3(0, 4.5, -11.6));

  // the company brain: a bookshelf between the two zones
  const shelf = new T.Group(); shelf.position.set(0, 0, -6);
  shelf.add(box(1.4, 3.2, 1.4, mats.desk, 0, 1.6, 0));
  for (let s = 0; s < 3; s++) for (let b = 0; b < 5; b++) {
    const h = 0.6 + ((b * 7 + s) % 3) * 0.1;
    shelf.add(box(0.16, h, 0.9, mats.book[(b + s) % 5]!, -0.4 + b * 0.2, 0.75 + s * 0.95, 0.3));
    shelf.add(box(0.16, h, 0.9, mats.book[(b + s + 2) % 5]!, 0.4 - b * 0.2, 0.75 + s * 0.95, -0.3));
  }
  shelf.traverse((c) => { c.userData.pick = "brain"; if ((c as THREE.Mesh).isMesh) clickables.push(c); });
  scene.add(shelf);
  anchors.push(new T.Vector3(0, 3.8, -6));
  const zoneAnchors = [new T.Vector3(7.6, 0, 5.2), new T.Vector3(-7.6, 0, 5.2)];

  for (const [x, z] of [[-14.6, -10.6], [14.6, -10.6], [-14.6, 6], [14.6, 6], [-3.6, -10.8], [3.6, -10.8]] as const) {
    const p = new T.Group(); p.position.set(x, 0, z);
    const pot = mesh(new T.CylinderGeometry(0.4, 0.32, 0.7, 16), mats.pot); pot.position.y = 0.35; p.add(pot);
    for (let k = 0; k < 3; k++) { const lf = mesh(new T.SphereGeometry(0.55 - k * 0.12, 14, 10), mats.leaf); lf.position.set((k - 1) * 0.15, 1.05 + k * 0.45, 0); p.add(lf); }
    scene.add(p);
  }

  // picking: a tap, not a drag
  const ray = new T.Raycaster(), ptr = new T.Vector2();
  let down: [number, number] | null = null;
  const onDown = (e: PointerEvent) => { down = [e.clientX, e.clientY]; };
  const onUp = (e: PointerEvent) => {
    if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 6) return;
    const r = renderer.domElement.getBoundingClientRect();
    ptr.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ptr, camera);
    const hit = ray.intersectObjects(clickables, false)[0];
    if (hit) o.onPick(hit.object.userData.pick as Pick);
  };
  renderer.domElement.addEventListener("pointerdown", onDown);
  renderer.domElement.addEventListener("pointerup", onUp);

  let dirty = true, W = 0, H = 0, panel: "side" | "bottom" | null = null;
  const frame = () => {
    W = host.clientWidth; H = host.clientHeight; if (!W || !H) return;
    renderer.setSize(W, H, false); camera.aspect = W / H;
    if (panel === "bottom") camera.setViewOffset(W, H, 0, H * 0.3, W, H);
    else if (panel === "side") camera.setViewOffset(W, H, -Math.min(220, W * 0.22), 0, W, H);
    else camera.clearViewOffset();
    camera.updateProjectionMatrix(); dirty = true;
  };
  const ro = new ResizeObserver(frame); ro.observe(host); frame();
  const bg = () => { scene.background = new T.Color(getComputedStyle(host).backgroundColor || "#fbfaf7"); dirty = true; };
  bg();

  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  let flight: { p0: THREE.Vector3; t0: THREE.Vector3; p1: THREE.Vector3; t1: THREE.Vector3; s: number } | null = null;
  const fly = (p1: THREE.Vector3, t1: THREE.Vector3) => {
    if (reduce) { camera.position.copy(p1); controls.target.copy(t1); dirty = true; return; }
    flight = { p0: camera.position.clone(), t0: controls.target.clone(), p1, t1, s: performance.now() };
  };
  controls.addEventListener("change", () => { dirty = true; });

  const v = new T.Vector3();
  let compact: boolean | null = null;
  const place = () => {
    const narrow = W <= 640;
    const c = narrow && camera.position.distanceTo(controls.target) > 16;
    if (c !== compact) { compact = c; o.onCompact(c); }
    const put = (el: HTMLElement | null, a: THREE.Vector3) => {
      if (!el) return;
      v.copy(a).project(camera);
      if (v.z > 1 || Math.abs(v.x) > 1.2 || Math.abs(v.y) > 1.2) { el.style.visibility = "hidden"; return; }
      el.style.visibility = "";
      el.style.transform = `translate(${(((v.x + 1) / 2) * W).toFixed(1)}px,${(((1 - v.y) / 2) * H).toFixed(1)}px) translate(-50%,-100%)`;
    };
    o.labels().forEach((el, k) => put(el, anchors[k]!));
    o.zoneLabels().forEach((el, k) => put(el, zoneAnchors[k]!));
  };

  let raf = 0;
  const loop = (now: number) => {
    raf = requestAnimationFrame(loop);
    if (flight) {
      const k = Math.min(1, (now - flight.s) / 750), e = 1 - Math.pow(1 - k, 3);
      camera.position.lerpVectors(flight.p0, flight.p1, e); controls.target.lerpVectors(flight.t0, flight.t1, e);
      if (k === 1) flight = null;
      dirty = true;
    }
    controls.update();
    if (!dirty) return;
    dirty = false;
    renderer.render(scene, camera);
    place();
  };
  raf = requestAnimationFrame(loop);

  return {
    focus(i, go) {
      pads.forEach((m, k) => { m.opacity = k === i ? 0.35 : 0; });
      dirty = true;
      if (!go) return;
      if (i < 0) { fly(home(), homeTarget.clone()); return; }
      const d = deskAt[i]!, narrow = W <= 640;
      fly(new T.Vector3(d.x * 0.85, narrow ? 9 : 6.2, d.z + (narrow ? 10 : 7.4)), new T.Vector3(d.x, 1.1, d.z - 0.4));
    },
    setNotes(n) { notes.forEach((x, k) => { x.visible = k < n; }); dirty = true; },
    setPanel(p) { panel = p; frame(); bg(); },
    dispose() {
      cancelAnimationFrame(raf); ro.disconnect(); controls.dispose();
      renderer.domElement.removeEventListener("pointerdown", onDown);
      renderer.domElement.removeEventListener("pointerup", onUp);
      geos.forEach((g) => g.dispose());
      [...Object.values(mats).flat(), ...pads].forEach((m) => (m as { dispose(): void }).dispose());
      renderer.dispose(); renderer.domElement.remove();
    },
  };
}
