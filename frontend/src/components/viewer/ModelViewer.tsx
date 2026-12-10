"use client";

/* eslint-disable react-hooks/immutability -- three.js objects (camera, raycaster) are mutable by design inside the R3F render loop */

import { addAfterEffect, Canvas, useFrame, useThree, type ThreeEvent } from "@react-three/fiber";
import { Bounds, Html, OrbitControls, PointerLockControls, useGLTF } from "@react-three/drei";
import { Suspense, useCallback, useEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from "react";
import { Box, Check, ChevronDown, Clapperboard, Download, Expand, House, Map as MapIcon, Minimize, Move, Navigation, Pause, Play, RotateCcw, ScanLine, SkipBack, SkipForward, X } from "lucide-react";
import { cn } from "@/lib/utils";
import * as THREE from "three";
import type { ProjectStats } from "@/lib/api";
import { DEFAULT_FLOOR, FLOORS, roomAt, roomName, styleFor, type Design } from "@/lib/design";
import { useViewer } from "@/store/viewer";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { Furnishings } from "@/components/viewer/Furniture";
import { applyDesign } from "@/components/viewer/materials";
import { Roof } from "@/components/viewer/Roof";
import { TourCamera, VideoCaption } from "@/components/viewer/Tour";
import { toast } from "sonner";

const EYE_HEIGHT = 1.6;
const WALK_SPEED = 1.6; // m/s
const RUN_SPEED = 3.2;
const BODY_RADIUS = 0.3;
const TURN_SPEED = 1.8; // rad/s for on-screen controls
const LOOK_SPEED = 0.005; // rad per px when dragging to look

export interface SceneHandlers {
  /** pointer down on the model: a room's floor (index), floor outside rooms (-1) or a wall etc. (null); point in metres */
  onFloorDown?: (room: number | null, point: THREE.Vector3, e: ThreeEvent<PointerEvent>) => void;
  onFloorMove?: (point: THREE.Vector3, e: ThreeEvent<PointerEvent>) => void;
  /** extra scene content, e.g. the design editor's furniture */
  children?: ReactNode;
  /** whether the design editor draws furniture itself */
  ownFurniture?: boolean;
  orbitEnabled?: boolean;
}

const isCoarsePointer = () => typeof window !== "undefined" && window.matchMedia("(pointer: coarse)").matches;

function Building({ url, stats, design, onSolids, handlers }: {
  url: string;
  stats: ProjectStats;
  design?: Design | null;
  onSolids: (meshes: THREE.Object3D[]) => void;
  handlers?: SceneHandlers;
}) {
  const { scene: original } = useGLTF(url);
  const scene = useMemo(() => original.clone(true), [original]);
  useEffect(() => {
    const solids: THREE.Object3D[] = [];
    scene.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) {
        const glass = /^glass/.test(o.name);
        o.castShadow = !glass;
        o.receiveShadow = true;
        if (/^(walls|sills|glass)/.test(o.name)) solids.push(o); // things you can't walk through
      }
    });
    onSolids(solids);
  }, [scene, onSolids]);
  useEffect(() => applyDesign(scene, stats, design), [scene, stats, design]);

  const floorRoom = (o: THREE.Object3D) => {
    const m = o.name.match(/^floor_(\d+)/);
    return m ? Number(m[1]) : /^floor/.test(o.name) ? -1 : null;
  };
  return (
    <primitive
      object={scene}
      onPointerDown={handlers?.onFloorDown && ((e: ThreeEvent<PointerEvent>) => {
        // R3F calls this once per building mesh under the pointer, nearest first: only the nearest counts,
        // so clicking a wall doesn't select the room behind it.
        e.stopPropagation();
        handlers.onFloorDown!(floorRoom(e.object), e.point, e);
      })}
      onPointerMove={handlers?.onFloorMove && ((e: ThreeEvent<PointerEvent>) => {
        if (floorRoom(e.object) !== null) handlers.onFloorMove!(e.point, e);
      })}
    />
  );
}

function RoomLights({ stats }: { stats: ProjectStats }) {
  const h = stats.wall_height_m - 0.3;
  return (
    <>
      {stats.rooms.slice(0, 12).map((r) => (
        <pointLight key={r.index ?? `${r.x},${r.z}`} position={[r.x, h, r.z]} intensity={Math.min(2.5, 0.25 * r.area_m2)} distance={8} decay={2} color="#fff1dc" />
      ))}
    </>
  );
}

function RoomLabels({ stats, design }: { stats: ProjectStats; design?: Design | null }) {
  return (
    <>
      {stats.rooms.map((r) => (
        <Html key={`${r.x},${r.z}`} position={[r.x, 0.25, r.z]} center zIndexRange={[10, 0]} style={{ pointerEvents: "none" }}>
          <div className="whitespace-nowrap rounded-full border border-border bg-card/90 px-2.5 py-1 font-sans text-[11px] font-medium text-foreground shadow-sm backdrop-blur-sm">
            {roomName(design, r)} <span className="text-muted-foreground">{r.area_m2.toFixed(0)} m²</span>
          </div>
        </Html>
      ))}
    </>
  );
}

