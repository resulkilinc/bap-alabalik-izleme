/** 3B sahne kalite profilleri (three.js'i içe aktarmaz; ana pakete yük bindirmez). */
export interface SceneQuality {
  fish: number;
  bubbles: number;
  pebbles: number;
  dpr: [number, number];
}

export const QUALITY_HIGH: SceneQuality = { fish: 20, bubbles: 260, pebbles: 60, dpr: [1, 1.75] };
export const QUALITY_LOW: SceneQuality = { fish: 9, bubbles: 90, pebbles: 24, dpr: [1, 1.25] };
