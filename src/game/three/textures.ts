import * as THREE from 'three';

export interface ProceduralTextureSet {
  terrainAlbedo: THREE.CanvasTexture;
  terrainBump: THREE.CanvasTexture;
  concreteAlbedo: THREE.CanvasTexture;
  concreteBump: THREE.CanvasTexture;
  containerBump: THREE.CanvasTexture;
  woodAlbedo: THREE.CanvasTexture;
  roadAlbedo: THREE.CanvasTexture;
  zoneGrid: THREE.CanvasTexture;
  contactShadow: THREE.CanvasTexture;
  dispose: () => void;
}

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  return [c, ctx];
}

function hash01(seed: number): number {
  const x = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
  return x - Math.floor(x);
}

export function createProceduralTextures(maxAnisotropy: number): ProceduralTextureSet {
  // 1. Terrain Grass & Tactical Turf (Seamless Organic Patches + Micro-Relief)
  const [tCanvas, tCtx] = makeCanvas(256, 256);
  tCtx.fillStyle = '#3f5034';
  tCtx.fillRect(0, 0, 256, 256);
  // Large soft seamless patches (wrap across tile edges)
  for (let i = 0; i < 240; i++) {
    const px = hash01(i * 3.1 + 1) * 256;
    const py = hash01(i * 7.3 + 2) * 256;
    const r = 8 + hash01(i * 11.7 + 3) * 18;
    const light = hash01(i * 5.9 + 4) > 0.5;
    tCtx.fillStyle = light ? 'rgba(92, 118, 68, 0.14)' : 'rgba(34, 46, 28, 0.16)';
    for (let ox = -256; ox <= 256; ox += 256) {
      for (let oy = -256; oy <= 256; oy += 256) {
        tCtx.beginPath();
        tCtx.arc(px + ox, py + oy, r, 0, Math.PI * 2);
        tCtx.fill();
      }
    }
  }
  // Fine organic grass blades
  for (let i = 0; i < 1400; i++) {
    const bx = hash01(i * 13.7 + 9) * 256;
    const by = hash01(i * 17.3 + 5) * 256;
    tCtx.fillStyle =
      i % 3 === 0 ? 'rgba(116, 142, 84, 0.22)' : 'rgba(28, 38, 22, 0.2)';
    tCtx.fillRect(bx, by, 2, 4);
  }
  const terrainAlbedo = new THREE.CanvasTexture(tCanvas);
  terrainAlbedo.colorSpace = THREE.SRGBColorSpace;
  terrainAlbedo.wrapS = THREE.RepeatWrapping;
  terrainAlbedo.wrapT = THREE.RepeatWrapping;
  terrainAlbedo.repeat.set(28, 28);
  terrainAlbedo.anisotropy = maxAnisotropy;

  const [tbCanvas, tbCtx] = makeCanvas(256, 256);
  tbCtx.fillStyle = '#808080';
  tbCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 1600; i++) {
    const x = hash01(i * 19.1 + 3) * 256;
    const y = hash01(i * 23.7 + 7) * 256;
    const v = 96 + Math.floor(hash01(i * 29.3) * 64);
    tbCtx.fillStyle = `rgb(${v},${v},${v})`;
    tbCtx.fillRect(x, y, 3, 3);
  }
  const terrainBump = new THREE.CanvasTexture(tbCanvas);
  terrainBump.wrapS = THREE.RepeatWrapping;
  terrainBump.wrapT = THREE.RepeatWrapping;
  terrainBump.repeat.set(28, 28);

  // 2. Concrete Masonry (Albedo + Bump)
  const [cCanvas, cCtx] = makeCanvas(256, 256);
  cCtx.fillStyle = '#6d7269';
  cCtx.fillRect(0, 0, 256, 256);
  cCtx.strokeStyle = 'rgba(30, 34, 30, 0.35)';
  cCtx.lineWidth = 2;
  for (let y = 0; y < 256; y += 64) {
    cCtx.beginPath();
    cCtx.moveTo(0, y);
    cCtx.lineTo(256, y);
    cCtx.stroke();
    const offset = (y / 64) % 2 === 0 ? 0 : 64;
    for (let x = offset; x < 256; x += 128) {
      cCtx.beginPath();
      cCtx.moveTo(x, y);
      cCtx.lineTo(x, y + 64);
      cCtx.stroke();
    }
  }
  for (let i = 0; i < 900; i++) {
    const x = hash01(i * 31.1 + 1) * 256;
    const y = hash01(i * 37.7 + 2) * 256;
    cCtx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.08)';
    cCtx.fillRect(x, y, 2, 2);
  }
  const concreteAlbedo = new THREE.CanvasTexture(cCanvas);
  concreteAlbedo.colorSpace = THREE.SRGBColorSpace;
  concreteAlbedo.wrapS = THREE.RepeatWrapping;
  concreteAlbedo.wrapT = THREE.RepeatWrapping;
  concreteAlbedo.repeat.set(2, 2);
  concreteAlbedo.anisotropy = maxAnisotropy;

  const [cbCanvas, cbCtx] = makeCanvas(256, 256);
  cbCtx.fillStyle = '#888888';
  cbCtx.fillRect(0, 0, 256, 256);
  cbCtx.strokeStyle = '#383838';
  cbCtx.lineWidth = 3;
  for (let y = 0; y < 256; y += 64) {
    cbCtx.beginPath();
    cbCtx.moveTo(0, y);
    cbCtx.lineTo(256, y);
    cbCtx.stroke();
  }
  const concreteBump = new THREE.CanvasTexture(cbCanvas);
  concreteBump.wrapS = THREE.RepeatWrapping;
  concreteBump.wrapT = THREE.RepeatWrapping;
  concreteBump.repeat.set(2, 2);

  // 3. Corrugated Shipping Container Bump
  const [mCanvas, mCtx] = makeCanvas(128, 128);
  for (let x = 0; x < 128; x += 8) {
    mCtx.fillStyle = '#d4d4d4';
    mCtx.fillRect(x, 0, 4, 128);
    mCtx.fillStyle = '#4a4a4a';
    mCtx.fillRect(x + 4, 0, 4, 128);
  }
  const containerBump = new THREE.CanvasTexture(mCanvas);
  containerBump.wrapS = THREE.RepeatWrapping;
  containerBump.wrapT = THREE.RepeatWrapping;
  containerBump.repeat.set(4, 1);

  // 4. Wood Plank Crate Albedo
  const [wCanvas, wCtx] = makeCanvas(128, 128);
  wCtx.fillStyle = '#8d663e';
  wCtx.fillRect(0, 0, 128, 128);
  wCtx.strokeStyle = '#5a3e22';
  wCtx.lineWidth = 3;
  for (let y = 0; y < 128; y += 32) {
    wCtx.beginPath();
    wCtx.moveTo(0, y);
    wCtx.lineTo(128, y);
    wCtx.stroke();
  }
  wCtx.strokeRect(4, 4, 120, 120);
  const woodAlbedo = new THREE.CanvasTexture(wCanvas);
  woodAlbedo.colorSpace = THREE.SRGBColorSpace;
  woodAlbedo.anisotropy = maxAnisotropy;

  // 5. Asphalt Road Albedo
  const [rCanvas, rCtx] = makeCanvas(256, 256);
  rCtx.fillStyle = '#333734';
  rCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 1000; i++) {
    const x = hash01(i * 41.3 + 4) * 256;
    const y = hash01(i * 47.9 + 8) * 256;
    rCtx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.12)';
    rCtx.fillRect(x, y, 2, 2);
  }
  // Center dashed yellow stripe
  rCtx.fillStyle = '#eab308';
  rCtx.fillRect(124, 16, 8, 96);
  rCtx.fillRect(124, 144, 8, 96);
  // White shoulder edges
  rCtx.fillStyle = 'rgba(240, 240, 230, 0.55)';
  rCtx.fillRect(10, 0, 5, 256);
  rCtx.fillRect(241, 0, 5, 256);
  const roadAlbedo = new THREE.CanvasTexture(rCanvas);
  roadAlbedo.colorSpace = THREE.SRGBColorSpace;
  roadAlbedo.wrapS = THREE.RepeatWrapping;
  roadAlbedo.wrapT = THREE.RepeatWrapping;
  roadAlbedo.anisotropy = maxAnisotropy;

  // 6. Electric Blue Zone Barrier Texture (vibrant gradient + pulse ribs)
  const [zCanvas, zCtx] = makeCanvas(128, 128);
  const zGrad = zCtx.createLinearGradient(0, 128, 0, 0);
  zGrad.addColorStop(0, 'rgba(37, 99, 235, 0.72)');
  zGrad.addColorStop(0.35, 'rgba(59, 130, 246, 0.36)');
  zGrad.addColorStop(1, 'rgba(96, 165, 250, 0.08)');
  zCtx.fillStyle = zGrad;
  zCtx.fillRect(0, 0, 128, 128);
  zCtx.strokeStyle = 'rgba(147, 197, 253, 0.65)';
  zCtx.lineWidth = 2;
  for (let i = 0; i < 128; i += 32) {
    zCtx.beginPath();
    zCtx.moveTo(i, 0);
    zCtx.lineTo(i, 128);
    zCtx.stroke();
  }
  zCtx.fillStyle = 'rgba(147, 197, 253, 0.85)';
  zCtx.fillRect(0, 123, 128, 5);
  const zoneGrid = new THREE.CanvasTexture(zCanvas);
  zoneGrid.colorSpace = THREE.SRGBColorSpace;
  zoneGrid.wrapS = THREE.RepeatWrapping;
  zoneGrid.wrapT = THREE.ClampToEdgeWrapping;
  zoneGrid.repeat.set(42, 1);

  // 7. Radial Contact Shadow Disc
  const [sCanvas, sCtx] = makeCanvas(128, 128);
  const grad = sCtx.createRadialGradient(64, 64, 8, 64, 64, 60);
  grad.addColorStop(0, 'rgba(0, 0, 0, 0.65)');
  grad.addColorStop(0.55, 'rgba(0, 0, 0, 0.28)');
  grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  sCtx.fillStyle = grad;
  sCtx.fillRect(0, 0, 128, 128);
  const contactShadow = new THREE.CanvasTexture(sCanvas);

  return {
    terrainAlbedo,
    terrainBump,
    concreteAlbedo,
    concreteBump,
    containerBump,
    woodAlbedo,
    roadAlbedo,
    zoneGrid,
    contactShadow,
    dispose: () => {
      terrainAlbedo.dispose();
      terrainBump.dispose();
      concreteAlbedo.dispose();
      concreteBump.dispose();
      containerBump.dispose();
      woodAlbedo.dispose();
      roadAlbedo.dispose();
      zoneGrid.dispose();
      contactShadow.dispose();
    },
  };
}
