"use client";

import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { createTroutGeometry } from "./troutGeometry";

import type { SceneQuality } from "./quality";

const FOG = new THREE.Color("#0a2a40");

// ─────────────────────────── Alabalık sürüsü ───────────────────────────

function TroutSchool({ count, animate }: { count: number; animate: boolean }) {
  const mesh = useRef<THREE.InstancedMesh>(null);
  const uniforms = useRef({ uTime: { value: 0 } });

  const { geometry, material, sim } = useMemo(() => {
    const geometry = createTroutGeometry();
    const phase = new Float32Array(count);
    const speed = new Float32Array(count);
    const pos: THREE.Vector3[] = [];
    const vel: THREE.Vector3[] = [];
    const scale: number[] = [];
    // Deterministik başlangıç (her yüklemede aynı düzen)
    let seed = 7;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < count; i++) {
      phase[i] = rnd() * Math.PI * 2;
      speed[i] = 0.8 + rnd() * 0.5;
      pos.push(new THREE.Vector3((rnd() - 0.5) * 14, (rnd() - 0.5) * 3, -2 - rnd() * 8));
      vel.push(new THREE.Vector3(0.6 + rnd() * 0.3, (rnd() - 0.5) * 0.1, (rnd() - 0.5) * 0.3));
      scale.push(0.65 + rnd() * 0.6);
    }
    geometry.setAttribute("aPhase", new THREE.InstancedBufferAttribute(phase, 1));
    geometry.setAttribute("aSpeed", new THREE.InstancedBufferAttribute(speed, 1));

    const material = new THREE.MeshStandardMaterial({
      vertexColors: true,
      flatShading: true,
      roughness: 0.55,
      metalness: 0.15,
      side: THREE.DoubleSide,
    });
    material.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = uniforms.current.uTime;
      shader.vertexShader = shader.vertexShader
        .replace("#include <common>", "#include <common>\nuniform float uTime;\nattribute float aPhase;\nattribute float aSpeed;")
        .replace(
          "#include <begin_vertex>",
          `#include <begin_vertex>
          float tailW = pow(clamp((1.0 - position.x) / 2.0, 0.0, 1.0), 1.7);
          transformed.z += sin(uTime * aSpeed * 5.5 + aPhase - position.x * 4.2) * 0.17 * tailW;`,
        );
    };
    return { geometry, material, sim: { pos, vel, scale } };
  }, [count]);

  useEffect(
    () => () => {
      geometry.dispose();
      material.dispose();
    },
    [geometry, material],
  );

  const tmp = useMemo(
    () => ({
      m: new THREE.Matrix4(),
      q: new THREE.Quaternion(),
      s: new THREE.Vector3(),
      dir: new THREE.Vector3(),
      x: new THREE.Vector3(1, 0, 0),
      acc: new THREE.Vector3(),
      center: new THREE.Vector3(),
      avgVel: new THREE.Vector3(),
      d: new THREE.Vector3(),
      target: new THREE.Vector3(),
    }),
    [],
  );

  const writeMatrices = () => {
    const m = mesh.current;
    if (!m) return;
    for (let i = 0; i < count; i++) {
      tmp.dir.copy(sim.vel[i]!).normalize();
      tmp.q.setFromUnitVectors(tmp.x, tmp.dir);
      const sc = sim.scale[i]!;
      tmp.s.set(sc, sc, sc);
      tmp.m.compose(sim.pos[i]!, tmp.q, tmp.s);
      m.setMatrixAt(i, tmp.m);
    }
    m.instanceMatrix.needsUpdate = true;
  };

  useEffect(writeMatrices);

  useFrame((state, delta) => {
    if (!animate) return;
    const dt = Math.min(delta, 0.05);
    const t = state.clock.elapsedTime;
    uniforms.current.uTime.value = t;
    const { pos, vel } = sim;
    tmp.center.set(0, 0, 0);
    tmp.avgVel.set(0, 0, 0);
    for (let i = 0; i < count; i++) {
      tmp.center.add(pos[i]!);
      tmp.avgVel.add(vel[i]!);
    }
    tmp.center.divideScalar(count);
    tmp.avgVel.divideScalar(count);
    // Sürünün yavaşça dolaştığı hedef (yumuşak, öngörülebilir rota)
    tmp.target.set(Math.sin(t * 0.06) * 7, Math.sin(t * 0.09) * 1.1 - 0.2, -5 + Math.cos(t * 0.045) * 3);

    for (let i = 0; i < count; i++) {
      const p = pos[i]!;
      const v = vel[i]!;
      tmp.acc.set(0, 0, 0);
      // Uyum ve hizalanma
      tmp.acc.addScaledVector(tmp.d.copy(tmp.center).sub(p), 0.025);
      tmp.acc.addScaledVector(tmp.d.copy(tmp.avgVel).sub(v), 0.08);
      tmp.acc.addScaledVector(tmp.d.copy(tmp.target).sub(p), 0.018);
      // Ayrılma
      for (let j = 0; j < count; j++) {
        if (i === j) continue;
        tmp.d.copy(p).sub(pos[j]!);
        const dist = tmp.d.length();
        if (dist < 1.1 && dist > 0.0001) tmp.acc.addScaledVector(tmp.d, ((1.1 - dist) * 0.9) / dist);
      }
      // Yumuşak sınırlar
      if (p.x > 13) tmp.acc.x -= (p.x - 13) * 0.5;
      if (p.x < -13) tmp.acc.x += (-13 - p.x) * 0.5;
      if (p.y > 2.6) tmp.acc.y -= (p.y - 2.6) * 0.6;
      if (p.y < -2.6) tmp.acc.y += (-2.6 - p.y) * 0.6;
      if (p.z > 1.5) tmp.acc.z -= (p.z - 1.5) * 0.6;
      if (p.z < -12) tmp.acc.z += (-12 - p.z) * 0.6;
      tmp.acc.y -= v.y * 0.4; // balıklar dikey hareketi sınırlı tutar

      v.addScaledVector(tmp.acc, dt);
      const sp = v.length();
      const max = 1.25;
      const min = 0.55;
      if (sp > max) v.multiplyScalar(max / sp);
      else if (sp < min) v.multiplyScalar(min / Math.max(sp, 0.0001));
      p.addScaledVector(v, dt);
    }
    writeMatrices();
  });

  return <instancedMesh ref={mesh} args={[geometry, material, count]} frustumCulled={false} />;
}