function WalkControls({ stats, solids }: { stats: ProjectStats; solids: React.RefObject<THREE.Object3D[]> }) {
  const camera = useThree((s) => s.camera);
  const gl = useThree((s) => s.gl);
  const keys = useRef<Record<string, boolean>>({});
  const setLocked = useViewer((s) => s.setLocked);
  const teleport = useViewer((s) => s.teleport);
  const raycaster = useMemo(() => new THREE.Raycaster(), []);
  const lastReport = useRef(0);
  const [coarse] = useState(isCoarsePointer);

  // Start at the front door (or a minimap jump), looking into the house.
  useEffect(() => {
    const cam = camera as THREE.PerspectiveCamera;
    cam.near = 0.05;
    cam.far = 500;
    cam.updateProjectionMatrix();
    camera.rotation.order = "YXZ";
    const s = stats.spawn;
    if (teleport) {
      camera.position.set(teleport.x, EYE_HEIGHT, teleport.z);
      camera.rotation.set(0, camera.rotation.y, 0);
    } else {
      camera.position.set(s.x, EYE_HEIGHT, s.z);
      camera.lookAt(s.look_x ?? s.x, EYE_HEIGHT, s.look_z ?? s.z - 1);
    }
  }, [camera, stats.spawn, teleport]);

  useEffect(() => {
    const typing = (e: KeyboardEvent) => e.target instanceof HTMLElement && /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName);
    const down = (e: KeyboardEvent) => {
      if (typing(e)) return;
      keys.current[e.code] = true;
      if (e.code.startsWith("Arrow") || e.code === "Space") e.preventDefault();
    };
    const up = (e: KeyboardEvent) => (keys.current[e.code] = false);
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
    };
  }, []);

  // Touch screens: drag anywhere on the view to look around.
  useEffect(() => {
    if (!coarse) return;
    const el = gl.domElement;
    let last: { x: number; y: number; id: number } | null = null;
    const down = (e: PointerEvent) => (last = { x: e.clientX, y: e.clientY, id: e.pointerId });
    const move = (e: PointerEvent) => {
      if (!last || e.pointerId !== last.id) return;
      camera.rotation.order = "YXZ";
      camera.rotation.y -= (e.clientX - last.x) * LOOK_SPEED;
      camera.rotation.x = Math.max(-1.2, Math.min(1.2, camera.rotation.x - (e.clientY - last.y) * LOOK_SPEED));
      last = { x: e.clientX, y: e.clientY, id: e.pointerId };
    };
    const up = () => (last = null);
    el.addEventListener("pointerdown", down);
    el.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    return () => {
      el.removeEventListener("pointerdown", down);
      el.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
    };
  }, [coarse, gl, camera]);

  const blocked = (origin: THREE.Vector3, dir: THREE.Vector3, dist: number) => {
    const targets = solids.current ?? [];
    if (!targets.length) return false;
    for (const h of [0.4, 1.2]) {
      raycaster.set(new THREE.Vector3(origin.x, h, origin.z), dir);
      raycaster.far = dist + BODY_RADIUS;
      if (raycaster.intersectObjects(targets, true).length) return true;
    }
    return false;
  };

  useFrame((state, rawDt) => {
    const dt = Math.min(rawDt, 0.1);
    const k = keys.current;
    const { touch, setPlayer } = useViewer.getState();
    if (touch.turn) {
      camera.rotation.order = "YXZ";
      camera.rotation.y -= touch.turn * TURN_SPEED * dt;
    }
    const forward = (k.KeyW || k.ArrowUp ? 1 : 0) - (k.KeyS || k.ArrowDown ? 1 : 0) + touch.forward;
    const strafe = (k.KeyD || k.ArrowRight ? 1 : 0) - (k.KeyA || k.ArrowLeft ? 1 : 0) + touch.strafe;

    if (forward || strafe) {
      const dir = new THREE.Vector3();
      camera.getWorldDirection(dir);
      dir.y = 0;
      dir.normalize();
      const right = new THREE.Vector3().crossVectors(dir, camera.up).normalize();
      const move = dir.multiplyScalar(forward).add(right.multiplyScalar(strafe));
      if (move.lengthSq() > 0) {
        const speed = (k.ShiftLeft || k.ShiftRight ? RUN_SPEED : WALK_SPEED) * Math.min(1, move.length());
        move.normalize().multiplyScalar(speed * dt);
        // Resolve X and Z separately so the walker slides along walls instead of sticking.
        for (const axis of ["x", "z"] as const) {
          const step = move[axis];
          if (!step) continue;
          const d = new THREE.Vector3(axis === "x" ? Math.sign(step) : 0, 0, axis === "z" ? Math.sign(step) : 0);
          if (!blocked(camera.position, d, Math.abs(step))) camera.position[axis] += step;
        }
      }
    }
    camera.position.y = EYE_HEIGHT;

    if (state.clock.elapsedTime - lastReport.current > 0.1) {
      lastReport.current = state.clock.elapsedTime;
      const d = new THREE.Vector3();
      camera.getWorldDirection(d);
      setPlayer({ x: camera.position.x, z: camera.position.z, yaw: Math.atan2(d.x, -d.z) });
    }
  });

  return coarse ? null : <PointerLockControls onLock={() => setLocked(true)} onUnlock={() => setLocked(false)} />;
}

