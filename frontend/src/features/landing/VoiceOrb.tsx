"use client";

import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo, useRef, useState } from "react";
import { onFrameRate } from "@/lib/perf";
import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";

/** Soft studio reflections without downloading an HDR file. */
function Studio() {
  const { gl, scene } = useThree();
  useEffect(() => {
    const pmrem = new THREE.PMREMGenerator(gl);
    const target = pmrem.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = target.texture;
    return () => { scene.environment = null; target.dispose(); pmrem.dispose(); };
  }, [gl, scene]);
  return null;
}

function Orb({ pointer, intro, split, onImpact }: { pointer: React.MutableRefObject<{ x: number; y: number; energy: number; cx: number; cy: number }>; intro: boolean; split: boolean; onImpact?: () => void }) {
  const group = useRef<THREE.Group>(null);
  const drag = useRef({ x: 0, y: 0, active: false });
  const { gl } = useThree();
  // Drag: turns the orb by hand, then it eases back to following the pointer and scroll.
  useEffect(() => {
    const el = gl.domElement;
    el.style.touchAction = "pan-y";
    el.style.cursor = "grab";
    let lastX = 0, lastY = 0;
    const down = (e: PointerEvent) => { drag.current.active = true; lastX = e.clientX; lastY = e.clientY; el.setPointerCapture(e.pointerId); el.style.cursor = "grabbing"; };
    const move = (e: PointerEvent) => {
      if (!drag.current.active) return;
      drag.current.y += (e.clientX - lastX) * 0.012;
      drag.current.x += (e.clientY - lastY) * 0.012;
      lastX = e.clientX; lastY = e.clientY;
    };
    const up = () => { drag.current.active = false; el.style.cursor = "grab"; };
    el.addEventListener("pointerdown", down); el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", up); el.addEventListener("pointercancel", up);
    return () => { el.removeEventListener("pointerdown", down); el.removeEventListener("pointermove", move); el.removeEventListener("pointerup", up); el.removeEventListener("pointercancel", up); };
  }, [gl]);
  const mesh = useRef<THREE.Mesh>(null);
  const miniGeometry = useMemo(() => new THREE.SphereGeometry(1, 48, 32), []);
  const geometry = useMemo(() => new THREE.SphereGeometry(1, 72, 48), []);
  const base = useMemo(() => Float32Array.from(geometry.attributes.position.array as ArrayLike<number>), [geometry]);
  const energy = useRef(0);
  const { camera } = useThree();

  // Intro drop: the ball falls from above the frame, lands with a squash, bounces once or twice, then settles into the usual float.
  const phys = useRef({ y: intro ? 3.6 : 0, vy: 0, wait: 0.45, done: !intro, bounces: 0, sq: 0, sqv: 0, blend: intro ? 0 : 1 });
  // Split: the ball divides into three small feature orbs (positions match the labels in OrbHero), then they merge back.
  const MINI = [{ x: -0.78, y: -0.1, color: "#617891" }, { x: 0, y: 0.42, color: "#d5b893" }, { x: 0.78, y: -0.1, color: "#6f4d38" }];
  const minis = useRef<(THREE.Mesh | null)[]>([]);
  const spring = useRef({ x: 0, v: 0 });
  const pull = useRef({ dir: new THREE.Vector3(0, 0, 1), strength: 0 });
  const tmp = useMemo(() => ({ target: new THREE.Vector3(), local: new THREE.Vector3(), inv: new THREE.Quaternion() }), []);

  useFrame(({ clock }, delta) => {
    const t = clock.getElapsedTime();
    const p = pointer.current;
    const ease = Math.min(1, delta * 4);
    const dt = Math.min(delta, 0.05);
    energy.current += (Math.min(1, p.energy) - energy.current) * Math.min(1, delta * 3);
    p.energy *= 0.94;

    const scroll = Math.min(window.scrollY / 900, 1.4);
    if (!drag.current.active) { drag.current.x *= 0.96; drag.current.y *= 0.96; }
    if (group.current) {
      group.current.rotation.y += ((p.x * 0.45 + scroll * 1.1 + drag.current.y) - group.current.rotation.y) * ease;
      group.current.rotation.x += ((-p.y * 0.3 + drag.current.x) - group.current.rotation.x) * ease;
      const f = phys.current;
      if (!f.done) {
        if (f.wait > 0) f.wait -= dt;
        else {
          f.vy -= 11 * dt;
          f.y += f.vy * dt;
          if (f.y <= 0) {
            f.y = 0;
            if (f.bounces === 0) { onImpact?.(); f.sq = 0.35; f.sqv = 6; }
            f.bounces += 1;
            f.vy = -f.vy * 0.26;
            if (f.vy < 0.7) { f.vy = 0; f.done = true; }
          }
        }
      } else f.blend = Math.min(1, f.blend + dt * 0.9);
      // squash spring: flattens on landing, wobbles back to round
      f.sqv += (-170 * f.sq - 9 * f.sqv) * dt;
      f.sq += f.sqv * dt;
      const squash = Math.max(-0.5, Math.min(1, f.sq));
      group.current.scale.set(1 + 0.16 * squash, 1 - 0.3 * squash, 1 + 0.16 * squash);
      group.current.position.y = f.y + (Math.sin(t * 0.5) * 0.07 - scroll * 0.18) * f.blend - 0.3 * squash;
    }

    // Spring toward split (1) or joined (0); a little overshoot makes the pieces pop apart and snap back together.
    const sp = spring.current;
    sp.v += ((split ? 1 : 0) - sp.x) * 90 * dt - sp.v * 9.5 * dt;
    sp.x += sp.v * dt;
    const k = Math.max(0, sp.x);
    const sm = (a: number, b: number, v: number) => { const q = Math.min(1, Math.max(0, (v - a) / (b - a))); return q * q * (3 - 2 * q); };
    if (group.current) {
      const m = 1 - sm(0, 0.5, k);
      group.current.scale.multiplyScalar(Math.max(0.0001, m));
      group.current.visible = m > 0.01;
    }
    MINI.forEach((m, i) => {
      const mesh = minis.current[i];
      if (!mesh) return;
      const bob = Math.sin(t * 1.2 + i * 2.1) * 0.035;
      mesh.visible = k > 0.02;
      mesh.position.set(m.x * k, m.y * k + bob * k, 0);
      mesh.scale.setScalar(0.36 * sm(0.05, 0.6, k) + 0.0001);
      mesh.rotation.y = t * 0.5 + i;
    });

    // Where is the cursor relative to the ball? It pulls the nearest side of the surface toward itself, smoothly.
    const rect = gl.domElement.getBoundingClientRect();
    const radius = Math.max(1, rect.width * 0.36);
    const ox = (p.cx - (rect.left + rect.width / 2)) / radius;
    const oy = -(p.cy - (rect.top + rect.height / 2)) / radius;
    const dist = Math.hypot(ox, oy);
    const near = dist > 8 ? 0 : 1 - THREE.MathUtils.smoothstep(dist, 1.0, 2.8);
    const inside = Math.sqrt(Math.max(0, 1 - Math.min(1, dist * dist)));
    tmp.target.set(ox, oy, Math.max(inside, 0.3)).normalize();
    pull.current.dir.lerp(tmp.target, Math.min(1, delta * 5)).normalize();
    pull.current.strength += (near - pull.current.strength) * Math.min(1, delta * 3.2);
    // Express the pull direction in the ball's own (rotated) space so it sticks to the right side of the surface.
    if (group.current) tmp.inv.copy(group.current.quaternion).invert();
    tmp.local.copy(pull.current.dir).applyQuaternion(tmp.inv);
    const [ax, ay, az] = [tmp.local.x, tmp.local.y, tmp.local.z];
    const strength = pull.current.strength;

    const amp = 0.05 + energy.current * 0.1;
    const pos = geometry.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const x = base[i * 3], y = base[i * 3 + 1], z = base[i * 3 + 2];
      const wave = Math.sin(x * 2.2 + t * 0.7) * 0.5 + Math.sin(y * 3.1 - t * 0.55) * 0.3 + Math.sin(z * 2.7 + t * 0.45) * 0.2;
      const away = 1 - (x * ax + y * ay + z * az); // 0 facing the cursor, 2 on the far side
      const bulge = strength * (0.26 * Math.exp(-away * 5.5) - 0.07 * Math.exp(-Math.pow(away - 0.55, 2) / 0.05));
      const r = 1 + amp * wave + bulge;
      pos.setXYZ(i, x * r, y * r, z * r);
    }
    pos.needsUpdate = true;
    geometry.computeVertexNormals();

    camera.position.x = Math.sin(t * 0.12) * 0.18;
    camera.position.z = 4.3 + scroll * 0.7;
    camera.lookAt(0, 0, 0);
  });

  return (
    <>
    <group ref={group}>
      <mesh ref={mesh} geometry={geometry}>
        <meshPhysicalMaterial color="#617891" metalness={0.9} roughness={0.16} clearcoat={0.7} clearcoatRoughness={0.2} envMapIntensity={1.2} />
      </mesh>
    </group>
    {MINI.map((m, i) => (
      <mesh key={i} ref={(el) => { minis.current[i] = el; }} visible={false} geometry={miniGeometry}>
        <meshPhysicalMaterial color={m.color} metalness={0.9} roughness={0.16} clearcoat={0.7} clearcoatRoughness={0.2} envMapIntensity={1.2} />
      </mesh>
    ))}
    </>
  );
}

