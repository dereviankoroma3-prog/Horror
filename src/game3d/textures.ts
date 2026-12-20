import * as THREE from 'three';

export interface HouseTextures {
  woodFloor: THREE.CanvasTexture;
  darkWood: THREE.CanvasTexture;
  wallpaper: THREE.CanvasTexture;
  wallpaperGreen: THREE.CanvasTexture;
  tileKitchen: THREE.CanvasTexture;
  tileBath: THREE.CanvasTexture;
  plasterCeiling: THREE.CanvasTexture;
  brick: THREE.CanvasTexture;
  rug: THREE.CanvasTexture;
  doorWood: THREE.CanvasTexture;
  windowGlass: THREE.CanvasTexture;
  portrait: THREE.CanvasTexture;
  dispose: () => void;
}

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  return [c, ctx];
}

function finalizeTexture(
  canvas: HTMLCanvasElement,
  repeatX: number,
  repeatY: number,
  maxAnisotropy: number
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = maxAnisotropy;
  tex.needsUpdate = true;
  return tex;
}

export function createHouseTextures(maxAnisotropy: number): HouseTextures {
  // 1. Aged dark oak creaking floorboards
  const [wfC, wf] = makeCanvas(512, 512);
  wf.fillStyle = '#332318';
  wf.fillRect(0, 0, 512, 512);
  const plankCount = 8;
  const plankH = 512 / plankCount;
  for (let i = 0; i < plankCount; i++) {
    const shade = 38 + ((i * 19) % 18);
    wf.fillStyle = `rgb(${shade + 18}, ${shade}, ${shade - 12})`;
    wf.fillRect(0, i * plankH + 1, 512, plankH - 2);
    // Grain streaks
    for (let g = 0; g < 18; g++) {
      const gy = i * plankH + 3 + Math.random() * (plankH - 6);
      wf.strokeStyle = `rgba(18, 10, 5, ${0.12 + Math.random() * 0.18})`;
      wf.lineWidth = 1 + Math.random() * 1.6;
      wf.beginPath();
      wf.moveTo(0, gy);
      wf.bezierCurveTo(170, gy + (Math.random() - 0.5) * 6, 340, gy + (Math.random() - 0.5) * 6, 512, gy);
      wf.stroke();
    }
    // Cross joints
    const jointX = (i * 173 + 90) % 440 + 36;
    wf.fillStyle = 'rgba(10, 6, 3, 0.75)';
    wf.fillRect(jointX, i * plankH, 2, plankH);
    // Seam line
    wf.fillStyle = 'rgba(8, 4, 2, 0.85)';
    wf.fillRect(0, i * plankH, 512, 2);
  }
  // Grime patches
  for (let d = 0; d < 28; d++) {
    const gx = Math.random() * 512;
    const gy = Math.random() * 512;
    const gr = wf.createRadialGradient(gx, gy, 2, gx, gy, 38 + Math.random() * 44);
    gr.addColorStop(0, 'rgba(12, 9, 6, 0.34)');
    gr.addColorStop(1, 'rgba(12, 9, 6, 0)');
    wf.fillStyle = gr;
    wf.beginPath();
    wf.arc(gx, gy, 80, 0, Math.PI * 2);
    wf.fill();
  }
  const woodFloor = finalizeTexture(wfC, 4, 4, maxAnisotropy);

  // 2. Dark weathered furniture wood
  const [dwC, dw] = makeCanvas(256, 256);
  dw.fillStyle = '#2b1c12';
  dw.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 60; i++) {
    dw.fillStyle = `rgba(${18 + (i % 24)}, ${12 + (i % 15)}, ${8 + (i % 10)}, 0.35)`;
    dw.fillRect(0, i * 4.3, 256, 2 + (i % 3));
  }
  const darkWood = finalizeTexture(dwC, 1, 1, maxAnisotropy);

  // 3. Faded yellowed-sepia Granny striped wallpaper with water stains
  const [wpC, wp] = makeCanvas(512, 512);
  wp.fillStyle = '#4e4637';
  wp.fillRect(0, 0, 512, 512);
  for (let x = 0; x < 512; x += 32) {
    wp.fillStyle = x % 64 === 0 ? 'rgba(64, 54, 40, 0.55)' : 'rgba(92, 82, 62, 0.25)';
    wp.fillRect(x, 0, 14, 512);
    // Subtle diamond vintage motif
    wp.fillStyle = 'rgba(42, 34, 24, 0.28)';
    for (let y = 16; y < 512; y += 64) {
      wp.beginPath();
      wp.moveTo(x + 7, y - 6);
      wp.lineTo(x + 12, y);
      wp.lineTo(x + 7, y + 6);
      wp.lineTo(x + 2, y);
      wp.closePath();
      wp.fill();
    }
  }
  // Peeling water streaks from ceiling
  for (let s = 0; s < 14; s++) {
    const sx = Math.random() * 512;
    const sh = 90 + Math.random() * 240;
    const sg = wp.createLinearGradient(0, 0, 0, sh);
    sg.addColorStop(0, 'rgba(22, 18, 13, 0.65)');
    sg.addColorStop(1, 'rgba(22, 18, 13, 0)');
    wp.fillStyle = sg;
    wp.fillRect(sx, 0, 18 + Math.random() * 34, sh);
  }
  // Lower wainscoting damp darkening
  const bottomDamp = wp.createLinearGradient(0, 360, 0, 512);
  bottomDamp.addColorStop(0, 'rgba(18, 14, 10, 0)');
  bottomDamp.addColorStop(1, 'rgba(18, 14, 10, 0.72)');
  wp.fillStyle = bottomDamp;
  wp.fillRect(0, 360, 512, 152);
  const wallpaper = finalizeTexture(wpC, 2, 1, maxAnisotropy);

  // 4. Moldy sage-green parlor wallpaper
  const [wgC, wg] = makeCanvas(512, 512);
  wg.fillStyle = '#333b33';
  wg.fillRect(0, 0, 512, 512);
  for (let x = 0; x < 512; x += 32) {
    wg.fillStyle = x % 64 === 0 ? 'rgba(30, 38, 30, 0.55)' : 'rgba(72, 82, 68, 0.25)';
    wg.fillRect(x, 0, 16, 512);
  }
  for (let s = 0; s < 16; s++) {
    const gx = Math.random() * 512;
    const gy = Math.random() * 512;
    const rg = wg.createRadialGradient(gx, gy, 4, gx, gy, 60);
    rg.addColorStop(0, 'rgba(18, 15, 11, 0.45)');
    rg.addColorStop(1, 'rgba(18, 15, 11, 0)');
    wg.fillStyle = rg;
    wg.beginPath();
    wg.arc(gx, gy, 60, 0, Math.PI * 2);
    wg.fill();
  }
  const wallpaperGreen = finalizeTexture(wgC, 2, 1, maxAnisotropy);

  // 5. Dirty cracked kitchen checkerboard linoleum
  const [tkC, tk] = makeCanvas(256, 256);
  for (let r = 0; r < 4; r++) {
    for (let c = 0; c < 4; c++) {
      tk.fillStyle = (r + c) % 2 === 0 ? '#5c5548' : '#26231e';
      tk.fillRect(c * 64, r * 64, 64, 64);
      tk.strokeStyle = 'rgba(10, 8, 6, 0.7)';
      tk.lineWidth = 2;
      tk.strokeRect(c * 64, r * 64, 64, 64);
    }
  }
  for (let d = 0; d < 20; d++) {
    const gx = Math.random() * 256;
    const gy = Math.random() * 256;
    const gr = tk.createRadialGradient(gx, gy, 2, gx, gy, 32);
    gr.addColorStop(0, 'rgba(20, 15, 10, 0.4)');
    gr.addColorStop(1, 'rgba(20, 15, 10, 0)');
    tk.fillStyle = gr;
    tk.beginPath();
    tk.arc(gx, gy, 32, 0, Math.PI * 2);
    tk.fill();
  }
  const tileKitchen = finalizeTexture(tkC, 3, 4, maxAnisotropy);

  // 6. Stained bathroom ceramic tile
  const [tbC, tb] = makeCanvas(256, 256);
  tb.fillStyle = '#3c4544';
  tb.fillRect(0, 0, 256, 256);
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const n = ((r * 7 + c * 13) % 10) - 5;
      tb.fillStyle = `rgb(${62 + n}, ${72 + n}, ${70 + n})`;
      tb.fillRect(c * 32 + 1, r * 32 + 1, 30, 30);
    }
  }
  for (let d = 0; d < 16; d++) {
    tb.fillStyle = 'rgba(26, 22, 16, 0.25)';
    tb.fillRect(Math.random() * 256, Math.random() * 256, 26, 18);
  }
  const tileBath = finalizeTexture(tbC, 3, 3, maxAnisotropy);

  // 7. Moldy plaster ceiling
  const [pcC, pc] = makeCanvas(256, 256);
  pc.fillStyle = '#2d2a26';
  pc.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 40; i++) {
    const x = Math.random() * 256;
    const y = Math.random() * 256;
    const rg = pc.createRadialGradient(x, y, 2, x, y, 36 + Math.random() * 34);
    rg.addColorStop(0, `rgba(${18 + (i % 16)}, ${16 + (i % 12)}, ${13 + (i % 10)}, 0.42)`);
    rg.addColorStop(1, 'rgba(0,0,0,0)');
    pc.fillStyle = rg;
    pc.beginPath();
    pc.arc(x, y, 70, 0, Math.PI * 2);
    pc.fill();
  }
  const plasterCeiling = finalizeTexture(pcC, 4, 4, maxAnisotropy);

  // 8. Fireplace aged brick
  const [brC, br] = makeCanvas(256, 256);
  br.fillStyle = '#1f1c19';
  br.fillRect(0, 0, 256, 256);
  for (let r = 0; r < 8; r++) {
    const offset = r % 2 === 0 ? 0 : 28;
    for (let c = -1; c < 6; c++) {
      const shade = 52 + ((r * 11 + c * 17) % 24);
      br.fillStyle = `rgb(${shade + 22}, ${shade - 4}, ${shade - 10})`;
      br.fillRect(c * 56 + offset + 2, r * 32 + 2, 52, 28);
    }
  }
  const brick = finalizeTexture(brC, 1, 1, maxAnisotropy);

  // 9. Faded crimson Persian hallway rug
  const [rgC, rg] = makeCanvas(256, 512);
  rg.fillStyle = '#4a1b1c';
  rg.fillRect(0, 0, 256, 512);
  rg.strokeStyle = '#735737';
  rg.lineWidth = 10;
  rg.strokeRect(14, 14, 228, 484);
  rg.strokeStyle = '#2b0e10';
  rg.lineWidth = 4;
  rg.strokeRect(28, 28, 200, 456);
  // Central diamond medallion
  rg.fillStyle = '#2a1214';
  rg.beginPath();
  rg.moveTo(128, 180);
  rg.lineTo(192, 256);
  rg.lineTo(128, 332);
  rg.lineTo(64, 256);
  rg.closePath();
  rg.fill();
  rg.strokeStyle = '#6c5234';
  rg.lineWidth = 3;
  rg.stroke();
  // Dust wear
  for (let i = 0; i < 30; i++) {
    rg.fillStyle = 'rgba(20, 14, 12, 0.22)';
    rg.beginPath();
    rg.arc(Math.random() * 256, Math.random() * 512, 24, 0, Math.PI * 2);
    rg.fill();
  }
  const rug = finalizeTexture(rgC, 1, 1, maxAnisotropy);

  // 10. Heavy front exit door wood
  const [drC, dr] = makeCanvas(256, 512);
  dr.fillStyle = '#2a1b12';
  dr.fillRect(0, 0, 256, 512);
  for (let i = 0; i < 4; i++) {
    dr.fillStyle = i % 2 === 0 ? '#312016' : '#251810';
    dr.fillRect(i * 64 + 1, 0, 62, 512);
  }
  // Carved panels
  dr.strokeStyle = '#140c08';
  dr.lineWidth = 6;
  dr.strokeRect(28, 40, 200, 180);
  dr.strokeRect(28, 260, 200, 210);
  const doorWood = finalizeTexture(drC, 1, 1, maxAnisotropy);

  // 11. Grimy moonlit boarded window glass
  const [wnC, wn] = makeCanvas(256, 256);
  const wgGrad = wn.createLinearGradient(0, 0, 0, 256);
  wgGrad.addColorStop(0, '#192434');
  wgGrad.addColorStop(0.6, '#0d1420');
  wgGrad.addColorStop(1, '#070a10');
  wn.fillStyle = wgGrad;
  wn.fillRect(0, 0, 256, 256);
  // Cold pale moon glow
  const moonG = wn.createRadialGradient(178, 66, 8, 178, 66, 72);
  moonG.addColorStop(0, 'rgba(205, 218, 236, 0.85)');
  moonG.addColorStop(0.35, 'rgba(130, 155, 190, 0.32)');
  moonG.addColorStop(1, 'rgba(130, 155, 190, 0)');
  wn.fillStyle = moonG;
  wn.fillRect(0, 0, 256, 256);
  // Dead tree branches silhouetted outside
  wn.strokeStyle = '#07090e';
  wn.lineWidth = 6;
  wn.beginPath();
  wn.moveTo(40, 256);
  wn.lineTo(86, 120);
  wn.lineTo(132, 34);
  wn.moveTo(86, 120);
  wn.lineTo(36, 76);
  wn.moveTo(64, 180);
  wn.lineTo(148, 148);
  wn.stroke();
  // Window mullions
  wn.strokeStyle = '#1b1410';
  wn.lineWidth = 10;
  wn.strokeRect(4, 4, 248, 248);
  wn.beginPath();
  wn.moveTo(128, 0);
  wn.lineTo(128, 256);
  wn.moveTo(0, 128);
  wn.lineTo(256, 128);
  wn.stroke();
  const windowGlass = finalizeTexture(wnC, 1, 1, maxAnisotropy);

  // 12. Moody antique sepia painting
  const [ptC, pt] = makeCanvas(192, 256);
  pt.fillStyle = '#1c1813';
  pt.fillRect(0, 0, 192, 256);
  const skyG = pt.createLinearGradient(0, 0, 0, 180);
  skyG.addColorStop(0, '#3a3228');
  skyG.addColorStop(1, '#181410');
  pt.fillStyle = skyG;
  pt.fillRect(10, 10, 172, 236);
  // Dark house/tree silhouette in painting
  pt.fillStyle = '#0e0c0a';
  pt.beginPath();
  pt.moveTo(10, 246);
  pt.lineTo(10, 165);
  pt.lineTo(68, 145);
  pt.lineTo(96, 118);
  pt.lineTo(124, 145);
  pt.lineTo(182, 160);
  pt.lineTo(182, 246);
  pt.closePath();
  pt.fill();
  const portrait = finalizeTexture(ptC, 1, 1, maxAnisotropy);

  const list = [
    woodFloor,
    darkWood,
    wallpaper,
    wallpaperGreen,
    tileKitchen,
    tileBath,
    plasterCeiling,
    brick,
    rug,
    doorWood,
    windowGlass,
    portrait,
  ];

  return {
    woodFloor,
    darkWood,
    wallpaper,
    wallpaperGreen,
    tileKitchen,
    tileBath,
    plasterCeiling,
    brick,
    rug,
    doorWood,
    windowGlass,
    portrait,
    dispose: () => list.forEach((t) => t.dispose()),
  };
}
