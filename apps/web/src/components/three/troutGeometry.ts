import * as THREE from "three";

/**
 * Özgün, procedural düşük poligonlu gökkuşağı alabalığı (Oncorhynchus mykiss) geometrisi.
 * Harici model veya doku kullanılmaz; lisans sorunu yoktur.
 * Burun +x yönündedir, boy ≈ 2 birim. Renkler köşe rengi olarak verilir:
 * zeytin yeşili sırt, pembe yanal bant, gümüşi karın.
 */
const SECTIONS: { x: number; h: number; w: number; yc: number }[] = [
  { x: 1.0, h: 0.015, w: 0.012, yc: -0.01 },
  { x: 0.86, h: 0.15, w: 0.09, yc: -0.005 },
  { x: 0.62, h: 0.25, w: 0.14, yc: 0.01 },
  { x: 0.32, h: 0.3, w: 0.165, yc: 0.02 },
  { x: 0.02, h: 0.285, w: 0.15, yc: 0.02 },
  { x: -0.28, h: 0.22, w: 0.11, yc: 0.01 },
  { x: -0.52, h: 0.135, w: 0.07, yc: 0.0 },
  { x: -0.7, h: 0.075, w: 0.038, yc: 0.0 },
];
const RING = 9;

const BACK = new THREE.Color("#4f5f34");
const BAND = new THREE.Color("#d08a8c");
const FLANK = new THREE.Color("#9aa58a");
const BELLY = new THREE.Color("#d5dcdc");
const FIN = new THREE.Color("#6f7356");

function bodyColor(yNorm: number, out: THREE.Color): THREE.Color {
  // yNorm: -1 (karın) … +1 (sırt)
  if (yNorm > 0.45) return out.copy(BACK);
  if (yNorm > 0.12) return out.copy(FLANK).lerp(BACK, ((yNorm - 0.12) / 0.33) * 0.6);
  if (yNorm > -0.2) return out.copy(BAND);
  return out.copy(BELLY);
}

export function createTroutGeometry(): THREE.BufferGeometry {
  const pos: number[] = [];
  const col: number[] = [];
  const c = new THREE.Color();

  const ringPoint = (s: (typeof SECTIONS)[number], k: number) => {
    const a = (k / RING) * Math.PI * 2;
    const y = Math.cos(a) * s.h * 0.5 + s.yc;
    const z = Math.sin(a) * s.w * 0.5;
    return { p: [s.x, y, z] as const, yn: Math.cos(a) };
  };

  const tri = (a: readonly number[], b: readonly number[], d: readonly number[], color: THREE.Color) => {
    pos.push(...a, ...b, ...d);
    for (let i = 0; i < 3; i++) col.push(color.r, color.g, color.b);
  };

  for (let i = 0; i < SECTIONS.length - 1; i++) {
    const s0 = SECTIONS[i]!;
    const s1 = SECTIONS[i + 1]!;
    for (let k = 0; k < RING; k++) {
      const a = ringPoint(s0, k);
      const b = ringPoint(s0, k + 1);
      const d = ringPoint(s1, k);
      const e = ringPoint(s1, k + 1);
      bodyColor((a.yn + b.yn + d.yn + e.yn) / 4, c);
      // Hafif koyu benekler: sırt bölgesinde rastlantısal ton farkı
      if ((a.yn + b.yn) / 2 > 0.3 && (i * 7 + k * 3) % 5 === 0) c.multiplyScalar(0.72);
      tri(a.p, d.p, b.p, c);
      tri(b.p, d.p, e.p, c);
    }
  }
  // Kuyruk sapı kapağı
  const last = SECTIONS[SECTIONS.length - 1]!;
  for (let k = 0; k < RING; k++) {
    const a = ringPoint(last, k);
    const b = ringPoint(last, k + 1);
    tri(a.p, b.p, [last.x - 0.01, last.yc, 0], FIN);
  }

  // Kuyruk yüzgeci (hafif çatallı, iki yüzlü)
  const tail: [number, number][] = [
    [-0.68, 0.035],
    [-1.0, 0.27],
    [-0.9, 0.0],
    [-1.0, -0.25],
    [-0.68, -0.035],
  ];
  const tc = new THREE.Color().copy(FIN).lerp(BAND, 0.25);
  const t0 = [tail[0]![0], tail[0]![1], 0] as const;
  for (let i = 1; i < tail.length - 1; i++) {
    const p1 = [tail[i]![0], tail[i]![1], 0] as const;
    const p2 = [tail[i + 1]![0], tail[i + 1]![1], 0] as const;
    tri(t0, p1, p2, tc);
    tri(t0, p2, p1, tc);
  }

  // Sırt yüzgeci
  const dorsal = [
    [0.18, 0.165, 0],
    [-0.12, 0.29, 0],
    [-0.16, 0.13, 0],
  ] as const;
  tri(dorsal[0], dorsal[1], dorsal[2], FIN);
  tri(dorsal[0], dorsal[2], dorsal[1], FIN);
  // Yağ yüzgeci (adipoz) — alabalığın ayırt edici küçük yüzgeci
  const adipose = [
    [-0.44, 0.08, 0],
    [-0.54, 0.13, 0],
    [-0.58, 0.07, 0],
  ] as const;
  tri(adipose[0], adipose[1], adipose[2], FIN);
  tri(adipose[0], adipose[2], adipose[1], FIN);
  // Karın yüzgeçleri
  for (const side of [1, -1]) {
    const pec = [
      [0.55, -0.08, 0.07 * side],
      [0.32, -0.18, 0.16 * side],
      [0.38, -0.09, 0.08 * side],
    ] as const;
    tri(pec[0], pec[1], pec[2], FIN);
    tri(pec[0], pec[2], pec[1], FIN);
  }

  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  g.computeVertexNormals();
  g.computeBoundingSphere();
  return g;
}