export default function VoiceOrb({ active, onReady, onLost, intro = false, split = false, onImpact }: { active: boolean; onReady: () => void; onLost?: () => void; intro?: boolean; split?: boolean; onImpact?: () => void }) {
  const pointer = useRef({ x: 0, y: 0, energy: 0, cx: -9999, cy: -9999 });
  // Sharper on capable screens; a device that struggles drops to 1x pixels so the orb stays smooth.
  const [dpr, setDpr] = useState(() => Math.min(window.devicePixelRatio || 1, window.innerWidth < 768 ? 1.25 : 1.5));
  useEffect(() => onFrameRate((slow) => { if (slow) setDpr(1); }), []);

  useEffect(() => {
    let lastX = 0, lastY = 0;
    const move = (e: PointerEvent) => {
      const x = (e.clientX / window.innerWidth) * 2 - 1;
      const y = (e.clientY / window.innerHeight) * 2 - 1;
      const speed = Math.hypot(x - lastX, y - lastY);
      lastX = x; lastY = y;
      pointer.current.x = x; pointer.current.y = y; pointer.current.cx = e.clientX; pointer.current.cy = e.clientY;
      pointer.current.energy = Math.min(1, pointer.current.energy + speed * 2.5);
    };
    window.addEventListener("pointermove", move, { passive: true });
    return () => window.removeEventListener("pointermove", move);
  }, []);

  return (
    <Canvas
      frameloop={active ? "always" : "never"}
      dpr={dpr}
      camera={{ fov: 32, position: [0, 0, 4.3] }}
      gl={{ antialias: true, alpha: true, powerPreference: "default", failIfMajorPerformanceCaveat: false }}
      onCreated={({ gl }) => {
        // If the browser drops the WebGL context (GPU reset/crash), fall back to the CSS sphere.
        gl.domElement.addEventListener("webglcontextlost", () => onLost?.(), { once: true });
        onReady();
      }}
      aria-hidden="true"
    >
      <Studio />
      <directionalLight position={[3, 4, 3]} intensity={1.3} color="#ffffff" />
      <directionalLight position={[-4, -1, -2]} intensity={0.6} color="#d5b893" />
      <Orb pointer={pointer} intro={intro} split={split} onImpact={onImpact} />
    </Canvas>
  );
}