// ─────────────────────────── Kabarcıklar ───────────────────────────

function Bubbles({ count, animate }: { count: number; animate: boolean }) {
  const ref = useRef<THREE.Points>(null);
  const { geometry, material, speeds } = useMemo(() => {
    const g = new THREE.BufferGeometry();
    const p = new Float32Array(count * 3);
    const sizes = new Float32Array(count);
    const speeds = new Float32Array(count);
    let seed = 3;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < count; i++) {
      p[i * 3] = (rnd() - 0.5) * 28;
      p[i * 3 + 1] = (rnd() - 0.5) * 9;
      p[i * 3 + 2] = -rnd() * 14 + 2;
      sizes[i] = 0.4 + rnd() * 1.2;
      speeds[i] = 0.15 + rnd() * 0.45;
    }
    g.setAttribute("position", new THREE.BufferAttribute(p, 3));
    g.setAttribute("aSize", new THREE.BufferAttribute(sizes, 1));
    const m = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: { uScale: { value: 1 } },
      vertexShader: `attribute float aSize; uniform float uScale; varying float vFade;
        void main(){ vec4 mv = modelViewMatrix * vec4(position,1.0); gl_Position = projectionMatrix * mv;
        gl_PointSize = aSize * uScale * 34.0 / -mv.z; vFade = clamp(1.0 - (-mv.z - 4.0) / 16.0, 0.15, 1.0); }`,
      fragmentShader: `varying float vFade; void main(){ vec2 c = gl_PointCoord - 0.5; float r = length(c);
        if (r > 0.5) discard; float ring = smoothstep(0.5, 0.36, r) - smoothstep(0.36, 0.2, r) * 0.6;
        gl_FragColor = vec4(0.72, 0.93, 0.96, ring * 0.55 * vFade); }`,
    });
    return { geometry: g, material: m, speeds };
  }, [count]);

  const { gl } = useThree();
  useEffect(() => {
    material.uniforms.uScale!.value = gl.getPixelRatio();
  }, [gl, material]);
  useEffect(
    () => () => {
      geometry.dispose();
      material.dispose();
    },
    [geometry, material],
  );

  useFrame((state, delta) => {
    if (!animate || !ref.current) return;
    const dt = Math.min(delta, 0.05);
    const attr = geometry.getAttribute("position") as THREE.BufferAttribute;
    const arr = attr.array as Float32Array;
    const t = state.clock.elapsedTime;
    for (let i = 0; i < count; i++) {
      arr[i * 3 + 1]! += speeds[i]! * dt;
      arr[i * 3]! += Math.sin(t * 0.8 + i) * 0.002;
      if (arr[i * 3 + 1]! > 4.8) arr[i * 3 + 1] = -4.8;
    }
    attr.needsUpdate = true;
  });

  return <points ref={ref} geometry={geometry} material={material} frustumCulled={false} />;
}