function Scene({ url, stats, design, handlers, fadeRef }: {
  url: string;
  stats: ProjectStats;
  design?: Design | null;
  handlers?: SceneHandlers;
  fadeRef: RefObject<HTMLDivElement | null>;
}) {
  const mode = useViewer((s) => s.mode);
  const autoRotate = useViewer((s) => s.autoRotate);
  const showLabels = useViewer((s) => s.showLabels);
  const showRoof = useViewer((s) => s.showRoof);
  const recording = useViewer((s) => s.tour.recording);
  const buildingSolids = useRef<THREE.Object3D[]>([]);
  const furnitureSolids = useRef<THREE.Object3D[]>([]);
  const solids = useRef<THREE.Object3D[]>([]);
  const size = Math.max(stats.width_m, stats.depth_m, 4);
  const cx = (stats.bounds.min_x + stats.bounds.max_x) / 2;
  const cz = (stats.bounds.min_z + stats.bounds.max_z) / 2;
  const sync = () => (solids.current = [...buildingSolids.current, ...furnitureSolids.current]);

  const building = (
    <Building url={url} stats={stats} design={design} handlers={handlers} onSolids={(w) => ((buildingSolids.current = w), sync())} />
  );
  const furniture = handlers?.ownFurniture ? null : (
    <Furnishings items={design?.furniture ?? []} onCollidable={(f) => ((furnitureSolids.current = f), sync())} />
  );

  return (
    <>
      <hemisphereLight args={["#eef5ff", "#b39b7d", 0.9]} />
      <ambientLight intensity={0.15} />
      <directionalLight
        position={[cx + size * 0.6, size * 1.2, cz + size * 0.4]}
        intensity={2.4}
        color="#fff6e8"
        castShadow
        shadow-mapSize={[2048, 2048]}
        shadow-camera-left={-size}
        shadow-camera-right={size}
        shadow-camera-top={size}
        shadow-camera-bottom={-size}
        shadow-bias={-0.0004}
        shadow-normalBias={0.02}
      />
      <RoomLights stats={stats} />
      <mesh rotation-x={-Math.PI / 2} position={[cx, -0.06, cz]} receiveShadow>
        <circleGeometry args={[size * 4, 64]} />
        <meshStandardMaterial color="#b4c2a3" roughness={1} />
      </mesh>
      {showRoof && <Roof stats={stats} design={design} />}
      {mode === "orbit" ? (
        <>
          <Bounds fit clip observe margin={1.2}>
            {building}
          </Bounds>
          {furniture}
          {handlers?.children}
          {showLabels && !showRoof && <RoomLabels stats={stats} design={design} />}
          <OrbitControls
            makeDefault
            enabled={handlers?.orbitEnabled ?? true}
            autoRotate={autoRotate}
            autoRotateSpeed={0.8}
            maxPolarAngle={Math.PI / 2.05}
            target={[cx, 0, cz]}
          />
        </>
      ) : mode === "tour" ? (
        <>
          {building}
          {furniture}
          {/* a solid sky, so saved videos don't come out with a black background */}
          <color attach="background" args={["#e6e0d6"]} />
          <TourCamera stats={stats} design={design} fadeRef={fadeRef} />
          {recording && <VideoCaption />}
        </>
      ) : (
        <>
          {building}
          {furniture}
          {handlers?.children}
          <WalkControls stats={stats} solids={solids} />
        </>
      )}
    </>
  );
}

function Joystick() {
  const setTouch = useViewer((s) => s.setTouch);
  const [knob, setKnob] = useState({ x: 0, y: 0 });
  const R = 44;
  const update = (e: React.PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    let dx = e.clientX - (r.left + r.width / 2);
    let dy = e.clientY - (r.top + r.height / 2);
    const len = Math.hypot(dx, dy);
    if (len > R) {
      dx = (dx / len) * R;
      dy = (dy / len) * R;
    }
    setKnob({ x: dx, y: dy });
    setTouch({ forward: -dy / R, strafe: dx / R });
  };
  const reset = () => {
    setKnob({ x: 0, y: 0 });
    setTouch({ forward: 0, strafe: 0 });
  };
  return (
    <div
      className="absolute bottom-16 left-4 flex size-28 touch-none select-none items-center justify-center rounded-full border border-border bg-card/70 shadow-elegant backdrop-blur-md"
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        update(e);
      }}
      onPointerMove={(e) => e.buttons && update(e)}
      onPointerUp={reset}
      onPointerCancel={reset}
      aria-label="Move"
    >
      <div className="flex size-12 items-center justify-center rounded-full bg-card shadow-elegant" style={{ transform: `translate(${knob.x}px, ${knob.y}px)` }}>
        <span className="size-3 rounded-full bg-primary/50" />
      </div>
    </div>
  );
}

