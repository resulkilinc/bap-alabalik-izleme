"use client";

import dynamic from "next/dynamic";
import { Component, useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { useMediaQuery, usePrefersReducedMotion } from "@/lib/hooks";
import { cn } from "@/lib/cn";
import { QUALITY_HIGH, QUALITY_LOW } from "./quality";

// 3B sahne ve three.js yalnızca istemcide, gerektiğinde yüklenir (kod bölme)
const UnderwaterScene = dynamic(() => import("./UnderwaterScene"), { ssr: false, loading: () => null });

let webglCache: boolean | null = null;
/**
 * Donanım hızlandırmalı WebGL var mı? Yazılım tabanlı sürücülerde (SwiftShader, llvmpipe)
 * sahne ana iş parçacığını kilitleyeceği için statik görsel kullanılır.
 * Test için ?scene=force ile zorlanabilir.
 */
function webglAvailable(): boolean {
  if (webglCache !== null) return webglCache;
  try {
    const c = document.createElement("canvas");
    const gl = (c.getContext("webgl2") || c.getContext("webgl")) as WebGLRenderingContext | null;
    if (!gl) return (webglCache = false);
    const force = new URLSearchParams(window.location.search).get("scene") === "force";
    const ext = gl.getExtension("WEBGL_debug_renderer_info");
    const renderer = ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : "";
    webglCache = force || !/swiftshader|llvmpipe|software|softpipe|basic render/i.test(renderer);
    gl.getExtension("WEBGL_lose_context")?.loseContext();
  } catch {
    webglCache = false;
  }
  return webglCache;
}
const noopSubscribe = () => () => {};

class SceneBoundary extends Component<{ children: ReactNode; fallback: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

/** WebGL yoksa gösterilen statik sualtı görseli (aynı renk dili, sıfır JS maliyeti). */
export function StaticWater({ className }: { className?: string }) {
  return (
    <div className={cn("absolute inset-0 overflow-hidden bg-[#0a2a40]", className)} aria-hidden data-testid="static-water">
      <div className="absolute inset-0 bg-[radial-gradient(120%_70%_at_50%_-10%,rgba(120,210,220,0.35),transparent_60%),linear-gradient(180deg,#123f56_0%,#0a2a40_55%,#071c2c_100%)]" />
      <svg className="absolute inset-0 h-full w-full opacity-60" viewBox="0 0 1200 700" preserveAspectRatio="xMidYMid slice">
        {[160, 420, 690, 930].map((x, i) => (
          <polygon key={x} points={`${x - 40 - i * 6},0 ${x + 40 + i * 6},0 ${x + 140},700 ${x - 60},700`} fill="rgba(140,215,225,0.05)" />
        ))}
        {[
          [300, 380, 1.1],
          [520, 300, 0.8],
          [760, 420, 1.3],
          [930, 330, 0.9],
          [640, 470, 0.7],
        ].map(([x, y, s], i) => (
          <g key={i} transform={`translate(${x} ${y}) scale(${s})`} fill="#3f5a48" opacity={0.75 - i * 0.08}>
            <path d="M-60 0c18-16 54-22 84-10l20-14-6 22 22 2-22 4 6 22-20-14C-6 20-42 16-60 0Z" />
            <path d="M-46 2c16 6 40 6 64-2" stroke="#c9878a" strokeWidth="4" fill="none" />
          </g>
        ))}
      </svg>
    </div>
  );
}

/**
 * Sahne barındırıcı:
 * - WebGL yoksa veya sahne hata verirse statik görsel
 * - prefers-reduced-motion → tek kare, animasyon yok
 * - Mobilde düşük kalite profili (daha az balık/kabarcık, düşük DPR)
 * - Ekranda görünmüyorsa veya sekme gizliyse döngü durur
 */
export function SceneHost({
  className,
  scrollParallax = true,
  showBeacons = true,
  forceLow = false,
}: {
  className?: string;
  scrollParallax?: boolean;
  showBeacons?: boolean;
  forceLow?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const reduced = usePrefersReducedMotion();
  const mobile = useMediaQuery("(max-width: 768px), (pointer: coarse)");
  const supported = useSyncExternalStore<boolean | null>(noopSubscribe, webglAvailable, () => null);
  const [visible, setVisible] = useState(true);
  const [pageVisible, setPageVisible] = useState(true);
  const [ready, setReady] = useState(false);
  const [idle, setIdle] = useState(false);

  // 3B sahne, sayfa etkileşime hazır olduktan sonra (boşta) yüklenir
  useEffect(() => {
    const w = window as Window & {
      requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    };
    if (w.requestIdleCallback) {
      const id = w.requestIdleCallback(() => setIdle(true), { timeout: 1500 });
      return () => w.cancelIdleCallback?.(id);
    }
    const t = setTimeout(() => setIdle(true), 300);
    return () => clearTimeout(t);
  }, []);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => setVisible(!!e?.isIntersecting), { threshold: 0.01 });
    io.observe(el);
    const onVis = () => setPageVisible(document.visibilityState === "visible");
    document.addEventListener("visibilitychange", onVis);
    return () => {
      io.disconnect();
      document.removeEventListener("visibilitychange", onVis);
    };
  }, []);

  const fallback = <StaticWater />;

  return (
    <div
      ref={ref}
      className={cn("absolute inset-0", className)}
      data-testid="scene-host"
      data-webgl={supported === null ? "pending" : String(supported)}
    >
      <StaticWater className={cn("transition-opacity duration-1000", ready && "opacity-0")} />
      {supported && idle && (
        <SceneBoundary fallback={fallback}>
          <div className={cn("absolute inset-0 transition-opacity duration-1000", ready ? "opacity-100" : "opacity-0")}>
            <UnderwaterScene
              quality={mobile || forceLow ? QUALITY_LOW : QUALITY_HIGH}
              running={visible && pageVisible}
              reducedMotion={reduced}
              scrollParallax={scrollParallax}
              showBeacons={showBeacons}
              onReady={() => setReady(true)}
            />
          </div>
        </SceneBoundary>
      )}
    </div>
  );
}