// ─────────────────────────── Işık huzmeleri ve yüzey ───────────────────────────

function LightShafts({ animate }: { animate: boolean }) {
  const group = useRef<THREE.Group>(null);
  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        uniforms: { uTime: { value: 0 } },
        vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
        fragmentShader: `varying vec2 vUv; uniform float uTime;
          void main(){ float edge = smoothstep(0.0, 0.5, vUv.x) * smoothstep(1.0, 0.5, vUv.x);
          float fall = pow(vUv.y, 1.6); float flick = 0.75 + 0.25 * sin(uTime * 0.6 + vUv.x * 9.0);
          gl_FragColor = vec4(0.55, 0.86, 0.9, edge * fall * 0.11 * flick); }`,
      }),
    [],
  );
  useEffect(() => () => material.dispose(), [material]);
  const shafts = useMemo(
    () => [
      { x: -6, z: -6, w: 2.2, r: 0.18 },
      { x: -1.5, z: -8, w: 3.2, r: 0.08 },
      { x: 3.5, z: -5, w: 1.8, r: -0.12 },
      { x: 8, z: -9, w: 2.6, r: -0.2 },
      { x: 0.8, z: -3, w: 1.2, r: 0.05 },
    ],
    [],
  );
  useFrame((state) => {
    if (!animate || !group.current) return;
    material.uniforms.uTime!.value = state.clock.elapsedTime;
    group.current.children.forEach((c, i) => {
      c.rotation.z = shafts[i]!.r + Math.sin(state.clock.elapsedTime * 0.12 + i * 1.7) * 0.035;
    });
  });
  return (
    <group ref={group}>
      {shafts.map((s, i) => (
        <mesh key={i} position={[s.x, 1.2, s.z]} rotation={[0, 0, s.r]} material={material}>
          <planeGeometry args={[s.w, 12]} />
        </mesh>
      ))}
    </group>
  );
}