function WalkHud() {
  const mode = useViewer((s) => s.mode);
  const locked = useViewer((s) => s.locked);
  const [coarse] = useState(isCoarsePointer);
  if (mode !== "walk") return null;
  return (
    <>
      {!locked && !coarse && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center p-4">
          <div className="max-w-sm rounded-2xl border border-border bg-card/90 px-5 py-4 text-center shadow-float backdrop-blur-md">
            <p className="text-sm font-semibold">Click the view to start walking</p>
            <p className="mt-1.5 text-xs leading-5 text-muted-foreground">W A S D to move · mouse to look · Shift to run · Esc to stop · click the map to jump to a room</p>
          </div>
        </div>
      )}
      {coarse && <Joystick />}
      {coarse && (
        <p className="pointer-events-none absolute bottom-[11.5rem] left-4 rounded-lg border border-border bg-card/85 px-2.5 py-1 text-[11px] font-medium text-muted-foreground backdrop-blur-md">
          Joystick to walk · drag to look
        </p>
      )}
    </>
  );
}

/** Bottom pill: the room you're standing in, or a summary of the model. */
function RoomPill({ stats, design }: { stats: ProjectStats; design?: Design | null }) {
  const mode = useViewer((s) => s.mode);
  const player = useViewer((s) => s.player);
  const room = mode === "walk" && player ? roomAt(stats, player.x, player.z) : undefined;
  if (mode === "tour") return null;
  const floor = room ? FLOORS[styleFor(design, room)?.floor || design?.default_floor || DEFAULT_FLOOR] : undefined;
  return (
    <div className="pointer-events-none absolute bottom-4 left-1/2 flex max-w-[calc(100%-7rem)] -translate-x-1/2 items-center gap-2 truncate whitespace-nowrap rounded-full border border-border bg-card/90 px-4 py-2 text-xs font-medium shadow-elegant backdrop-blur-md">
      {room ? (
        <>
          <span className="size-2 shrink-0 rounded-full" style={{ backgroundColor: floor?.color }} />
          {roomName(design, room)}
          <span className="text-muted-foreground">· {room.area_m2.toFixed(1)} m²</span>
        </>
      ) : mode === "walk" ? (
        <span className="text-muted-foreground">Between rooms</span>
      ) : (
        <>
          <span className="size-2 shrink-0 rounded-full bg-primary" />
          {stats.room_count} {stats.room_count === 1 ? "room" : "rooms"}
          <span className="text-muted-foreground">· {stats.floor_area_m2} m²</span>
        </>
      )}
    </div>
  );
}

