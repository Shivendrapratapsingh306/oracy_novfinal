"use client";

import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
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

function Orb({ pointer }: { pointer: React.MutableRefObject<{ x: number; y: number; energy: number }> }) {
  const group = useRef<THREE.Group>(null);
  const drag = useRef({ x: 0, y: 0, active: false });
  const { gl } = useThree();
  // Drag to inspect: turns the orb by hand, then it eases back to following the pointer and scroll.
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
  const geometry = useMemo(() => new THREE.SphereGeometry(1, 72, 48), []);
  const base = useMemo(() => Float32Array.from(geometry.attributes.position.array as ArrayLike<number>), [geometry]);
  const energy = useRef(0);
  const { camera } = useThree();

  useFrame(({ clock }, delta) => {
    const t = clock.getElapsedTime();
    const p = pointer.current;
    energy.current += (Math.min(1, p.energy) - energy.current) * Math.min(1, delta * 3);
    p.energy *= 0.94;
    const amp = 0.06 + energy.current * 0.12;
    const pos = geometry.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const x = base[i * 3], y = base[i * 3 + 1], z = base[i * 3 + 2];
      const wave = Math.sin(x * 2.2 + t * 0.7) * 0.5 + Math.sin(y * 3.1 - t * 0.55) * 0.3 + Math.sin(z * 2.7 + t * 0.45) * 0.2;
      const r = 1 + amp * wave;
      pos.setXYZ(i, x * r, y * r, z * r);
    }
    pos.needsUpdate = true;
    geometry.computeVertexNormals();

    const scroll = Math.min(window.scrollY / 900, 1.4);
    if (!drag.current.active) { drag.current.x *= 0.96; drag.current.y *= 0.96; }
    if (group.current) {
      group.current.rotation.y += ((p.x * 0.45 + scroll * 1.1 + drag.current.y) - group.current.rotation.y) * Math.min(1, delta * 4);
      group.current.rotation.x += ((-p.y * 0.3 + drag.current.x) - group.current.rotation.x) * Math.min(1, delta * 4);
      group.current.position.y = Math.sin(t * 0.5) * 0.04 - scroll * 0.18;
    }
    camera.position.x = Math.sin(t * 0.12) * 0.18;
    camera.position.z = 4.3 + scroll * 0.7;
    camera.lookAt(0, 0, 0);
  });

  return (
    <group ref={group}>
      <mesh ref={mesh} geometry={geometry}>
        <meshPhysicalMaterial color="#6f93f3" metalness={0.9} roughness={0.16} clearcoat={0.7} clearcoatRoughness={0.2} envMapIntensity={1.2} />
      </mesh>
    </group>
  );
}

export default function VoiceOrb({ active, onReady }: { active: boolean; onReady: () => void }) {
  const pointer = useRef({ x: 0, y: 0, energy: 0 });

  useEffect(() => {
    let lastX = 0, lastY = 0;
    const move = (e: PointerEvent) => {
      const x = (e.clientX / window.innerWidth) * 2 - 1;
      const y = (e.clientY / window.innerHeight) * 2 - 1;
      const speed = Math.hypot(x - lastX, y - lastY);
      lastX = x; lastY = y;
      pointer.current.x = x; pointer.current.y = y;
      pointer.current.energy = Math.min(1, pointer.current.energy + speed * 2.5);
    };
    window.addEventListener("pointermove", move, { passive: true });
    return () => window.removeEventListener("pointermove", move);
  }, []);

  return (
    <Canvas
      frameloop={active ? "always" : "never"}
      dpr={[1, 1.75]}
      camera={{ fov: 32, position: [0, 0, 4.3] }}
      gl={{ antialias: true, alpha: true, powerPreference: "high-performance" }}
      onCreated={onReady}
      aria-hidden="true"
    >
      <Studio />
      <directionalLight position={[3, 4, 3]} intensity={1.3} color="#ffffff" />
      <directionalLight position={[-4, -1, -2]} intensity={0.6} color="#9fb4ff" />
      <Orb pointer={pointer} />
    </Canvas>
  );
}