function WaterSurface({ animate }: { animate: boolean }) {
  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        uniforms: { uTime: { value: 0 } },
        vertexShader: `varying vec2 vUv; uniform float uTime; void main(){ vUv = uv; vec3 p = position;
          p.z += sin(p.x * 0.35 + uTime * 0.5) * 0.18 + sin(p.y * 0.5 + uTime * 0.35) * 0.14;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(p,1.0); }`,
        fragmentShader: `varying vec2 vUv; uniform float uTime;
          float caustic(vec2 p){ float c = 0.0; for(int i=0;i<3;i++){ float fi=float(i);
            p += vec2(sin(p.y*1.3+uTime*0.35+fi), cos(p.x*1.1-uTime*0.3+fi*1.7))*0.55; c += abs(sin(p.x+p.y)); }
            return pow(1.0 - c/3.0, 4.0); }
          void main(){ vec2 p = vUv * 22.0; float c = caustic(p);
          float fade = smoothstep(0.0, 0.35, vUv.y) * smoothstep(1.0, 0.6, vUv.y);
          gl_FragColor = vec4(vec3(0.42, 0.78, 0.84) * (0.25 + c * 1.4), (0.22 + c * 0.6) * fade); }`,
      }),
    [],
  );
  useEffect(() => () => material.dispose(), [material]);
  useFrame((state) => {
    if (animate) material.uniforms.uTime!.value = state.clock.elapsedTime;
  });
  return (
    <mesh position={[0, 5.2, -6]} rotation={[Math.PI / 2, 0, 0]} material={material}>
      <planeGeometry args={[60, 40, 48, 32]} />
    </mesh>
  );
}

function Riverbed({ pebbles }: { pebbles: number }) {
  const { geo, mat, matrices, colors } = useMemo(() => {
    const geo = new THREE.IcosahedronGeometry(1, 0);
    const mat = new THREE.MeshStandardMaterial({ flatShading: true, roughness: 0.95, vertexColors: false });
    const matrices: THREE.Matrix4[] = [];
    const colors: THREE.Color[] = [];
    let seed = 11;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const palette = ["#3c4a4a", "#4a5248", "#2f3e44", "#59605a", "#465454"];
    for (let i = 0; i < pebbles; i++) {
      const s = 0.15 + rnd() * 0.55;
      const m = new THREE.Matrix4().compose(
        new THREE.Vector3((rnd() - 0.5) * 30, -4.4 + s * 0.3, -rnd() * 16 + 1),
        new THREE.Quaternion().setFromEuler(new THREE.Euler(rnd() * 3, rnd() * 3, rnd() * 3)),
        new THREE.Vector3(s * (1 + rnd() * 0.6), s * 0.55, s),
      );
      matrices.push(m);
      colors.push(new THREE.Color(palette[Math.floor(rnd() * palette.length)]!));
    }
    return { geo, mat, matrices, colors };
  }, [pebbles]);
  const ref = useRef<THREE.InstancedMesh>(null);
  useEffect(() => {
    const m = ref.current;
    if (!m) return;
    matrices.forEach((mx, i) => {
      m.setMatrixAt(i, mx);
      m.setColorAt(i, colors[i]!);
    });
    m.instanceMatrix.needsUpdate = true;
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
  }, [matrices, colors]);
  useEffect(
    () => () => {
      geo.dispose();
      mat.dispose();
    },
    [geo, mat],
  );
  return (
    <group>
      <mesh position={[0, -4.5, -6]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[70, 40]} />
        <meshStandardMaterial color="#1b3238" roughness={1} />
      </mesh>
      <instancedMesh ref={ref} args={[geo, mat, pebbles]} />
    </group>
  );
}

// ─────────────────────────── Sensör işaretleri ───────────────────────────

const BEACONS = [
  { pos: [-3.2, -2.6, -2.5] as const, color: "#5BC8E8" },
  { pos: [-1.9, -2.9, -3.4] as const, color: "#7FE0B8" },
  { pos: [-0.7, -2.7, -2.8] as const, color: "#E7B86A" },
];