function Minimap({ stats, design }: { stats: ProjectStats; design?: Design | null }) {
  const player = useViewer((s) => s.player);
  const mode = useViewer((s) => s.mode);
  const teleportTo = useViewer((s) => s.teleportTo);
  const ref = useRef<SVGSVGElement>(null);
  const [open, setOpen] = useState(true);
  const [big, setBig] = useState(false);
  const { min_x, max_x, min_z, max_z } = stats.bounds;
  const w = max_x - min_x || 1;
  const d = max_z - min_z || 1;
  const hasPolys = stats.rooms.some((r) => r.polygon);

  const click = (e: React.MouseEvent<SVGSVGElement>) => {
    const svg = ref.current;
    if (!svg) return;
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(svg.getScreenCTM()!.inverse());
    const room = roomAt(stats, p.x, p.y);
    if (room) teleportTo(p.x, p.y);
    else if (!hasPolys) {
      // older models have no room outlines: jump to the nearest room centre
      const near = [...stats.rooms].sort((a, b) => Math.hypot(a.x - p.x, a.z - p.y) - Math.hypot(b.x - p.x, b.z - p.y))[0];
      if (near) teleportTo(near.x, near.z);
    }
  };

  return (
    <div
      className={cn(
        "absolute right-3 top-3 overflow-hidden rounded-xl border border-border bg-card/90 shadow-elegant backdrop-blur-md transition-[width] sm:right-4 sm:top-4",
        big ? "w-[min(280px,calc(100%-1.5rem))]" : "w-[138px] sm:w-[168px]",
      )}
    >
      <div className="flex items-center justify-between px-3 py-2 text-[10px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">
        <button className="flex items-center gap-1.5 hover:text-foreground" onClick={() => setOpen(!open)} aria-expanded={open}>
          <MapIcon className="size-3" /> Floor plan
          <ChevronDown className={cn("size-3 transition-transform", !open && "-rotate-90")} />
        </button>
        {open && (
          <button className="normal-case tracking-normal hover:text-foreground" onClick={() => setBig(!big)}>
            {big ? "smaller" : "bigger"}
          </button>
        )}
      </div>
      {open && (
        <div className="px-2 pb-2">
          <svg
            ref={ref}
            viewBox={`${min_x - 0.5} ${min_z - 0.5} ${w + 1} ${d + 1}`}
            className="block w-full cursor-pointer rounded-lg bg-canvas"
            style={{ aspectRatio: `${w + 1} / ${d + 1}`, maxHeight: big ? 260 : 140 }}
            onClick={click}
            role="img"
            aria-label="Floor plan. Click a room to walk there."
          >
            <rect x={min_x} y={min_z} width={w} height={d} fill="#e7e1d7" stroke="#2b2f36" strokeWidth={Math.max(w, d) / 70} />
            {stats.rooms.map((r) =>
              r.polygon ? (
                <polygon
                  key={r.index}
                  points={r.polygon.map((p) => p.join(",")).join(" ")}
                  fill={FLOORS[styleFor(design, r)?.floor || design?.default_floor || DEFAULT_FLOOR].color}
                  className="transition-opacity hover:opacity-75"
                >
                  <title>{roomName(design, r)}</title>
                </polygon>
              ) : (
                <circle key={`${r.x},${r.z}`} cx={r.x} cy={r.z} r={w / 40} fill="#4f86b5" />
              ),
            )}
            {(stats.doors ?? []).map((dr, i) => (
              <circle key={i} cx={dr.x} cy={dr.z} r={Math.max(w, d) / 90} fill={dr.exterior ? "#3d7a4f" : "#d9822b"} />
            ))}
            {mode !== "orbit" && player && (
              <g transform={`translate(${player.x} ${player.z}) rotate(${(player.yaw * 180) / Math.PI})`}>
                <circle r={w / 45} fill="#d9452b" stroke="#fff" strokeWidth={w / 200} />
                <path d={`M0 ${-w / 18} L${w / 50} ${-w / 70} L${-w / 50} ${-w / 70} Z`} fill="#d9452b" />
              </g>
            )}
          </svg>
          <p className="mt-1.5 text-center text-[10px] text-muted-foreground">Click a room to go there</p>
        </div>
      )}
    </div>
  );
}

