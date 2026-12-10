"use client";

/* eslint-disable react-hooks/immutability -- the camera is a mutable three.js object driven from the render loop */

import { Hud, OrthographicCamera } from "@react-three/drei";
import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo, useRef, type RefObject } from "react";
import * as THREE from "three";
import type { ProjectStats } from "@/lib/api";
import type { Design } from "@/lib/design";
import { buildTour, type Shot } from "@/lib/tour";
import { useViewer } from "@/store/viewer";

/** Drives the camera along the planned tour. */
export function TourCamera({ stats, design, fadeRef }: { stats: ProjectStats; design?: Design | null; fadeRef: RefObject<HTMLDivElement | null> }) {
  const camera = useThree((s) => s.camera);
  const plan = useMemo(() => buildTour(stats, design), [stats, design]);
  const t = useRef(0);
  const seg = useRef(-1);
  const seekN = useRef<number | null>(null);
  const snap = useRef(true);
  const lastReport = useRef(0);
  const shot = useMemo<Shot>(() => ({ pos: new THREE.Vector3(), look: new THREE.Vector3(), fade: 0 }), []);
  const aim = useMemo(() => new THREE.PerspectiveCamera(), []); // a camera, so lookAt points its -Z (view direction) at the target

  useEffect(() => {
    useViewer.getState().setTour({ total: plan.total, chapters: plan.chapters });
  }, [plan]);

  // The overview fits its clipping planes tightly to the model; the tour flies around it, so reset them.
  useEffect(() => {
    const cam = camera as THREE.PerspectiveCamera;
    const fov = cam.fov;
    cam.near = 0.05;
    cam.far = 500;
    cam.fov = 78; // a little wider than walking, so each room reads in one view
    cam.updateProjectionMatrix();
    return () => {
      cam.fov = fov;
      cam.updateProjectionMatrix();
    };
  }, [camera]);

  useFrame((state, rawDt) => {
    const st = useViewer.getState();
    const { tour, tourSeek } = st;
    if (tourSeek && tourSeek.n !== seekN.current) {
      seekN.current = tourSeek.n;
      t.current = Math.min(Math.max(tourSeek.t, 0), plan.total);
      snap.current = true;
    }
    const dt = Math.min(rawDt, 0.1);
    if (tour.playing && !tour.ended) t.current += dt * tour.speed;
    let ended = false;
    if (t.current >= plan.total) {
      t.current = plan.total;
      ended = true;
    }

    // Find the segment (they're in order, so search from the last one).
    let i = Math.max(0, Math.min(seg.current, plan.segments.length - 1));
    while (i < plan.segments.length - 1 && t.current >= plan.starts[i + 1]) i++;
    while (i > 0 && t.current < plan.starts[i]) i--;
    const s = plan.segments[i];
    const u = Math.min(1, (t.current - plan.starts[i]) / s.duration);
    s.sample(u, shot);

    // A cut or a seek snaps; otherwise ease the view so direction changes feel like a person turning.
    const cutSwap = s.cut && Math.abs(u - 0.5) < 0.05;
    camera.position.copy(shot.pos);
    aim.position.copy(shot.pos);
    aim.lookAt(shot.look);
    if (snap.current || cutSwap) camera.quaternion.copy(aim.quaternion);
    else camera.quaternion.slerp(aim.quaternion, 1 - Math.exp(-dt * 5));
    snap.current = false;
    if (fadeRef.current) fadeRef.current.style.opacity = String(shot.fade);

    if (i !== seg.current || ended !== tour.ended || state.clock.elapsedTime - lastReport.current > 0.12) {
      lastReport.current = state.clock.elapsedTime;
      const changed = i !== seg.current;
      seg.current = i;
      st.setTour({
        t: t.current,
        ended,
        playing: ended ? false : tour.playing,
        ...(changed || !tour.caption ? { caption: s.caption } : {}),
      });
      const d = new THREE.Vector3();
      camera.getWorldDirection(d);
      st.setPlayer({ x: camera.position.x, z: camera.position.z, yaw: Math.atan2(d.x, -d.z) });
    }
  });
  return null;
}

/** The room caption drawn into the 3D canvas itself, so it ends up in recorded videos. */
export function VideoCaption() {
  const caption = useViewer((s) => s.tour.caption);
  const size = useThree((s) => s.size);
  const { texture, w, h } = useMemo(() => {
    const scale = 2;
    const font = getComputedStyle(document.body).fontFamily || "sans-serif";
    const probe = document.createElement("canvas").getContext("2d")!;
    probe.font = `600 34px ${font}`;
    const titleW = caption ? probe.measureText(caption.title).width : 0;
    probe.font = `400 20px ${font}`;
    const detailW = caption?.detail ? probe.measureText(caption.detail).width : 0;
    const w = Math.ceil(Math.min(760, Math.max(titleW, detailW) + 76));
    const h = caption?.detail ? 106 : 78;
    const c = document.createElement("canvas");
    c.width = w * scale;
    c.height = h * scale;
    const g = c.getContext("2d")!;
    g.scale(scale, scale);
    if (caption) {
      g.fillStyle = "rgba(28,31,36,0.78)";
      g.beginPath();
      g.roundRect(0, 0, w, h, 18);
      g.fill();
      g.fillStyle = "#c2622d";
      g.beginPath();
      g.roundRect(24, 22, 5, h - 44, 3);
      g.fill();
      g.fillStyle = "#ffffff";
      g.font = `600 34px ${font}`;
      g.fillText(caption.title, 46, caption.detail ? 54 : 51, w - 64);
      if (caption.detail) {
        g.fillStyle = "rgba(255,255,255,0.78)";
        g.font = `400 20px ${font}`;
        g.fillText(caption.detail, 46, 84, w - 64);
      }
    }
    const texture = new THREE.CanvasTexture(c);
    texture.colorSpace = THREE.SRGBColorSpace;
    return { texture, w, h };
  }, [caption]);
  useEffect(() => () => texture.dispose(), [texture]);

  const k = Math.min(1, size.width / 1100) * 0.9 + 0.1;
  const margin = 28 * k;
  return (
    <Hud renderPriority={1}>
      <OrthographicCamera makeDefault position={[0, 0, 10]} />
      <mesh position={[-size.width / 2 + margin + (w * k) / 2, -size.height / 2 + margin + (h * k) / 2, 0]}>
        <planeGeometry args={[w * k, h * k]} />
        <meshBasicMaterial map={texture} transparent toneMapped={false} />
      </mesh>
    </Hud>
  );
}