function SensorBeacons({ animate }: { animate: boolean }) {
  const halos = useRef<(THREE.Mesh | null)[]>([]);
  useFrame((state) => {
    if (!animate) return;
    const t = state.clock.elapsedTime;
    halos.current.forEach((h, i) => {
      if (!h) return;
      const k = (t * 0.5 + i * 0.33) % 1;
      h.scale.setScalar(1 + k * 2.2);
      (h.material as THREE.MeshBasicMaterial).opacity = 0.35 * (1 - k);
    });
  });
  return (
    <group>
      {/* Muhafaza kutusundan suya inen kablo */}
      <mesh position={[-1.9, 1.0, -3]}>
        <cylinderGeometry args={[0.02, 0.02, 7.6, 6]} />
        <meshStandardMaterial color="#2a3b44" />
      </mesh>
      {BEACONS.map((b, i) => (
        <group key={i} position={b.pos as unknown as [number, number, number]}>
          <mesh>
            <sphereGeometry args={[0.09, 12, 10]} />
            <meshBasicMaterial color={b.color} toneMapped={false} />
          </mesh>
          <mesh ref={(el) => void (halos.current[i] = el)}>
            <ringGeometry args={[0.14, 0.17, 32]} />
            <meshBasicMaterial color={b.color} transparent opacity={0.3} depthWrite={false} toneMapped={false} side={THREE.DoubleSide} />
          </mesh>
          <pointLight color={b.color} intensity={0.6} distance={2.2} />
        </group>
      ))}
    </group>
  );
}

// ─────────────────────────── Kamera ───────────────────────────

function CameraRig({ animate, scrollParallax }: { animate: boolean; scrollParallax: boolean }) {
  const pointer = useRef({ x: 0, y: 0 });
  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      pointer.current.x = (e.clientX / window.innerWidth) * 2 - 1;
      pointer.current.y = (e.clientY / window.innerHeight) * 2 - 1;
    };
    window.addEventListener("pointermove", onMove, { passive: true });
    return () => window.removeEventListener("pointermove", onMove);
  }, []);
  useFrame((state) => {
    if (!animate) return;
    const cam = state.camera;
    const scroll = scrollParallax ? Math.min(1, window.scrollY / Math.max(1, window.innerHeight)) : 0;
    // Fareye çok hafif tepki + kaydırınca kamera yavaşça derine iner
    const tx = pointer.current.x * 0.45;
    const ty = -pointer.current.y * 0.22 - scroll * 1.6;
    const tz = 6 - scroll * 1.2;
    cam.position.x += (tx - cam.position.x) * 0.03;
    cam.position.y += (ty - cam.position.y) * 0.03;
    cam.position.z += (tz - cam.position.z) * 0.03;
    cam.lookAt(0, -0.6 - scroll * 1.2, -5);
  });
  return null;
}

// ─────────────────────────── Sahne ───────────────────────────

export interface UnderwaterSceneProps {
  quality: SceneQuality;
  /** false → tek kare çizilir, döngü durur (hareket azaltma / görünmez sayfa) */
  running: boolean;
  reducedMotion: boolean;
  scrollParallax?: boolean;
  showBeacons?: boolean;
  onReady?: () => void;
}

export default function UnderwaterScene({
  quality,
  running,
  reducedMotion,
  scrollParallax = true,
  showBeacons = true,
  onReady,
}: UnderwaterSceneProps) {
  const animate = running && !reducedMotion;
  return (
    <Canvas
      dpr={quality.dpr}
      frameloop={animate ? "always" : "demand"}
      camera={{ position: [0, 0, 6], fov: 50, near: 0.1, far: 60 }}
      gl={{ antialias: true, powerPreference: "high-performance", alpha: false }}
      onCreated={({ gl, camera }) => {
        gl.setClearColor(FOG);
        camera.lookAt(0, -0.6, -5);
        onReady?.();
      }}
      aria-hidden
    >
      <fog attach="fog" args={[FOG, 4, 22]} />
      <hemisphereLight args={["#8fd8e0", "#0b2233", 0.9]} />
      <directionalLight position={[2, 8, 3]} intensity={1.15} color="#cfeef0" />
      <WaterSurface animate={animate} />
      <LightShafts animate={animate} />
      <Riverbed pebbles={quality.pebbles} />
      <TroutSchool count={quality.fish} animate={animate} />
      <Bubbles count={quality.bubbles} animate={animate} />
      {showBeacons && <SensorBeacons animate={animate} />}
      <CameraRig animate={animate} scrollParallax={scrollParallax} />
    </Canvas>
  );
}