const fmtTime = (t: number) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, "0")}`;
const SPEEDS = [0.5, 1, 1.5, 2];

function pickVideoType() {
  if (typeof MediaRecorder === "undefined") return null;
  return ["video/mp4;codecs=avc1.42E01E", "video/mp4", "video/webm;codecs=vp9", "video/webm"].find((t) => MediaRecorder.isTypeSupported(t)) ?? null;
}

/** Controls for the guided tour: play, pause, skip between rooms, speed, and saving it as a video. */
function TourHud({ container, name, onRecordingChange }: { container: RefObject<HTMLDivElement | null>; name?: string; onRecordingChange: (on: boolean) => void }) {
  const mode = useViewer((s) => s.mode);
  const tour = useViewer((s) => s.tour);
  const setTour = useViewer((s) => s.setTour);
  const seekTour = useViewer((s) => s.seekTour);
  const setMode = useViewer((s) => s.setMode);
  const recorder = useRef<MediaRecorder | null>(null);
  const discard = useRef(false);

  const stopRecording = useCallback(
    (keep: boolean) => {
      discard.current = !keep;
      if (recorder.current?.state === "recording") recorder.current.stop();
      else if (useViewer.getState().tour.recording) {
        // cancelled before the recorder started
        useViewer.getState().setTour({ recording: false });
        onRecordingChange(false);
      }
    },
    [onRecordingChange],
  );

  const startRecording = () => {
    const src = container.current?.querySelector("canvas");
    const type = pickVideoType();
    if (!src || !type) return toast.error("This browser can't record video. Try the latest Chrome, Edge or Firefox.");
    onRecordingChange(true); // expand first, so the video is as sharp as the screen allows
    setTour({ recording: true, playing: false, speed: 1, ended: false });
    seekTour(0);
    // Record a fixed-size copy of the view: video encoders can't cope with the frame size changing mid-recording.
    setTimeout(() => {
      if (!useViewer.getState().tour.recording) return; // cancelled meanwhile
      const W = Math.min(1920, src.width) & ~1;
      const H = Math.round((W * src.height) / src.width) & ~1;
      const out = document.createElement("canvas");
      out.width = W;
      out.height = H;
      const ctx = out.getContext("2d")!;
      const copy = addAfterEffect(() => {
        const k = Math.min(W / src.width, H / src.height);
        const dw = src.width * k;
        const dh = src.height * k;
        ctx.fillStyle = "#e6e0d6";
        ctx.fillRect(0, 0, W, H);
        ctx.drawImage(src, (W - dw) / 2, (H - dh) / 2, dw, dh);
      });
      const stream = out.captureStream(30);
      const rec = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: 8_000_000 });
      const chunks: Blob[] = [];
      rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
      rec.onerror = () => toast.error("The video recording stopped unexpectedly.");
      rec.onstop = () => {
        copy();
        stream.getTracks().forEach((t) => t.stop());
        recorder.current = null;
        useViewer.getState().setTour({ recording: false });
        onRecordingChange(false);
        if (discard.current || !chunks.length) return;
        const blob = new Blob(chunks, { type: type.split(";")[0] });
        const a = document.createElement("a");
        a.href = URL.createObjectURL(blob);
        const base = (name || "house").replace(/[^\w-]+/g, "-").replace(/^-+|-+$/g, "").toLowerCase() || "house";
        a.download = `${base}-walkthrough.${type.includes("mp4") ? "mp4" : "webm"}`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
        toast.success("Your walkthrough video is downloading");
      };
      recorder.current = rec;
      discard.current = false;
      rec.start(1000);
      useViewer.getState().seekTour(0);
      useViewer.getState().setTour({ playing: true });
    }, 600);
  };

  // Finish the video when the tour ends; drop it if the tour is left early.
  useEffect(() => {
    if (tour.recording && tour.ended) stopRecording(true);
  }, [tour.recording, tour.ended, stopRecording]);
  useEffect(() => {
    if (mode !== "tour") stopRecording(false);
  }, [mode, stopRecording]);
  useEffect(() => () => stopRecording(false), [stopRecording]);

  useEffect(() => {
    if (mode !== "tour") return;
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLElement && /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
      const st = useViewer.getState();
      if (e.code === "Space") {
        e.preventDefault();
        if (st.tour.ended) st.seekTour(0);
        st.setTour({ playing: !st.tour.playing || st.tour.ended });
      } else if (e.key === "Escape" && !st.tour.recording) st.setMode("orbit");
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [mode]);

  if (mode !== "tour") return null;
  const chapterIdx = tour.chapters.reduce((acc, c, i) => (tour.t + 0.05 >= c.t ? i : acc), 0);
  const jump = (i: number) => {
    const c = tour.chapters[Math.max(0, Math.min(tour.chapters.length - 1, i))];
    if (c) seekTour(c.t + 0.01);
  };
  const pct = tour.total ? (tour.t / tour.total) * 100 : 0;
  const iconBtn = "flex size-9 shrink-0 items-center justify-center rounded-lg text-background/80 transition hover:bg-white/10 hover:text-background disabled:opacity-40";

  return (
    <>
      {tour.caption && !tour.recording && (
        <div key={tour.caption.title} className="pointer-events-none absolute bottom-24 left-4 max-w-[calc(100%-2rem)] animate-in fade-in slide-in-from-bottom-2 duration-500 sm:bottom-28 sm:left-6">
          <div className="flex gap-3 rounded-2xl bg-foreground/75 px-5 py-3.5 text-background shadow-float backdrop-blur-md">
            <span className="w-1 shrink-0 rounded-full bg-primary" />
            <div>
              <p className="text-lg font-semibold leading-tight tracking-tight sm:text-xl">{tour.caption.title}</p>
              {tour.caption.detail && <p className="mt-1 text-xs text-background/70">{tour.caption.detail}</p>}
            </div>
          </div>
        </div>
      )}

      {tour.recording && (
        <div className="absolute left-1/2 top-4 z-10 flex -translate-x-1/2 items-center gap-2 rounded-full bg-foreground/85 px-4 py-2 text-xs font-medium text-background shadow-float backdrop-blur-md">
          <span className="size-2.5 animate-pulse rounded-full bg-destructive" />
          Recording video · {fmtTime(tour.t)} / {fmtTime(tour.total)}
          <button onClick={() => stopRecording(false)} className="ml-1 text-background/70 underline underline-offset-2 hover:text-background">
            Cancel
          </button>
        </div>
      )}

      {tour.ended && !tour.recording && (
        <div className="absolute inset-0 flex items-center justify-center bg-foreground/10 p-4">
          <div className="w-full max-w-xs rounded-2xl border border-border bg-card p-5 text-center shadow-float animate-in fade-in zoom-in-95">
            <p className="text-base font-semibold">That&apos;s the whole house</p>
            <p className="mt-1 text-xs leading-5 text-muted-foreground">Watch it again, save it as a video to send to clients, or explore on your own.</p>
            <div className="mt-4 grid gap-2">
              <button
                onClick={() => {
                  seekTour(0);
                  setTour({ playing: true });
                }}
                className="flex h-10 items-center justify-center gap-2 rounded-xl bg-primary text-sm font-medium text-primary-foreground shadow-sm transition hover:bg-primary/90"
              >
                <RotateCcw className="size-4" /> Watch again
              </button>
              <button onClick={startRecording} className="flex h-10 items-center justify-center gap-2 rounded-xl border border-border bg-card text-sm font-medium transition hover:bg-secondary">
                <Download className="size-4" /> Save as video
              </button>
              <button onClick={() => setMode("orbit")} className="h-9 text-xs font-medium text-muted-foreground hover:text-foreground">
                Back to overview
              </button>
            </div>
          </div>
        </div>
      )}

      {!tour.recording && (
        <div className="absolute bottom-4 left-1/2 flex w-[min(640px,calc(100%-5.5rem))] -translate-x-1/2 items-center gap-1 rounded-2xl bg-foreground/85 p-1.5 text-background shadow-float backdrop-blur-md sm:gap-1.5">
          <button className={iconBtn} onClick={() => jump(tour.t - tour.chapters[chapterIdx]?.t > 2 ? chapterIdx : chapterIdx - 1)} aria-label="Previous room" title="Previous room">
            <SkipBack className="size-4" />
          </button>
          <button
            className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary text-primary-foreground transition hover:bg-primary/90"
            onClick={() => {
              if (tour.ended) seekTour(0);
              setTour({ playing: !tour.playing || tour.ended });
            }}
            aria-label={tour.playing ? "Pause" : "Play"}
            title={tour.playing ? "Pause (Space)" : "Play (Space)"}
          >
            {tour.playing ? <Pause className="size-4" /> : <Play className="size-4" />}
          </button>
          <button className={iconBtn} onClick={() => jump(chapterIdx + 1)} disabled={chapterIdx >= tour.chapters.length - 1} aria-label="Next room" title="Next room">
            <SkipForward className="size-4" />
          </button>
          <div
            className="group relative mx-1 h-9 flex-1 cursor-pointer"
            onClick={(e) => {
              const r = e.currentTarget.getBoundingClientRect();
              seekTour(((e.clientX - r.left) / r.width) * tour.total);
            }}
            role="slider"
            aria-label="Tour progress"
            aria-valuemin={0}
            aria-valuemax={Math.round(tour.total)}
            aria-valuenow={Math.round(tour.t)}
          >
            <div className="absolute inset-x-0 top-1/2 h-1.5 -translate-y-1/2 overflow-hidden rounded-full bg-white/20">
              <div className="h-full rounded-full bg-primary" style={{ width: `${pct}%` }} />
            </div>
            {tour.chapters.map((c) => (
              <span
                key={c.t}
                title={c.label}
                className="absolute top-1/2 size-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-background/80"
                style={{ left: `${tour.total ? (c.t / tour.total) * 100 : 0}%` }}
              />
            ))}
          </div>
          <span className="hidden shrink-0 font-mono text-[11px] text-background/70 sm:block">
            {fmtTime(tour.t)} / {fmtTime(tour.total)}
          </span>
          <button
            className="h-9 shrink-0 rounded-lg px-2 font-mono text-[11px] text-background/80 transition hover:bg-white/10 hover:text-background"
            onClick={() => setTour({ speed: SPEEDS[(SPEEDS.indexOf(tour.speed) + 1) % SPEEDS.length] })}
            title="Playback speed"
          >
            {tour.speed}×
          </button>
          <button className={cn(iconBtn, "hidden sm:flex")} onClick={startRecording} aria-label="Save as video" title="Save the tour as a video">
            <Download className="size-4" />
          </button>
          <button className={iconBtn} onClick={() => setMode("orbit")} aria-label="Exit the tour" title="Exit the tour (Esc)">
            <X className="size-4" />
          </button>
        </div>
      )}
    </>
  );
}

export function ModelViewer({
  url,
  stats,
  design,
  className = "",
  handlers,
  toolbarExtra,
  overlay,
  name,
  defaultRoof = true,
}: {
  url: string;
  stats: ProjectStats;
  design?: Design | null;
  className?: string;
  handlers?: SceneHandlers;
  /** extra buttons after the toolbar */
  toolbarExtra?: ReactNode;
  /** anything drawn over the view, e.g. a "placing" banner */
  overlay?: ReactNode;
  /** project name, used for the saved video's file name */
  name?: string;
  /** whether the roof starts out shown */
  defaultRoof?: boolean;
}) {
  const mode = useViewer((s) => s.mode);
  const setMode = useViewer((s) => s.setMode);
  const autoRotate = useViewer((s) => s.autoRotate);
  const setAutoRotate = useViewer((s) => s.setAutoRotate);
  const showLabels = useViewer((s) => s.showLabels);
  const setShowLabels = useViewer((s) => s.setShowLabels);
  const showRoof = useViewer((s) => s.showRoof);
  const setShowRoof = useViewer((s) => s.setShowRoof);
  const [expanded, setExpanded] = useState(false);
  const fadeRef = useRef<HTMLDivElement>(null);
  const onRecordingChange = useCallback((on: boolean) => on && setExpanded(true), []);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => useViewer.getState().setShowRoof(defaultRoof), [defaultRoof]);

  useEffect(() => () => setMode("orbit"), [setMode]);
  useEffect(() => {
    if (!expanded) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && !document.pointerLockElement && setExpanded(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [expanded]);

  const chip = "flex h-10 items-center gap-1.5 rounded-xl border border-border bg-card/90 px-3 text-xs font-medium shadow-sm backdrop-blur-md transition";
  const seg = (active: boolean) =>
    cn("flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium transition sm:px-3", active ? "bg-secondary text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground");

  return (
    <div
      ref={containerRef}
      className={cn(
        "viewer-surface relative isolate overflow-hidden rounded-2xl border border-border",
        expanded ? "fixed inset-3 z-50 shadow-float" : className,
      )}
    >
      <ErrorBoundary
        fallback={
          <div className="flex h-full items-center justify-center p-6 text-center text-sm text-destructive">
            The 3D model couldn&apos;t be loaded. Try refreshing the page.
          </div>
        }
      >
        <Canvas shadows="soft" camera={{ fov: 70, near: 0.05, far: 500, position: [8, 10, 12] }} dpr={[1, 2]} gl={{ toneMappingExposure: 1.05, alpha: true }}>
          <fog attach="fog" args={["#ece7df", 60, 220]} />
          <Suspense fallback={null}>
            <Scene url={url} stats={stats} design={design} handlers={handlers} fadeRef={fadeRef} />
          </Suspense>
        </Canvas>
      </ErrorBoundary>

      <div className="absolute left-3 top-3 flex max-w-[calc(100%-160px)] flex-wrap items-center gap-1.5 sm:left-4 sm:top-4 sm:max-w-[calc(100%-200px)]">
        <div className="flex rounded-xl border border-border bg-card/90 p-1 shadow-sm backdrop-blur-md">
          <button onClick={() => setMode("orbit")} className={seg(mode === "orbit")}>
            <Box className="size-3.5" />
            Overview
          </button>
          <button onClick={() => setMode("walk")} className={seg(mode === "walk")}>
            <Navigation className="size-3.5" />
            <span className="hidden xs:inline">Walk through</span>
            <span className="xs:hidden">Walk</span>
          </button>
          <button onClick={() => setMode("tour")} className={seg(mode === "tour")} title="Sit back and watch a guided tour of every room">
            <Clapperboard className="size-3.5" />
            <span className="hidden xs:inline">Video tour</span>
            <span className="xs:hidden">Tour</span>
          </button>
        </div>
        <button
          onClick={() => setShowRoof(!showRoof)}
          className={cn(chip, showRoof ? "text-foreground" : "text-muted-foreground hover:text-foreground")}
          aria-pressed={showRoof}
          title={showRoof ? "Take the roof off" : "Put the roof on"}
        >
          <House className="size-3.5" />
          <span className="hidden sm:inline">Roof</span>
          {showRoof && <Check className="size-3 text-primary" />}
        </button>
        {mode === "orbit" && (
          <>
            <button onClick={() => setAutoRotate(!autoRotate)} className={cn(chip, "hidden sm:flex", autoRotate ? "text-primary" : "text-muted-foreground hover:text-foreground")}>
              <Move className="size-3.5" />
              Fly around
            </button>
            <button
              onClick={() => setShowLabels(!showLabels)}
              disabled={showRoof}
              title={showRoof ? "Take the roof off to see room labels" : undefined}
              className={cn(chip, "hidden md:flex disabled:opacity-50", showLabels && !showRoof ? "text-foreground" : "text-muted-foreground")}
            >
              <ScanLine className="size-3.5" />
              Labels
              {showLabels && !showRoof && <Check className="size-3 text-primary" />}
            </button>
          </>
        )}
        {toolbarExtra}
      </div>

      <div ref={fadeRef} className="pointer-events-none absolute inset-0 bg-black opacity-0" />
      <Minimap stats={stats} design={design} />
      <RoomPill stats={stats} design={design} />
      <WalkHud />
      <TourHud container={containerRef} name={name} onRecordingChange={onRecordingChange} />
      {overlay}

      <button
        onClick={() => setExpanded(!expanded)}
        className="absolute bottom-4 right-4 flex size-9 items-center justify-center rounded-xl border border-border bg-card/90 text-muted-foreground shadow-sm backdrop-blur-md transition hover:text-foreground"
        aria-label={expanded ? "Exit full view" : "Expand the view"}
        title={expanded ? "Exit full view (Esc)" : "Expand the view"}
      >
        {expanded ? <Minimize className="size-4" /> : <Expand className="size-4" />}
      </button>
    </div>
  );
}
