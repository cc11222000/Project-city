import * as THREE from 'three';
import {
  BUILDING_SPEC_MAP,
  BuildingModelType,
  BuildingStatus,
  GridCell,
  TreeVariant,
} from '../types/projectCity';

export const CELL_SIZE = 2.0;

export interface DustPuffItem {
  mesh: THREE.Mesh;
  baseX: number;
  baseY: number;
  baseZ: number;
  phase: number;
}

export interface ConstructionAnimRig {
  kind: 'construction';
  jibPivot: THREE.Group;
  trolleyGroup: THREE.Group;
  cableMesh: THREE.Mesh;
  payloadGroup: THREE.Group;
  beaconMat: THREE.MeshStandardMaterial;
  dustPuffs: DustPuffItem[];
  phase: number;
}

export interface StartedSiteAnimRig {
  kind: 'started';
  mixerDrum: THREE.Group;
  beaconMat: THREE.MeshStandardMaterial;
  dustPuffs: DustPuffItem[];
  phase: number;
}

export type SiteAnimRig = ConstructionAnimRig | StartedSiteAnimRig;

export interface TreeSwayRig {
  pivot: THREE.Group;
  phase: number;
  amplitude: number;
}

export interface SkyBirdRig {
  group: THREE.Group;
  leftWing: THREE.Group;
  rightWing: THREE.Group;
  orbitRadiusX: number;
  orbitRadiusZ: number;
  figureEight: boolean;
  speed: number;
  baseY: number;
  bobAmp: number;
  phase: number;
  flapSpeed: number;
  offsetX: number;
  offsetZ: number;
}

// Shared reusable textures cache (disposed cleanly on scene teardown)
export interface CityAssetCache {
  signTexture: THREE.CanvasTexture;
  stripeTexture: THREE.CanvasTexture;
  windowMaterials: THREE.MeshStandardMaterial[];
  siteGlowMaterials: THREE.MeshStandardMaterial[];
  dispose: () => void;
}

export function createCityAssetCache(maxAnisotropy: number): CityAssetCache {
  // 1. Procedural "準備開工" signboard texture
  const signCanvas = document.createElement('canvas');
  signCanvas.width = 512;
  signCanvas.height = 256;
  const sctx = signCanvas.getContext('2d')!;
  sctx.fillStyle = '#F5EFE2';
  sctx.fillRect(0, 0, 512, 256);

  // Soft sage-green inner border
  sctx.strokeStyle = '#9BB5A6';
  sctx.lineWidth = 14;
  sctx.strokeRect(18, 18, 476, 220);

  // Minimal house outline icon at top center
  sctx.strokeStyle = '#6B7F73';
  sctx.lineWidth = 7;
  sctx.lineJoin = 'round';
  sctx.beginPath();
  sctx.moveTo(212, 92);
  sctx.lineTo(256, 56);
  sctx.lineTo(300, 92);
  sctx.moveTo(226, 84);
  sctx.lineTo(226, 114);
  sctx.lineTo(286, 114);
  sctx.lineTo(286, 84);
  sctx.stroke();

  // Crisp Traditional Chinese text "準備開工"
  sctx.fillStyle = '#4B5952';
  sctx.font = '700 68px "Noto Sans TC", sans-serif';
  sctx.textAlign = 'center';
  sctx.textBaseline = 'middle';
  sctx.fillText('準備開工', 256, 174);

  const signTexture = new THREE.CanvasTexture(signCanvas);
  signTexture.colorSpace = THREE.SRGBColorSpace;
  signTexture.anisotropy = maxAnisotropy;

  // 2. Orange-white caution stripe texture
  const stripeCanvas = document.createElement('canvas');
  stripeCanvas.width = 256;
  stripeCanvas.height = 64;
  const tctx = stripeCanvas.getContext('2d')!;
  tctx.fillStyle = '#FAF6EE';
  tctx.fillRect(0, 0, 256, 64);
  tctx.fillStyle = '#E59661';
  for (let x = -64; x < 320; x += 48) {
    tctx.beginPath();
    tctx.moveTo(x, 0);
    tctx.lineTo(x + 24, 0);
    tctx.lineTo(x + 48, 64);
    tctx.lineTo(x + 24, 64);
    tctx.closePath();
    tctx.fill();
  }
  const stripeTexture = new THREE.CanvasTexture(stripeCanvas);
  stripeTexture.colorSpace = THREE.SRGBColorSpace;
  stripeTexture.wrapS = THREE.RepeatWrapping;
  stripeTexture.wrapT = THREE.RepeatWrapping;
  stripeTexture.repeat.set(3, 1);
  stripeTexture.anisotropy = maxAnisotropy;

  return {
    signTexture,
    stripeTexture,
    windowMaterials: [],
    siteGlowMaterials: [],
    dispose: () => {
      signTexture.dispose();
      stripeTexture.dispose();
    },
  };
}

function makeMatteMat(
  color: string | number,
  roughness = 0.84,
  metalness = 0.02,
): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color,
    roughness,
    metalness,
  });
}

function makeRoundedRectShape(w: number, d: number, r: number): THREE.Shape {
  const hw = w / 2;
  const hd = d / 2;
  const rad = Math.min(r, hw * 0.45, hd * 0.45);
  const shape = new THREE.Shape();
  shape.moveTo(-hw + rad, -hd);
  shape.lineTo(hw - rad, -hd);
  shape.quadraticCurveTo(hw, -hd, hw, -hd + rad);
  shape.lineTo(hw, hd - rad);
  shape.quadraticCurveTo(hw, hd, hw - rad, hd);
  shape.lineTo(-hw + rad, hd);
  shape.quadraticCurveTo(-hw, hd, -hw, hd - rad);
  shape.lineTo(-hw, -hd + rad);
  shape.quadraticCurveTo(-hw, -hd, -hw + rad, -hd);
  return shape;
}

function createRoundedBox(
  w: number,
  h: number,
  d: number,
  radius: number,
  material: THREE.Material,
): THREE.Mesh {
  const bevel = Math.min(0.06, radius * 0.45, h * 0.25);
  const innerW = Math.max(0.05, w - bevel * 2);
  const innerD = Math.max(0.05, d - bevel * 2);
  const innerH = Math.max(0.02, h - bevel * 2);
  const shape = makeRoundedRectShape(innerW, innerD, Math.max(0.02, radius - bevel));
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: innerH,
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 3,
    curveSegments: 8,
  });
  // ExtrudeGeometry extrudes along +Z; rotate so it sits vertically along +Y from y=0 to y=h
  geo.rotateX(-Math.PI / 2);
  geo.translate(0, bevel, 0);
  const mesh = new THREE.Mesh(geo, material);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

function createWindowMat(cache: CityAssetCache, isNight: boolean): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({
    color: isNight ? '#FFE39D' : '#85AAC2',
    emissive: new THREE.Color(isNight ? '#FFD885' : '#000000'),
    emissiveIntensity: isNight ? 1.05 : 0,
    roughness: isNight ? 0.35 : 0.48,
    metalness: 0.05,
  });
  cache.windowMaterials.push(mat);
  return mat;
}

function addWindowsOnWall(
  group: THREE.Group,
  windowMat: THREE.MeshStandardMaterial,
  positions: [number, number, number][],
  w: number,
  h: number,
  depth: number,
  rotY = 0,
) {
  const geo = new THREE.BoxGeometry(w, h, depth);
  for (const [x, y, z] of positions) {
    const m = new THREE.Mesh(geo, windowMat);
    m.position.set(x, y, z);
    m.rotation.y = rotY;
    group.add(m);
  }
}

/**
 * Computes local center and span of a building's footprint cells in unrotated local coordinates.
 */
function getLocalFootprintMetrics(modelType: BuildingModelType) {
  const cells = BUILDING_SPEC_MAP[modelType].cells;
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (const [cx, cz] of cells) {
    minX = Math.min(minX, cx);
    maxX = Math.max(maxX, cx);
    minZ = Math.min(minZ, cz);
    maxZ = Math.max(maxZ, cz);
  }
  const widthCells = maxX - minX + 1;
  const depthCells = maxZ - minZ + 1;
  const centerX = ((minX + maxX) / 2) * CELL_SIZE;
  const centerZ = ((minZ + maxZ) / 2) * CELL_SIZE;
  return {
    cells,
    width: widthCells * CELL_SIZE,
    depth: depthCells * CELL_SIZE,
    centerX,
    centerZ,
  };
}

function buildFootprintBasePad(
  cells: [number, number][],
  padColor: string,
  height = 0.14,
): THREE.Group {
  const padGroup = new THREE.Group();
  const mat = makeMatteMat(padColor, 0.9, 0.0);
  for (const [cx, cz] of cells) {
    const tile = createRoundedBox(CELL_SIZE * 0.96, height, CELL_SIZE * 0.96, 0.24, mat);
    tile.position.set(cx * CELL_SIZE, 0, cz * CELL_SIZE);
    tile.castShadow = false;
    tile.receiveShadow = true;
    padGroup.add(tile);
  }
  return padGroup;
}

function buildReadyLot(
  modelType: BuildingModelType,
  cache: CityAssetCache,
  isNight: boolean,
): THREE.Group {
  const root = new THREE.Group();
  const { cells, width, depth, centerX, centerZ } = getLocalFootprintMetrics(modelType);

  // Soft beige foundation lot
  root.add(buildFootprintBasePad(cells, '#ECE3D3', 0.16));

  // Corner posts + orange-white caution tape around bounding perimeter
  const postMat = makeMatteMat('#E5D8C3', 0.85);
  const postCapMat = makeMatteMat('#E59A6B', 0.75);
  const tapeMat = new THREE.MeshStandardMaterial({
    map: cache.stripeTexture,
    roughness: 0.72,
    metalness: 0.02,
  });

  const hw = width / 2 - 0.18;
  const hd = depth / 2 - 0.18;
  const corners: [number, number][] = [
    [centerX - hw, centerZ - hd],
    [centerX + hw, centerZ - hd],
    [centerX + hw, centerZ + hd],
    [centerX - hw, centerZ + hd],
  ];

  const postGeo = new THREE.CylinderGeometry(0.065, 0.075, 0.62, 12);
  const capGeo = new THREE.SphereGeometry(0.08, 12, 8);
  for (const [px, pz] of corners) {
    const post = new THREE.Mesh(postGeo, postMat);
    post.position.set(px, 0.45, pz);
    post.castShadow = true;
    root.add(post);

    const cap = new THREE.Mesh(capGeo, postCapMat);
    cap.position.set(px, 0.76, pz);
    root.add(cap);
  }

  // Tape bands between adjacent corners
  for (let i = 0; i < 4; i++) {
    const [x1, z1] = corners[i];
    const [x2, z2] = corners[(i + 1) % 4];
    const len = Math.hypot(x2 - x1, z2 - z1);
    const angle = Math.atan2(x2 - x1, z2 - z1);
    const tape = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.11, len), tapeMat);
    tape.position.set((x1 + x2) / 2, 0.56, (z1 + z2) / 2);
    tape.rotation.y = angle;
    root.add(tape);
  }

  // Centered "準備開工" signboard with warm night illumination
  const signGroup = new THREE.Group();
  signGroup.position.set(centerX, 0.16, centerZ);
  signGroup.rotation.y = Math.PI / 4;

  const legGeo = new THREE.CylinderGeometry(0.055, 0.055, 0.5, 10);
  const legMat = makeMatteMat('#C9A882', 0.84);
  for (const lx of [-0.36, 0.36]) {
    const leg = new THREE.Mesh(legGeo, legMat);
    leg.position.set(lx, 0.25, 0);
    leg.castShadow = true;
    signGroup.add(leg);
  }

  const boardBack = createRoundedBox(1.25, 0.68, 0.11, 0.12, makeMatteMat('#E9DFCD', 0.82));
  boardBack.position.set(0, 0.38, 0);
  signGroup.add(boardBack);

  const signFaceMat = new THREE.MeshStandardMaterial({
    map: cache.signTexture,
    roughness: 0.7,
    emissive: new THREE.Color(isNight ? '#FFE5B4' : '#000000'),
    emissiveMap: cache.signTexture,
    emissiveIntensity: isNight ? 0.55 : 0,
  });
  cache.siteGlowMaterials.push(signFaceMat);
  const frontFace = new THREE.Mesh(new THREE.PlaneGeometry(1.16, 0.58), signFaceMat);
  frontFace.position.set(0, 0.72, 0.062);
  signGroup.add(frontFace);

  const backFace = new THREE.Mesh(new THREE.PlaneGeometry(1.16, 0.58), signFaceMat);
  backFace.position.set(0, 0.72, -0.062);
  backFace.rotation.y = Math.PI;
  signGroup.add(backFace);

  root.add(signGroup);
  return root;
}

function addTrafficConeAndBarricade(
  root: THREE.Group,
  cache: CityAssetCache,
  x: number,
  z: number,
  barX: number,
  barZ: number,
) {
  // Cone
  const coneGroup = new THREE.Group();
  coneGroup.position.set(x, 0.16, z);
  const base = createRoundedBox(0.32, 0.06, 0.32, 0.06, makeMatteMat('#E68A55', 0.72));
  coneGroup.add(base);
  const cone = new THREE.Mesh(
    new THREE.ConeGeometry(0.11, 0.34, 14),
    makeMatteMat('#EA8D57', 0.72),
  );
  cone.position.y = 0.21;
  cone.castShadow = true;
  coneGroup.add(cone);
  const ring = new THREE.Mesh(
    new THREE.CylinderGeometry(0.062, 0.082, 0.07, 14),
    makeMatteMat('#FAF6EE', 0.65),
  );
  ring.position.y = 0.22;
  coneGroup.add(ring);
  root.add(coneGroup);

  // Barricade
  const barGroup = new THREE.Group();
  barGroup.position.set(barX, 0.16, barZ);
  const legMat = makeMatteMat('#D9CBB5', 0.85);
  for (const lx of [-0.34, 0.34]) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.42, 0.12), legMat);
    leg.position.set(lx, 0.21, 0);
    leg.castShadow = true;
    barGroup.add(leg);
  }
  const board = new THREE.Mesh(
    new THREE.BoxGeometry(0.84, 0.22, 0.06),
    new THREE.MeshStandardMaterial({ map: cache.stripeTexture, roughness: 0.74 }),
  );
  board.position.set(0, 0.32, 0);
  board.castShadow = true;
  barGroup.add(board);
  root.add(barGroup);
}

function buildStartedSite(
  modelType: BuildingModelType,
  cache: CityAssetCache,
  isNight: boolean,
): THREE.Group {
  const root = new THREE.Group();
  const { cells, width, depth, centerX, centerZ } = getLocalFootprintMetrics(modelType);

  root.add(buildFootprintBasePad(cells, '#DCD9D0', 0.18));

  const wallMat = makeMatteMat('#EFE6D8', 0.86);
  const rebarMat = makeMatteMat('#8E98A0', 0.45, 0.45);
  const brickMat = makeMatteMat('#DF9263', 0.82);

  const w = Math.max(1.3, width - 0.55);
  const d = Math.max(1.3, depth - 0.55);
  const wallH = 0.52;
  const thick = 0.18;

  // Low foundation walls forming open courtyard
  const north = createRoundedBox(w, wallH, thick, 0.05, wallMat);
  north.position.set(centerX, 0.18, centerZ - d / 2 + thick / 2);
  root.add(north);

  const south = createRoundedBox(w * 0.68, wallH, thick, 0.05, wallMat);
  south.position.set(centerX - w * 0.16, 0.18, centerZ + d / 2 - thick / 2);
  root.add(south);

  const west = createRoundedBox(thick, wallH, d, 0.05, wallMat);
  west.position.set(centerX - w / 2 + thick / 2, 0.18, centerZ);
  root.add(west);

  const east = createRoundedBox(thick, wallH, d, 0.05, wallMat);
  east.position.set(centerX + w / 2 - thick / 2, 0.18, centerZ);
  root.add(east);

  // Corner rebar rods
  const rebarGeo = new THREE.CylinderGeometry(0.024, 0.024, 0.36, 8);
  const rebarCorners: [number, number][] = [
    [centerX - w / 2 + 0.09, centerZ - d / 2 + 0.09],
    [centerX + w / 2 - 0.09, centerZ - d / 2 + 0.09],
    [centerX - w / 2 + 0.09, centerZ + d / 2 - 0.09],
    [centerX + w / 2 - 0.09, centerZ + d / 2 - 0.09],
  ];
  for (const [rx, rz] of rebarCorners) {
    for (const offset of [-0.04, 0.04]) {
      const rod = new THREE.Mesh(rebarGeo, rebarMat);
      rod.position.set(rx + offset, 0.82, rz);
      root.add(rod);
    }
  }

  // Stack of warm terracotta bricks inside foundation
  const brickOffsets: [number, number, number][] = [
    [0, 0, 0],
    [0.28, 0, 0],
    [0.14, 0, 0.22],
    [0.12, 0.15, 0.08],
  ];
  for (const [bx, by, bz] of brickOffsets) {
    const brick = createRoundedBox(0.24, 0.13, 0.16, 0.03, brickMat);
    brick.position.set(centerX - 0.22 + bx, 0.18 + by, centerZ - 0.12 + bz);
    root.add(brick);
  }

  // Animated miniature cement mixer inside the active foundation site
  const mixerStand = new THREE.Group();
  mixerStand.position.set(centerX + 0.24, 0.18, centerZ + 0.08);
  const frameMat = makeMatteMat('#5D656D', 0.65, 0.2);
  const mixerOrangeMat = makeMatteMat('#E89A58', 0.72, 0.06);
  const mixerTrimMat = makeMatteMat('#F3EADB', 0.84);

  const standBase = createRoundedBox(0.36, 0.07, 0.28, 0.03, frameMat);
  mixerStand.add(standBase);
  const wheelGeo = new THREE.CylinderGeometry(0.08, 0.08, 0.04, 12);
  wheelGeo.rotateZ(Math.PI / 2);
  for (const wx of [-0.19, 0.19]) {
    const wheel = new THREE.Mesh(wheelGeo, frameMat);
    wheel.position.set(wx, 0.08, 0.08);
    mixerStand.add(wheel);
  }
  const mixerTilt = new THREE.Group();
  mixerTilt.position.set(0, 0.3, 0);
  mixerTilt.rotation.z = 0.42;

  const mixerDrum = new THREE.Group();
  const drumBody = new THREE.Mesh(
    new THREE.CylinderGeometry(0.14, 0.19, 0.32, 14),
    mixerOrangeMat,
  );
  drumBody.castShadow = true;
  mixerDrum.add(drumBody);
  const drumBand = new THREE.Mesh(
    new THREE.CylinderGeometry(0.196, 0.196, 0.05, 14),
    mixerTrimMat,
  );
  drumBand.position.y = -0.02;
  mixerDrum.add(drumBand);
  const drumFin = new THREE.Mesh(
    new THREE.BoxGeometry(0.38, 0.04, 0.04),
    mixerTrimMat,
  );
  drumFin.position.y = 0.06;
  mixerDrum.add(drumFin);

  mixerTilt.add(mixerDrum);
  mixerStand.add(mixerTilt);
  root.add(mixerStand);

  // Rising miniature dust puffs showing active site work
  const dustGeo = new THREE.SphereGeometry(0.1, 10, 8);
  const dustPuffs: DustPuffItem[] = [];
  const dustCoords: [number, number, number][] = [
    [centerX + 0.16, 0.5, centerZ + 0.06],
    [centerX - 0.1, 0.44, centerZ - 0.04],
  ];
  dustCoords.forEach(([dx, dy, dz], idx) => {
    const mesh = new THREE.Mesh(
      dustGeo,
      new THREE.MeshStandardMaterial({
        color: '#F2E9DA',
        roughness: 0.95,
        transparent: true,
        opacity: 0.45,
        depthWrite: false,
      }),
    );
    mesh.position.set(dx, dy, dz);
    root.add(mesh);
    dustPuffs.push({ mesh, baseX: dx, baseY: dy, baseZ: dz, phase: idx * 3.1 });
  });

  // Site safety beacon (gently breathes on active started site)
  const beaconMat = new THREE.MeshStandardMaterial({
    color: isNight ? '#FFE6A3' : '#F2A359',
    emissive: new THREE.Color('#FFBA52'),
    emissiveIntensity: isNight ? 1.1 : 0.35,
    roughness: 0.3,
  });
  cache.siteGlowMaterials.push(beaconMat);
  const beaconPole = new THREE.Mesh(
    new THREE.CylinderGeometry(0.024, 0.028, 0.36, 8),
    frameMat,
  );
  beaconPole.position.set(centerX + w / 2 - 0.1, 0.72, centerZ - d / 2 + 0.1);
  root.add(beaconPole);
  const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.075, 10, 10), beaconMat);
  lamp.position.set(centerX + w / 2 - 0.1, 0.94, centerZ - d / 2 + 0.1);
  root.add(lamp);

  addTrafficConeAndBarricade(
    root,
    cache,
    centerX + w / 2 + 0.08,
    centerZ + d / 2 - 0.05,
    centerX - w / 2 + 0.35,
    centerZ + d / 2 + 0.14,
  );

  const animRig: StartedSiteAnimRig = {
    kind: 'started',
    mixerDrum,
    beaconMat,
    dustPuffs,
    phase: 0,
  };
  root.userData.animRig = animRig;
  return root;
}

function buildConstructionSite(
  modelType: BuildingModelType,
  cache: CityAssetCache,
  isNight: boolean,
): THREE.Group {
  const root = new THREE.Group();
  const { cells, width, depth, centerX, centerZ } = getLocalFootprintMetrics(modelType);

  root.add(buildFootprintBasePad(cells, '#D3DBCF', 0.2));

  const colMat = makeMatteMat('#B9C9B6', 0.84);
  const slabMat = makeMatteMat('#CDD6C8', 0.86);
  const rebarMat = makeMatteMat('#869199', 0.45, 0.45);
  const sandMat = makeMatteMat('#E8CCA2', 0.92);
  const craneMat = makeMatteMat('#E5A65A', 0.72, 0.08);
  const ropeMat = makeMatteMat('#6F767D', 0.6);

  const w = Math.max(1.3, width - 0.55);
  const d = Math.max(1.3, depth - 0.55);

  // Raised perimeter beam curb
  const curb = createRoundedBox(w, 0.24, d, 0.1, slabMat);
  curb.position.set(centerX, 0.2, centerZ);
  root.add(curb);

  // 4 tall sage-green concrete columns with rebar
  const colPositions: [number, number, number][] = [
    [centerX - w / 2 + 0.16, 1.55, centerZ - d / 2 + 0.16],
    [centerX + w / 2 - 0.16, 1.38, centerZ - d / 2 + 0.16],
    [centerX - w / 2 + 0.16, 1.48, centerZ + d / 2 - 0.16],
    [centerX + w / 2 - 0.16, 1.24, centerZ + d / 2 - 0.16],
  ];
  const rebarGeo = new THREE.CylinderGeometry(0.022, 0.022, 0.32, 8);
  for (const [cx, ch, cz] of colPositions) {
    const col = createRoundedBox(0.24, ch, 0.24, 0.05, colMat);
    col.position.set(cx, 0.4, cz);
    root.add(col);
    for (const [ox, oz] of [
      [-0.05, -0.05],
      [0.05, 0.05],
    ]) {
      const rod = new THREE.Mesh(rebarGeo, rebarMat);
      rod.position.set(cx + ox, 0.4 + ch + 0.12, cz + oz);
      root.add(rod);
    }
  }

  // Cute sand mound in center
  const sand = new THREE.Mesh(new THREE.ConeGeometry(0.36, 0.28, 16), sandMat);
  sand.position.set(centerX - 0.08, 0.54, centerZ + 0.05);
  sand.castShadow = true;
  root.add(sand);

  // Signature matte warm-orange miniature tower crane with articulated pivoting jib & hoist
  const craneGroup = new THREE.Group();
  craneGroup.position.set(centerX + w / 2 - 0.16, 0.2, centerZ - d / 2 + 0.16);
  const mast = createRoundedBox(0.22, 2.35, 0.22, 0.04, craneMat);
  craneGroup.add(mast);

  // Rotating top boom assembly
  const jibPivot = new THREE.Group();
  jibPivot.position.set(0, 2.28, 0);

  const cab = createRoundedBox(0.28, 0.26, 0.26, 0.05, makeMatteMat('#F2E9DA', 0.8));
  cab.position.set(0, -0.04, 0);
  jibPivot.add(cab);

  const jib = createRoundedBox(1.42, 0.17, 0.17, 0.04, craneMat);
  jib.position.set(-0.44, 0.04, 0);
  jibPivot.add(jib);

  const counterWeight = createRoundedBox(0.28, 0.24, 0.24, 0.04, makeMatteMat('#C7C0B3', 0.85));
  counterWeight.position.set(0.26, 0.0, 0);
  jibPivot.add(counterWeight);

  // Sliding trolley + telescoping cable + swinging concrete payload
  const trolleyGroup = new THREE.Group();
  trolleyGroup.position.set(-0.84, 0.02, 0);

  const trolleyBlock = createRoundedBox(0.18, 0.1, 0.2, 0.03, makeMatteMat('#5A626A', 0.65));
  trolleyGroup.add(trolleyBlock);

  // Unit-height cylinder anchored at y=0 extending downward so scale.y cleanly adjusts cable length
  const cableGeo = new THREE.CylinderGeometry(0.016, 0.016, 1.0, 6);
  cableGeo.translate(0, -0.5, 0);
  const cableMesh = new THREE.Mesh(cableGeo, ropeMat);
  cableMesh.scale.y = 0.65;
  trolleyGroup.add(cableMesh);

  const payloadGroup = new THREE.Group();
  payloadGroup.position.set(0, -0.65, 0);
  const hook = new THREE.Mesh(
    new THREE.TorusGeometry(0.05, 0.016, 8, 12, Math.PI * 1.4),
    makeMatteMat('#5A626A', 0.5, 0.35),
  );
  hook.position.y = -0.02;
  payloadGroup.add(hook);

  const block = createRoundedBox(0.32, 0.22, 0.26, 0.04, makeMatteMat('#EDE6D9', 0.85));
  block.position.set(0, -0.24, 0);
  payloadGroup.add(block);
  trolleyGroup.add(payloadGroup);

  jibPivot.add(trolleyGroup);

  // Warm work light & top safety beacon
  const beaconMat = new THREE.MeshStandardMaterial({
    color: isNight ? '#FFE59E' : '#F4AA58',
    emissive: new THREE.Color(isNight ? '#FFD885' : '#FFAD42'),
    emissiveIntensity: isNight ? 1.3 : 0.45,
    roughness: 0.28,
  });
  cache.siteGlowMaterials.push(beaconMat);
  const workLight = new THREE.Mesh(new THREE.SphereGeometry(0.085, 10, 10), beaconMat);
  workLight.position.set(0, 0.28, 0);
  jibPivot.add(workLight);

  craneGroup.add(jibPivot);
  root.add(craneGroup);

  // Soft rising dust puffs around columns & sand mound
  const dustGeo = new THREE.SphereGeometry(0.12, 10, 8);
  const dustPuffs: DustPuffItem[] = [];
  const puffSpots: [number, number, number][] = [
    [centerX - 0.14, 0.65, centerZ + 0.08],
    [centerX + 0.2, 0.72, centerZ + 0.18],
    [centerX - 0.24, 0.68, centerZ - 0.14],
  ];
  puffSpots.forEach(([px, py, pz], idx) => {
    const mesh = new THREE.Mesh(
      dustGeo,
      new THREE.MeshStandardMaterial({
        color: '#F2E7D5',
        roughness: 0.95,
        transparent: true,
        opacity: 0.45,
        depthWrite: false,
      }),
    );
    mesh.position.set(px, py, pz);
    root.add(mesh);
    dustPuffs.push({ mesh, baseX: px, baseY: py, baseZ: pz, phase: idx * 2.1 });
  });

  addTrafficConeAndBarricade(
    root,
    cache,
    centerX + w / 2 + 0.1,
    centerZ + d / 2 - 0.04,
    centerX - w / 2 + 0.25,
    centerZ + d / 2 + 0.14,
  );

  const animRig: ConstructionAnimRig = {
    kind: 'construction',
    jibPivot,
    trolleyGroup,
    cableMesh,
    payloadGroup,
    beaconMat,
    dustPuffs,
    phase: 0,
  };
  root.userData.animRig = animRig;
  return root;
}

function buildCompletedBuilding(
  modelType: BuildingModelType,
  cache: CityAssetCache,
  isNight: boolean,
): THREE.Group {
  const root = new THREE.Group();
  const spec = BUILDING_SPEC_MAP[modelType];
  const { cells, centerX, centerZ } = getLocalFootprintMetrics(modelType);

  // Subtle cream-white grounded base pad
  root.add(buildFootprintBasePad(cells, '#F5F2EB', 0.12));

  const wallMat = makeMatteMat(spec.wallColor, 0.84);
  const roofMat = makeMatteMat(spec.roofColor, 0.82);
  const doorMat = makeMatteMat(spec.accentColor, 0.78);
  const trimMat = makeMatteMat('#E5DACA', 0.86);
  const winMat = createWindowMat(cache, isNight);

  if (modelType === 'apartment_teal') {
    // 2x1 3-story cream apartment with muted teal flat rimmed roof
    const body = createRoundedBox(3.15, 2.75, 1.48, 0.18, wallMat);
    body.position.set(centerX, 0.12, centerZ);
    root.add(body);

    // Subtle horizontal story bands
    for (const ly of [1.02, 1.9]) {
      const band = createRoundedBox(3.24, 0.09, 1.56, 0.05, trimMat);
      band.position.set(centerX, ly, centerZ);
      root.add(band);
    }

    // Muted teal recessed parapet roof
    const roofRim = createRoundedBox(3.28, 0.24, 1.62, 0.16, roofMat);
    roofRim.position.set(centerX, 2.86, centerZ);
    root.add(roofRim);

    const roofInset = createRoundedBox(2.92, 0.12, 1.28, 0.12, makeMatteMat('#7EA6A4', 0.86));
    roofInset.position.set(centerX, 3.04, centerZ);
    root.add(roofInset);

    // Front & back 3x3 windows (bottom center is door)
    const frontWins: [number, number, number][] = [];
    const backWins: [number, number, number][] = [];
    for (const wx of [-0.95, 0, 0.95]) {
      for (const wy of [0.62, 1.46, 2.34]) {
        if (!(wy === 0.62 && wx === 0)) {
          frontWins.push([centerX + wx, wy, centerZ + 0.75]);
        }
        backWins.push([centerX + wx, wy, centerZ - 0.75]);
      }
    }
    addWindowsOnWall(root, winMat, frontWins, 0.52, 0.44, 0.06);
    addWindowsOnWall(root, winMat, backWins, 0.52, 0.44, 0.06);

    // Side windows
    const sideWins: [number, number, number][] = [];
    for (const wy of [0.62, 1.46, 2.34]) {
      sideWins.push([centerX + 1.59, wy, centerZ]);
      sideWins.push([centerX - 1.59, wy, centerZ]);
    }
    addWindowsOnWall(root, winMat, sideWins, 0.54, 0.44, 0.06, Math.PI / 2);

    // Sage-teal front entry door
    const door = createRoundedBox(0.56, 0.68, 0.08, 0.06, makeMatteMat('#84ACA9', 0.8));
    door.position.set(centerX, 0.12, centerZ + 0.74);
    root.add(door);
  } else if (modelType === 'house_orange') {
    // 2x1 2-story gabled house with warm terracotta-orange pitched roof
    const body = createRoundedBox(3.0, 1.62, 1.56, 0.16, wallMat);
    body.position.set(centerX, 0.12, centerZ);
    root.add(body);

    // Gable triangular roof via ExtrudeGeometry
    const roofShape = new THREE.Shape();
    roofShape.moveTo(-0.98, 0);
    roofShape.lineTo(0, 0.98);
    roofShape.lineTo(0.98, 0);
    roofShape.closePath();
    const roofGeo = new THREE.ExtrudeGeometry(roofShape, {
      depth: 3.16,
      bevelEnabled: true,
      bevelThickness: 0.06,
      bevelSize: 0.06,
      bevelSegments: 3,
    });
    roofGeo.rotateY(Math.PI / 2);
    roofGeo.translate(centerX - 1.58, 1.68, centerZ);
    const roofMesh = new THREE.Mesh(roofGeo, roofMat);
    roofMesh.castShadow = true;
    roofMesh.receiveShadow = true;
    root.add(roofMesh);

    // Cute chimney
    const chimney = createRoundedBox(0.32, 0.56, 0.32, 0.06, makeMatteMat('#E5DED0', 0.84));
    chimney.position.set(centerX + 0.9, 2.08, centerZ - 0.34);
    root.add(chimney);

    // Warm terracotta front door
    const door = createRoundedBox(0.52, 0.72, 0.08, 0.06, makeMatteMat('#DF8E5D', 0.78));
    door.position.set(centerX - 0.48, 0.12, centerZ + 0.79);
    root.add(door);

    // Windows
    addWindowsOnWall(
      root,
      winMat,
      [
        [centerX + 0.55, 0.74, centerZ + 0.79],
        [centerX - 0.48, 1.32, centerZ + 0.79],
        [centerX + 0.55, 1.32, centerZ + 0.79],
        [centerX - 0.55, 0.92, centerZ - 0.79],
        [centerX + 0.55, 0.92, centerZ - 0.79],
      ],
      0.56,
      0.42,
      0.06,
    );
    addWindowsOnWall(
      root,
      winMat,
      [
        [centerX + 1.52, 0.95, centerZ],
        [centerX - 1.52, 0.95, centerZ],
      ],
      0.58,
      0.44,
      0.06,
      Math.PI / 2,
    );
  } else if (modelType === 'tower_sage') {
    // 1x1 Slender 4-story sage-accented tower
    const body = createRoundedBox(1.48, 3.25, 1.48, 0.18, wallMat);
    body.position.set(centerX, 0.12, centerZ);
    root.add(body);

    const roof = createRoundedBox(1.58, 0.24, 1.58, 0.16, roofMat);
    roof.position.set(centerX, 3.36, centerZ);
    root.add(roof);

    const topCap = createRoundedBox(0.96, 0.26, 0.96, 0.12, makeMatteMat('#D9E2D4', 0.84));
    topCap.position.set(centerX, 3.58, centerZ);
    root.add(topCap);

    // Front & side windows across 4 stories
    const frontW: [number, number, number][] = [];
    const sideW: [number, number, number][] = [];
    for (const wy of [1.18, 1.88, 2.58, 3.04]) {
      frontW.push([centerX - 0.34, wy, centerZ + 0.75]);
      frontW.push([centerX + 0.34, wy, centerZ + 0.75]);
      sideW.push([centerX + 0.75, wy, centerZ - 0.32]);
      sideW.push([centerX + 0.75, wy, centerZ + 0.32]);
    }
    addWindowsOnWall(root, winMat, frontW, 0.36, 0.34, 0.06);
    addWindowsOnWall(root, winMat, sideW, 0.36, 0.34, 0.06, Math.PI / 2);

    // Warm door + little awning
    const door = createRoundedBox(0.48, 0.62, 0.08, 0.06, makeMatteMat('#E29768', 0.78));
    door.position.set(centerX, 0.12, centerZ + 0.75);
    root.add(door);
    const awning = createRoundedBox(0.74, 0.1, 0.26, 0.04, roofMat);
    awning.position.set(centerX, 0.76, centerZ + 0.82);
    root.add(awning);
  } else if (modelType === 'shop_arch') {
    // 2x1 Cozy studio pavilion with terracotta arched entry and teal flat roof
    const body = createRoundedBox(3.16, 1.52, 1.54, 0.18, wallMat);
    body.position.set(centerX, 0.12, centerZ);
    root.add(body);

    const roof = createRoundedBox(3.32, 0.24, 1.68, 0.16, roofMat);
    roof.position.set(centerX, 1.64, centerZ);
    root.add(roof);

    // Terracotta arch doorway surround
    const archBase = createRoundedBox(0.84, 0.88, 0.12, 0.1, doorMat);
    archBase.position.set(centerX - 0.66, 0.12, centerZ + 0.76);
    root.add(archBase);
    const archTop = new THREE.Mesh(
      new THREE.CylinderGeometry(0.42, 0.42, 0.12, 16, 1, false, 0, Math.PI),
      doorMat,
    );
    archTop.rotation.x = Math.PI / 2;
    archTop.position.set(centerX - 0.66, 0.98, centerZ + 0.76);
    root.add(archTop);

    // Wide showcase windows
    addWindowsOnWall(
      root,
      winMat,
      [
        [centerX + 0.58, 0.84, centerZ + 0.78],
        [centerX - 0.55, 0.88, centerZ - 0.78],
        [centerX + 0.55, 0.88, centerZ - 0.78],
      ],
      1.18,
      0.66,
      0.06,
    );
    addWindowsOnWall(
      root,
      winMat,
      [
        [centerX + 1.59, 0.88, centerZ],
        [centerX - 1.59, 0.88, centerZ],
      ],
      0.72,
      0.56,
      0.06,
      Math.PI / 2,
    );
  } else if (modelType === 'lshape_olive') {
    // L-shape 3 cells: (0,0), (1,0), (0,1)
    // Wing A spans (0,0)-(1,0) => center (1, 0) in cell units = (1.0, 0)
    const wingA = createRoundedBox(3.45, 1.92, 1.48, 0.16, wallMat);
    wingA.position.set(1.0, 0.12, 0);
    root.add(wingA);
    const roofA = createRoundedBox(3.56, 0.22, 1.58, 0.14, roofMat);
    roofA.position.set(1.0, 2.04, 0);
    root.add(roofA);

    // Wing B spans (0,0)-(0,1) => center (0, 1.0)
    const wingB = createRoundedBox(1.48, 2.35, 3.45, 0.16, wallMat);
    wingB.position.set(0, 0.12, 1.0);
    root.add(wingB);
    const roofB = createRoundedBox(1.58, 0.24, 3.56, 0.14, makeMatteMat('#8EA384', 0.82));
    roofB.position.set(0, 2.46, 1.0);
    root.add(roofB);

    // Windows wrapping both wings
    addWindowsOnWall(
      root,
      winMat,
      [
        [1.72, 0.78, 0.75],
        [1.72, 1.48, 0.75],
        [1.1, 1.48, 0.75],
        [0, 0.88, 2.74],
        [0, 1.72, 2.74],
      ],
      0.56,
      0.42,
      0.06,
    );
    addWindowsOnWall(
      root,
      winMat,
      [
        [0.75, 0.88, 1.82],
        [0.75, 1.72, 1.82],
        [2.74, 0.78, 0],
        [2.74, 1.48, 0],
      ],
      0.56,
      0.42,
      0.06,
      Math.PI / 2,
    );

    const door = createRoundedBox(0.54, 0.68, 0.08, 0.06, makeMatteMat('#DF9365', 0.78));
    door.position.set(1.12, 0.12, 0.75);
    root.add(door);
  } else {
    // stepped_blue: 2x2 3-tier stepped cream building with soft blue top roof
    // Tier 1
    const tier1 = createRoundedBox(3.38, 1.02, 3.38, 0.18, wallMat);
    tier1.position.set(centerX, 0.12, centerZ);
    root.add(tier1);
    const ledge1 = createRoundedBox(3.48, 0.1, 3.48, 0.16, trimMat);
    ledge1.position.set(centerX, 1.12, centerZ);
    root.add(ledge1);

    // Tier 2
    const tier2 = createRoundedBox(2.48, 0.92, 2.48, 0.16, wallMat);
    tier2.position.set(centerX, 1.22, centerZ);
    root.add(tier2);
    const ledge2 = createRoundedBox(2.58, 0.1, 2.58, 0.14, trimMat);
    ledge2.position.set(centerX, 2.12, centerZ);
    root.add(ledge2);

    // Tier 3 + Soft Blue Crown Roof
    const tier3 = createRoundedBox(1.58, 0.78, 1.58, 0.14, wallMat);
    tier3.position.set(centerX, 2.22, centerZ);
    root.add(tier3);
    const topRoof = createRoundedBox(1.68, 0.22, 1.68, 0.14, roofMat);
    topRoof.position.set(centerX, 3.0, centerZ);
    root.add(topRoof);

    // Front & side windows across 3 tiers
    addWindowsOnWall(
      root,
      winMat,
      [
        [centerX - 0.98, 0.64, centerZ + 1.7],
        [centerX + 0.98, 0.64, centerZ + 1.7],
        [centerX - 0.56, 1.68, centerZ + 1.25],
        [centerX + 0.56, 1.68, centerZ + 1.25],
        [centerX, 2.6, centerZ + 0.8],
      ],
      0.56,
      0.42,
      0.06,
    );
    addWindowsOnWall(
      root,
      winMat,
      [
        [centerX + 1.7, 0.64, centerZ - 0.75],
        [centerX + 1.7, 0.64, centerZ + 0.75],
        [centerX + 1.25, 1.68, centerZ - 0.45],
        [centerX + 1.25, 1.68, centerZ + 0.45],
        [centerX + 0.8, 2.6, centerZ],
      ],
      0.56,
      0.42,
      0.06,
      Math.PI / 2,
    );

    // Terracotta front doorway
    const door = createRoundedBox(0.62, 0.7, 0.08, 0.06, doorMat);
    door.position.set(centerX, 0.12, centerZ + 1.7);
    root.add(door);

    // Tiny corner decorative bush
    const bush = new THREE.Mesh(
      new THREE.SphereGeometry(0.24, 14, 12),
      makeMatteMat('#8DA97C', 0.88),
    );
    bush.position.set(centerX + 1.56, 0.34, centerZ + 1.56);
    bush.castShadow = true;
    root.add(bush);
  }

  return root;
}

export function buildProjectMeshGroup(
  modelType: BuildingModelType,
  status: BuildingStatus,
  cache: CityAssetCache,
  isNight: boolean,
  dimmed: boolean,
): THREE.Group {
  let group: THREE.Group;
  if (status === 'ready') {
    group = buildReadyLot(modelType, cache, isNight);
  } else if (status === 'started') {
    group = buildStartedSite(modelType, cache, isNight);
  } else if (status === 'construction') {
    group = buildConstructionSite(modelType, cache, isNight);
  } else {
    group = buildCompletedBuilding(modelType, cache, isNight);
  }

  if (dimmed) {
    group.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        mats.forEach((m) => {
          m.transparent = true;
          m.opacity = 0.28;
        });
      }
    });
  }

  return group;
}

/**
 * Builds either a pending 1x1 Sapling (小樹苗) or a completed 1x1 Grown Tree (大樹).
 * If placed on an auto-street cell, wraps the base with a rounded cream sidewalk planter.
 */
export function buildTreeMeshGroup(
  completed: boolean,
  variant: TreeVariant,
  isStreetTree: boolean,
): THREE.Group {
  const root = new THREE.Group();

  // Base planter (sidewalk planter when on street, subtle mound otherwise)
  if (isStreetTree) {
    const planterRim = new THREE.Mesh(
      new THREE.CylinderGeometry(0.56, 0.6, 0.14, 20),
      makeMatteMat('#EFEAE0', 0.88),
    );
    planterRim.position.y = 0.08;
    planterRim.receiveShadow = true;
    root.add(planterRim);

    const soil = new THREE.Mesh(
      new THREE.CylinderGeometry(0.44, 0.44, 0.06, 16),
      makeMatteMat('#B9A489', 0.92),
    );
    soil.position.y = 0.14;
    root.add(soil);
  } else {
    const mound = new THREE.Mesh(
      new THREE.CylinderGeometry(0.46, 0.56, 0.1, 18),
      makeMatteMat('#E9E4D8', 0.9),
    );
    mound.position.y = 0.05;
    mound.receiveShadow = true;
    root.add(mound);
  }

  const baseY = isStreetTree ? 0.15 : 0.08;
  const swayPivot = new THREE.Group();
  swayPivot.position.y = baseY;
  root.add(swayPivot);
  root.userData.swayPivot = swayPivot;

  if (!completed) {
    // Cute young Sapling (小樹苗): slender curved stem + twin fresh sage-lime leaves
    const stemMat = makeMatteMat('#9A7A58', 0.86);
    const leafMat = makeMatteMat('#9BC184', 0.82);
    const sproutMat = makeMatteMat('#B3D19B', 0.8);

    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.08, 0.56, 10), stemMat);
    stem.position.y = 0.28;
    stem.castShadow = true;
    swayPivot.add(stem);

    const leftLeaf = new THREE.Mesh(new THREE.SphereGeometry(0.22, 14, 12), leafMat);
    leftLeaf.scale.set(1.25, 0.55, 0.82);
    leftLeaf.position.set(-0.2, 0.58, 0);
    leftLeaf.rotation.z = 0.45;
    leftLeaf.castShadow = true;
    swayPivot.add(leftLeaf);

    const rightLeaf = new THREE.Mesh(new THREE.SphereGeometry(0.19, 14, 12), sproutMat);
    rightLeaf.scale.set(1.2, 0.52, 0.8);
    rightLeaf.position.set(0.18, 0.64, 0.04);
    rightLeaf.rotation.z = -0.5;
    rightLeaf.castShadow = true;
    swayPivot.add(rightLeaf);

    const bud = new THREE.Mesh(new THREE.SphereGeometry(0.1, 10, 10), sproutMat);
    bud.position.set(0, 0.74, 0);
    swayPivot.add(bud);
    return root;
  }

  // Grown Tree (大樹)
  const trunkMat = makeMatteMat('#8A6A4E', 0.88);
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.18, 0.68, 12), trunkMat);
  trunk.position.y = 0.34;
  trunk.castShadow = true;
  swayPivot.add(trunk);

  if (variant === 'conical') {
    const canopyMat = makeMatteMat('#7EA282', 0.86);
    const cone1 = new THREE.Mesh(new THREE.ConeGeometry(0.62, 1.38, 20), canopyMat);
    cone1.position.y = 1.24;
    cone1.castShadow = true;
    swayPivot.add(cone1);

    const topCap = new THREE.Mesh(new THREE.SphereGeometry(0.12, 12, 10), canopyMat);
    topCap.position.y = 1.88;
    swayPivot.add(topCap);
  } else {
    const canopyMat = makeMatteMat('#8FA97F', 0.86);
    const mainPuff = new THREE.Mesh(new THREE.SphereGeometry(0.58, 20, 16), canopyMat);
    mainPuff.scale.set(1.0, 1.12, 1.0);
    mainPuff.position.y = 1.12;
    mainPuff.castShadow = true;
    swayPivot.add(mainPuff);

    const sidePuff = new THREE.Mesh(
      new THREE.SphereGeometry(0.36, 16, 14),
      makeMatteMat('#9BB58B', 0.86),
    );
    sidePuff.position.set(0.28, 0.98, 0.16);
    sidePuff.castShadow = true;
    swayPivot.add(sidePuff);
  }

  // Little companion bush next to grown tree
  const shrub = new THREE.Mesh(
    new THREE.SphereGeometry(0.18, 12, 10),
    makeMatteMat('#7E9B74', 0.88),
  );
  shrub.position.set(-0.32, baseY + 0.14, 0.24);
  shrub.castShadow = true;
  root.add(shrub);

  return root;
}

/**
 * Builds cohesive auto-generated street tiles for all street cells.
 * Seamless rectangular connectors bridge orthogonal neighbors while exposed edges stay softly rounded.
 */
export function buildAutoStreetGroup(streetCells: Set<string>, isNight: boolean): THREE.Group {
  const group = new THREE.Group();
  const streetMat = makeMatteMat(isNight ? '#334358' : '#E2ECEF', 0.92, 0.0);
  const kerbMat = makeMatteMat(isNight ? '#283649' : '#D5E2E6', 0.94, 0.0);

  for (const key of streetCells) {
    const [xStr, zStr] = key.split(',');
    const gx = Number(xStr);
    const gz = Number(zStr);
    const wx = gx * CELL_SIZE;
    const wz = gz * CELL_SIZE;

    // Core rounded road tile
    const tile = createRoundedBox(CELL_SIZE * 0.96, 0.07, CELL_SIZE * 0.96, 0.28, streetMat);
    tile.position.set(wx, 0.01, wz);
    tile.castShadow = false;
    tile.receiveShadow = true;
    group.add(tile);

    // Seamless bridges to neighboring street cells
    if (streetCells.has(`${gx + 1},${gz}`)) {
      const bridge = new THREE.Mesh(new THREE.BoxGeometry(CELL_SIZE * 0.5, 0.07, CELL_SIZE * 0.88), streetMat);
      bridge.position.set(wx + CELL_SIZE * 0.5, 0.045, wz);
      bridge.receiveShadow = true;
      group.add(bridge);
    }
    if (streetCells.has(`${gx},${gz + 1}`)) {
      const bridge = new THREE.Mesh(new THREE.BoxGeometry(CELL_SIZE * 0.88, 0.07, CELL_SIZE * 0.5), streetMat);
      bridge.position.set(wx, 0.045, wz + CELL_SIZE * 0.5);
      bridge.receiveShadow = true;
      group.add(bridge);
    }

    // Subtle soft bevel rim beneath
    const rim = createRoundedBox(CELL_SIZE * 1.0, 0.03, CELL_SIZE * 1.0, 0.3, kerbMat);
    rim.position.set(wx, 0.0, wz);
    rim.castShadow = false;
    rim.receiveShadow = true;
    group.add(rim);
  }

  return group;
}

export function buildFootprintHighlightGroup(
  cells: GridCell[],
  valid: boolean,
): THREE.Group {
  const group = new THREE.Group();
  const fillMat = new THREE.MeshBasicMaterial({
    color: valid ? '#5CA6A8' : '#E07A5F',
    transparent: true,
    opacity: 0.34,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const borderMat = new THREE.LineBasicMaterial({
    color: valid ? '#3F8C8E' : '#C95B42',
    transparent: true,
    opacity: 0.85,
  });

  const planeGeo = new THREE.PlaneGeometry(CELL_SIZE * 0.92, CELL_SIZE * 0.92);
  planeGeo.rotateX(-Math.PI / 2);
  const edgesGeo = new THREE.EdgesGeometry(new THREE.BoxGeometry(CELL_SIZE * 0.92, 0.02, CELL_SIZE * 0.92));

  for (const c of cells) {
    const tile = new THREE.Mesh(planeGeo, fillMat);
    tile.position.set(c.x * CELL_SIZE, 0.1, c.z * CELL_SIZE);
    group.add(tile);

    const edge = new THREE.LineSegments(edgesGeo, borderMat);
    edge.position.set(c.x * CELL_SIZE, 0.11, c.z * CELL_SIZE);
    group.add(edge);
  }

  return group;
}

/**
 * Builds a small flock of composite miniature clay-style birds with articulated flapping wings
 * that glide gracefully across the sky above the city.
 */
export function buildSkyBirdsGroup(isNight: boolean, birdCount = 7): {
  group: THREE.Group;
  birds: SkyBirdRig[];
} {
  const container = new THREE.Group();
  const birds: SkyBirdRig[] = [];
  const targetCount = Math.max(0, Math.min(10, Math.floor(birdCount)));
  if (targetCount === 0) {
    return { group: container, birds };
  }

  const bodyColorsDay = ['#FAF7F0', '#E8EFF2', '#F3E7D8', '#D8E5E4'];
  const wingColorsDay = ['#D6E0E5', '#5CA6A8', '#E69C6C', '#9BB5B0'];
  const bodyColorsNight = ['#E6EEF8', '#D8E4F2', '#EEF2F8', '#CEDCEB'];
  const wingColorsNight = ['#B9CBE0', '#8FB7C9', '#E6CFA8', '#A5BDD4'];

  const bodyGeo = new THREE.SphereGeometry(0.16, 12, 10);
  bodyGeo.scale(0.72, 0.62, 1.65);

  const headGeo = new THREE.SphereGeometry(0.095, 10, 8);
  const beakGeo = new THREE.ConeGeometry(0.032, 0.11, 6);
  beakGeo.rotateX(Math.PI / 2);

  const tailGeo = new THREE.ConeGeometry(0.08, 0.22, 4);
  tailGeo.rotateX(-Math.PI / 2);
  tailGeo.scale(1.1, 0.22, 1.0);

  // Swept tapered wing shapes pivoting cleanly at x=0 with correct outward normals
  const rightWingShape = new THREE.Shape();
  rightWingShape.moveTo(0, 0.08);
  rightWingShape.quadraticCurveTo(0.24, 0.14, 0.48, -0.02);
  rightWingShape.lineTo(0.42, -0.11);
  rightWingShape.quadraticCurveTo(0.2, -0.04, 0, -0.08);
  rightWingShape.closePath();

  const leftWingShape = new THREE.Shape();
  leftWingShape.moveTo(0, -0.08);
  leftWingShape.quadraticCurveTo(-0.2, -0.04, -0.42, -0.11);
  leftWingShape.lineTo(-0.48, -0.02);
  leftWingShape.quadraticCurveTo(-0.24, 0.14, 0, 0.08);
  leftWingShape.closePath();

  const rightWingGeo = new THREE.ExtrudeGeometry(rightWingShape, {
    depth: 0.028,
    bevelEnabled: false,
  });
  rightWingGeo.rotateX(Math.PI / 2);

  const leftWingGeo = new THREE.ExtrudeGeometry(leftWingShape, {
    depth: 0.028,
    bevelEnabled: false,
  });
  leftWingGeo.rotateX(Math.PI / 2);

  const beakMat = makeMatteMat('#E69C6C', 0.72);

  const configs = [
    { rx: 8.5, rz: 6.2, fig8: false, speed: 0.26, y: 5.8, bob: 0.35, phase: 0.4, flap: 7.4, ox: -1.2, oz: 0.5, scale: 1.05 },
    { rx: 9.8, rz: 7.4, fig8: true, speed: 0.22, y: 6.8, bob: 0.42, phase: 2.1, flap: 6.8, ox: 1.5, oz: -0.8, scale: 0.96 },
    { rx: 7.2, rz: 8.6, fig8: false, speed: 0.29, y: 5.4, bob: 0.28, phase: 4.0, flap: 7.9, ox: 0.4, oz: 1.4, scale: 0.9 },
    { rx: 11.4, rz: 8.0, fig8: true, speed: 0.19, y: 7.9, bob: 0.48, phase: 1.1, flap: 6.2, ox: -2.0, oz: -1.6, scale: 1.12 },
    { rx: 6.8, rz: 5.5, fig8: false, speed: 0.31, y: 6.2, bob: 0.3, phase: 5.2, flap: 8.2, ox: 2.2, oz: 0.6, scale: 0.86 },
    { rx: 10.6, rz: 9.2, fig8: false, speed: 0.23, y: 7.3, bob: 0.36, phase: 3.3, flap: 6.9, ox: -0.6, oz: 2.0, scale: 1.0 },
    { rx: 8.0, rz: 6.9, fig8: true, speed: 0.25, y: 8.4, bob: 0.4, phase: 0.8, flap: 7.1, ox: 1.0, oz: -2.2, scale: 0.92 },
    { rx: 9.2, rz: 5.9, fig8: false, speed: 0.27, y: 6.5, bob: 0.32, phase: 2.8, flap: 7.6, ox: -1.8, oz: 1.8, scale: 0.95 },
    { rx: 12.0, rz: 8.8, fig8: true, speed: 0.18, y: 8.8, bob: 0.46, phase: 4.7, flap: 6.4, ox: 0.2, oz: -1.1, scale: 1.08 },
    { rx: 7.6, rz: 7.8, fig8: false, speed: 0.3, y: 5.9, bob: 0.3, phase: 1.7, flap: 8.0, ox: 1.9, oz: 1.2, scale: 0.88 },
  ];

  configs.slice(0, targetCount).forEach((cfg, idx) => {
    const birdGroup = new THREE.Group();
    birdGroup.scale.setScalar(cfg.scale);

    const bColor = (isNight ? bodyColorsNight : bodyColorsDay)[idx % 4];
    const wColor = (isNight ? wingColorsNight : wingColorsDay)[idx % 4];

    const bodyMat = new THREE.MeshStandardMaterial({
      color: bColor,
      roughness: 0.82,
      metalness: 0.02,
      emissive: new THREE.Color(isNight ? '#8AA6C8' : '#000000'),
      emissiveIntensity: isNight ? 0.25 : 0,
    });
    const wingMat = new THREE.MeshStandardMaterial({
      color: wColor,
      roughness: 0.78,
      metalness: 0.02,
      emissive: new THREE.Color(isNight ? '#6E8EB5' : '#000000'),
      emissiveIntensity: isNight ? 0.22 : 0,
    });

    const body = new THREE.Mesh(bodyGeo, bodyMat);
    body.castShadow = true;
    birdGroup.add(body);

    const head = new THREE.Mesh(headGeo, bodyMat);
    head.position.set(0, 0.06, 0.22);
    birdGroup.add(head);

    const beak = new THREE.Mesh(beakGeo, beakMat);
    beak.position.set(0, 0.045, 0.33);
    birdGroup.add(beak);

    const tail = new THREE.Mesh(tailGeo, wingMat);
    tail.position.set(0, 0.02, -0.26);
    birdGroup.add(tail);

    const leftWing = new THREE.Group();
    leftWing.position.set(-0.08, 0.04, 0.02);
    const lwMesh = new THREE.Mesh(leftWingGeo, wingMat);
    lwMesh.castShadow = true;
    leftWing.add(lwMesh);
    birdGroup.add(leftWing);

    const rightWing = new THREE.Group();
    rightWing.position.set(0.08, 0.04, 0.02);
    const rwMesh = new THREE.Mesh(rightWingGeo, wingMat);
    rwMesh.castShadow = true;
    rightWing.add(rwMesh);
    birdGroup.add(rightWing);

    container.add(birdGroup);
    birds.push({
      group: birdGroup,
      leftWing,
      rightWing,
      orbitRadiusX: cfg.rx,
      orbitRadiusZ: cfg.rz,
      figureEight: cfg.fig8,
      speed: cfg.speed,
      baseY: cfg.y,
      bobAmp: cfg.bob,
      phase: cfg.phase,
      flapSpeed: cfg.flap,
      offsetX: cfg.ox,
      offsetZ: cfg.oz,
    });
  });

  return { group: container, birds };
}

export interface ResidentWaypoint {
  x: number;
  z: number;
  y: number;
}

export interface CityResidentRig {
  group: THREE.Group;
  bodyGroup: THREE.Group;
  headGroup: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  waypoints: ResidentWaypoint[];
  segIndex: number;
  segT: number;
  pauseTimer: number;
  lookPhase: number;
  speed: number;
  walkPhase: number;
  strideFreq: number;
  facingAngle: number;
}

function seededRand(seed: number): () => number {
  let s = (seed >>> 0) || 1;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export function buildCityResidentsGroup(
  occupiedCells: Set<string>,
  streetCells: Set<string>,
  isNight: boolean,
  requestedCount: number,
): { group: THREE.Group; residents: CityResidentRig[] } {
  const container = new THREE.Group();
  const residents: CityResidentRig[] = [];
  const residentCount = Math.max(0, Math.min(24, Math.floor(requestedCount)));
  if (residentCount === 0) {
    return { group: container, residents };
  }

  // 1. Collect walkable cells: street tiles first, then open perimeter walkways next to buildings/trees
  const walkableMap = new Map<string, { gx: number; gz: number; isStreet: boolean }>();

  streetCells.forEach((key) => {
    if (occupiedCells.has(key)) return;
    const [xs, zs] = key.split(',');
    walkableMap.set(key, { gx: Number(xs), gz: Number(zs), isStreet: true });
  });

  const dirs: [number, number][] = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ];

  occupiedCells.forEach((key) => {
    const [xs, zs] = key.split(',');
    const ox = Number(xs);
    const oz = Number(zs);
    for (const [dx, dz] of dirs) {
      const nx = ox + dx;
      const nz = oz + dz;
      const nk = `${nx},${nz}`;
      if (occupiedCells.has(nk) || walkableMap.has(nk)) continue;
      walkableMap.set(nk, { gx: nx, gz: nz, isStreet: false });
    }
  });

  // Fallback friendly central plaza ring if city is brand-new / empty
  if (walkableMap.size < 4) {
    const plazaCoords: [number, number][] = [
      [-1, -1], [0, -1], [1, -1], [2, -1],
      [2, 0], [2, 1], [2, 2],
      [1, 2], [0, 2], [-1, 2],
      [-1, 1], [-1, 0],
    ];
    for (const [gx, gz] of plazaCoords) {
      const k = `${gx},${gz}`;
      if (!occupiedCells.has(k)) {
        walkableMap.set(k, { gx, gz, isStreet: false });
      }
    }
  }

  const allWalkable = Array.from(walkableMap.values());
  const streetWalkable = allWalkable.filter((c) => c.isStreet);
  const startPool = streetWalkable.length >= 3 ? streetWalkable : allWalkable;

  // Deterministic seed based on walkable topology so routes stay calm unless layout changes
  let topoSeed = 9137 + allWalkable.length * 131 + streetWalkable.length * 41;
  allWalkable.forEach((c) => {
    topoSeed = ((topoSeed * 33) ^ (c.gx * 73856093) ^ (c.gz * 19349663)) >>> 0;
  });
  const rand = seededRand(topoSeed);

  // Shared geometries across all residents (low draw overhead, clean disposal)
  const coatGeo = new THREE.CylinderGeometry(0.082, 0.115, 0.23, 10);
  const scarfGeo = new THREE.TorusGeometry(0.072, 0.02, 6, 12);
  scarfGeo.rotateX(Math.PI / 2);
  const headGeo = new THREE.SphereGeometry(0.095, 12, 10);
  const eyeGeo = new THREE.SphereGeometry(0.014, 6, 6);
  const legGeo = new THREE.CylinderGeometry(0.032, 0.028, 0.14, 8);
  const shoeGeo = new THREE.BoxGeometry(0.052, 0.036, 0.082);
  const armGeo = new THREE.CylinderGeometry(0.025, 0.022, 0.15, 8);
  const handGeo = new THREE.SphereGeometry(0.023, 6, 6);
  const backpackGeo = new THREE.BoxGeometry(0.11, 0.13, 0.068);
  const beanieGeo = new THREE.SphereGeometry(0.098, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.56);
  const pomGeo = new THREE.SphereGeometry(0.028, 8, 6);
  const brimGeo = new THREE.CylinderGeometry(0.145, 0.15, 0.02, 12);
  const crownGeo = new THREE.CylinderGeometry(0.082, 0.092, 0.065, 10);
  const hairCapGeo = new THREE.SphereGeometry(0.1, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.62);
  const bunGeo = new THREE.SphereGeometry(0.044, 8, 6);
  const lanternGeo = new THREE.CylinderGeometry(0.028, 0.024, 0.064, 8);

  const coatPalette = [
    '#5CA6A8', // warm teal
    '#E59A6B', // apricot terracotta
    '#E6C37A', // sunlit ochre
    '#7DA2B8', // slate sky
    '#8FA97F', // sage green
    '#D98574', // soft coral
    '#9D8FB5', // dusty lavender
    '#6B7C8C', // calm denim
  ];
  const scarfPalette = ['#FAF6EE', '#F2D188', '#D98574', '#A7C496', '#DCE9F5', '#E59A6B'];
  const skinPalette = ['#F6DFC9', '#EED0B4', '#F8E6D4'];
  const hairPalette = ['#3D342E', '#5A4537', '#2D2F36', '#7A5942'];
  const hatPalette = ['#E69C6C', '#E8D5A7', '#5CA6A8', '#C9725B', '#7A8E6F'];

  const eyeMat = makeMatteMat('#2B2D2F', 0.45);
  const shoeMat = makeMatteMat('#3F434A', 0.68);
  const pantsMat = makeMatteMat('#4A5362', 0.84);
  const backpackMat = makeMatteMat('#C58B5B', 0.82);

  for (let i = 0; i < residentCount; i++) {
    // Build a smooth, collision-free connected cell walk of 4–7 cells
    const startCell = startPool[Math.floor(rand() * startPool.length)];
    const pathCells: { gx: number; gz: number; isStreet: boolean }[] = [startCell];
    let curr = startCell;
    let prevKey = '';
    const steps = 4 + Math.floor(rand() * 4);

    for (let s = 0; s < steps; s++) {
      const neighbors: { gx: number; gz: number; isStreet: boolean }[] = [];
      for (const [dx, dz] of dirs) {
        const nk = `${curr.gx + dx},${curr.gz + dz}`;
        const found = walkableMap.get(nk);
        if (found && nk !== prevKey) {
          neighbors.push(found);
        }
      }
      if (neighbors.length === 0) break;
      // Gently prefer street tiles when available so residents populate avenues naturally
      const streetNeighbors = neighbors.filter((n) => n.isStreet);
      const pool = streetNeighbors.length > 0 && rand() < 0.72 ? streetNeighbors : neighbors;
      const next = pool[Math.floor(rand() * pool.length)];
      prevKey = `${curr.gx},${curr.gz}`;
      curr = next;
      pathCells.push(curr);
    }

    // Build ping-pong loop so citizens smoothly retrace their street stroll without teleporting
    const fullLoopCells = [...pathCells];
    for (let k = pathCells.length - 2; k >= 1; k--) {
      fullLoopCells.push(pathCells[k]);
    }
    if (fullLoopCells.length < 2) {
      // Single isolated cell fallback: tiny calm patrol within the cell
      fullLoopCells.push({ ...startCell });
    }

    // Slight personal lane offset so citizens stroll along sides of the road and pass one another cleanly
    const laneAngle = rand() * Math.PI * 2;
    const laneDist = 0.16 + rand() * 0.24;
    const laneOx = Math.cos(laneAngle) * laneDist;
    const laneOz = Math.sin(laneAngle) * laneDist;

    const waypoints: ResidentWaypoint[] = fullLoopCells.map((cell, idx) => {
      const microJitterX = fullLoopCells.length === 2 && idx === 1 ? -laneOx : laneOx;
      const microJitterZ = fullLoopCells.length === 2 && idx === 1 ? -laneOz : laneOz;
      return {
        x: cell.gx * CELL_SIZE + microJitterX,
        z: cell.gz * CELL_SIZE + microJitterZ,
        y: cell.isStreet ? 0.08 : 0.01,
      };
    });

    // Assemble miniature matte-clay citizen
    const root = new THREE.Group();
    const scale = 0.92 + rand() * 0.16;
    root.scale.setScalar(scale);

    const bodyGroup = new THREE.Group();
    root.add(bodyGroup);

    const coatMat = makeMatteMat(coatPalette[i % coatPalette.length], 0.86);
    const scarfMat = makeMatteMat(scarfPalette[(i * 2 + 1) % scarfPalette.length], 0.85);
    const skinMat = makeMatteMat(skinPalette[i % skinPalette.length], 0.74);
    const hairMat = makeMatteMat(hairPalette[(i + 1) % hairPalette.length], 0.8);
    const hatMat = makeMatteMat(hatPalette[i % hatPalette.length], 0.82);

    // Legs (pivoted at hip y = 0.175 so shoes rest at y = 0.0)
    const makeLeg = (sideX: number) => {
      const legPivot = new THREE.Group();
      legPivot.position.set(sideX, 0.175, 0);
      const legMesh = new THREE.Mesh(legGeo, pantsMat);
      legMesh.position.set(0, -0.075, 0);
      legMesh.castShadow = true;
      legPivot.add(legMesh);

      const shoeMesh = new THREE.Mesh(shoeGeo, shoeMat);
      shoeMesh.position.set(0, -0.157, 0.014);
      shoeMesh.castShadow = true;
      legPivot.add(shoeMesh);
      return legPivot;
    };

    const leftLeg = makeLeg(-0.042);
    const rightLeg = makeLeg(0.042);
    bodyGroup.add(leftLeg);
    bodyGroup.add(rightLeg);

    // Torso coat + cozy scarf collar
    const coat = new THREE.Mesh(coatGeo, coatMat);
    coat.position.set(0, 0.285, 0);
    coat.castShadow = true;
    coat.receiveShadow = true;
    bodyGroup.add(coat);

    const scarf = new THREE.Mesh(scarfGeo, scarfMat);
    scarf.position.set(0, 0.398, 0);
    bodyGroup.add(scarf);

    // Optional mini backpack
    if (i % 2 === 0) {
      const pack = new THREE.Mesh(backpackGeo, backpackMat);
      pack.position.set(0, 0.305, -0.105);
      pack.castShadow = true;
      bodyGroup.add(pack);
    }

    // Articulated arms (pivoted at shoulder y = 0.375)
    const makeArm = (sideX: number, carryLantern: boolean) => {
      const armPivot = new THREE.Group();
      armPivot.position.set(sideX, 0.375, 0);
      const armMesh = new THREE.Mesh(armGeo, coatMat);
      armMesh.position.set(0, -0.072, 0);
      armMesh.castShadow = true;
      armPivot.add(armMesh);

      const handMesh = new THREE.Mesh(handGeo, skinMat);
      handMesh.position.set(0, -0.152, 0);
      armPivot.add(handMesh);

      if (carryLantern) {
        const lanternMat = new THREE.MeshStandardMaterial({
          color: '#FFF4CE',
          roughness: 0.4,
          metalness: 0.0,
          emissive: new THREE.Color('#FFD479'),
          emissiveIntensity: 1.35,
        });
        const lantern = new THREE.Mesh(lanternGeo, lanternMat);
        lantern.position.set(0, -0.195, 0.032);
        armPivot.add(lantern);
      }
      return armPivot;
    };

    const carriesNightLantern = isNight && i % 3 === 0;
    const leftArm = makeArm(-0.108, false);
    const rightArm = makeArm(0.108, carriesNightLantern);
    bodyGroup.add(leftArm);
    bodyGroup.add(rightArm);

    // Head + eyes + distinct hair/hat style
    const headGroup = new THREE.Group();
    headGroup.position.set(0, 0.485, 0);
    bodyGroup.add(headGroup);

    const headMesh = new THREE.Mesh(headGeo, skinMat);
    headMesh.castShadow = true;
    headGroup.add(headMesh);

    const leftEye = new THREE.Mesh(eyeGeo, eyeMat);
    leftEye.position.set(-0.033, 0.008, 0.084);
    headGroup.add(leftEye);

    const rightEye = new THREE.Mesh(eyeGeo, eyeMat);
    rightEye.position.set(0.033, 0.008, 0.084);
    headGroup.add(rightEye);

    const styleIdx = i % 4;
    if (styleIdx === 0) {
      // Cozy knit beanie with pom-pom
      const beanie = new THREE.Mesh(beanieGeo, hatMat);
      beanie.position.set(0, 0.015, -0.005);
      headGroup.add(beanie);
      const pom = new THREE.Mesh(pomGeo, scarfMat);
      pom.position.set(0, 0.118, -0.01);
      headGroup.add(pom);
    } else if (styleIdx === 1) {
      // Wide-brim sun hat
      const brim = new THREE.Mesh(brimGeo, hatMat);
      brim.position.set(0, 0.062, 0);
      headGroup.add(brim);
      const crown = new THREE.Mesh(crownGeo, hatMat);
      crown.position.set(0, 0.095, 0);
      headGroup.add(crown);
    } else if (styleIdx === 2) {
      // Soft hair cap + back bun
      const hair = new THREE.Mesh(hairCapGeo, hairMat);
      hair.position.set(0, 0.012, -0.012);
      headGroup.add(hair);
      const bun = new THREE.Mesh(bunGeo, hairMat);
      bun.position.set(0, 0.04, -0.095);
      headGroup.add(bun);
    } else {
      // Soft hair + tilted clay beret
      const hair = new THREE.Mesh(hairCapGeo, hairMat);
      hair.position.set(0, 0.01, -0.01);
      headGroup.add(hair);
      const beret = new THREE.Mesh(crownGeo, hatMat);
      beret.scale.set(1.25, 0.52, 1.25);
      beret.position.set(0.018, 0.095, -0.008);
      beret.rotation.z = -0.2;
      headGroup.add(beret);
    }

    // Start at random point along the citizen's route
    const segIndex = Math.floor(rand() * waypoints.length);
    const segT = rand();
    const wpA = waypoints[segIndex];
    const wpB = waypoints[(segIndex + 1) % waypoints.length];
    const initX = wpA.x + (wpB.x - wpA.x) * segT;
    const initZ = wpA.z + (wpB.z - wpA.z) * segT;
    const initY = wpA.y + (wpB.y - wpA.y) * segT;
    const initAngle = Math.atan2(wpB.x - wpA.x, wpB.z - wpA.z);

    root.position.set(initX, initY, initZ);
    root.rotation.y = initAngle;

    container.add(root);
    residents.push({
      group: root,
      bodyGroup,
      headGroup,
      leftArm,
      rightArm,
      leftLeg,
      rightLeg,
      waypoints,
      segIndex,
      segT,
      pauseTimer: rand() < 0.25 ? 0.6 + rand() * 1.1 : 0,
      lookPhase: rand() * Math.PI * 2,
      speed: 0.66 + rand() * 0.34,
      walkPhase: rand() * Math.PI * 2,
      strideFreq: 6.4 + rand() * 1.8,
      facingAngle: initAngle,
    });
  }

  return { group: container, residents };
}

export type CityCritterSpecies = 'puppy' | 'cat' | 'bunny';

export interface CityCritterRig {
  species: CityCritterSpecies;
  group: THREE.Group;
  bodyGroup: THREE.Group;
  headGroup: THREE.Group;
  tailPivot: THREE.Group;
  legFL?: THREE.Group;
  legFR?: THREE.Group;
  legBL?: THREE.Group;
  legBR?: THREE.Group;
  waypoints: ResidentWaypoint[];
  segIndex: number;
  segT: number;
  pauseTimer: number;
  speed: number;
  gaitPhase: number;
  gaitFreq: number;
  facingAngle: number;
  phase: number;
}

export function buildCityCrittersGroup(
  occupiedCells: Set<string>,
  streetCells: Set<string>,
  isNight: boolean,
  requestedCount: number,
): { group: THREE.Group; critters: CityCritterRig[] } {
  const container = new THREE.Group();
  const critters: CityCritterRig[] = [];
  const critterCount = Math.max(0, Math.min(10, Math.floor(requestedCount)));
  if (critterCount === 0) {
    return { group: container, critters };
  }

  // Collect walkable street & open grass cells
  const walkableMap = new Map<string, { gx: number; gz: number; isStreet: boolean }>();
  streetCells.forEach((key) => {
    if (occupiedCells.has(key)) return;
    const [xs, zs] = key.split(',');
    walkableMap.set(key, { gx: Number(xs), gz: Number(zs), isStreet: true });
  });

  const dirs: [number, number][] = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ];

  occupiedCells.forEach((key) => {
    const [xs, zs] = key.split(',');
    const ox = Number(xs);
    const oz = Number(zs);
    for (const [dx, dz] of dirs) {
      const nx = ox + dx;
      const nz = oz + dz;
      const nk = `${nx},${nz}`;
      if (occupiedCells.has(nk) || walkableMap.has(nk)) continue;
      walkableMap.set(nk, { gx: nx, gz: nz, isStreet: false });
    }
  });

  if (walkableMap.size < 4) {
    const fallbackCoords: [number, number][] = [
      [-1, -1], [0, -1], [1, -1], [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0],
    ];
    for (const [gx, gz] of fallbackCoords) {
      const k = `${gx},${gz}`;
      if (!occupiedCells.has(k)) {
        walkableMap.set(k, { gx, gz, isStreet: false });
      }
    }
  }

  const allWalkable = Array.from(walkableMap.values());
  const grassWalkable = allWalkable.filter((c) => !c.isStreet);
  const streetWalkable = allWalkable.filter((c) => c.isStreet);

  let topoSeed = 5423 + allWalkable.length * 97 + critterCount * 29;
  allWalkable.forEach((c) => {
    topoSeed = ((topoSeed * 31) ^ (c.gx * 2654435761) ^ (c.gz * 1597334677)) >>> 0;
  });
  const rand = seededRand(topoSeed);

  // Shared miniature matte-clay geometries
  const quadBodyGeo = new THREE.SphereGeometry(0.11, 10, 8);
  quadBodyGeo.scale(0.82, 0.72, 1.48);
  const quadHeadGeo = new THREE.SphereGeometry(0.082, 10, 8);
  const snoutGeo = new THREE.SphereGeometry(0.044, 8, 6);
  snoutGeo.scale(0.95, 0.72, 1.1);
  const pawGeo = new THREE.CylinderGeometry(0.022, 0.02, 0.095, 7);
  const floppyEarGeo = new THREE.BoxGeometry(0.032, 0.072, 0.048);
  const catEarGeo = new THREE.ConeGeometry(0.032, 0.068, 4);
  const tailCylGeo = new THREE.CylinderGeometry(0.015, 0.022, 0.13, 7);
  const eyeGeo = new THREE.SphereGeometry(0.012, 6, 6);
  const noseGeo = new THREE.SphereGeometry(0.014, 6, 6);

  // Bunny geometries
  const bunnyBodyGeo = new THREE.SphereGeometry(0.105, 10, 8);
  bunnyBodyGeo.scale(0.92, 0.88, 1.15);
  const bunnyHeadGeo = new THREE.SphereGeometry(0.072, 10, 8);
  const bunnyEarGeo = new THREE.CylinderGeometry(0.016, 0.022, 0.125, 7);
  const cottonTailGeo = new THREE.SphereGeometry(0.036, 8, 6);

  const darkEyeMat = makeMatteMat('#25272A', 0.42);
  const noseMat = makeMatteMat('#3A2E2B', 0.55);
  const pinkEarMat = makeMatteMat('#E8B1A6', 0.8);

  const puppyCoats = ['#E4B882', '#C98956', '#EFE0C6', '#A77752'];
  const catCoats = ['#E59A6B', '#40454F', '#F3E5D0', '#9EA6B2'];
  const bunnyCoats = ['#FAF4EA', '#E3C8A8', '#E9E2DC'];
  const speciesCycle: CityCritterSpecies[] = ['puppy', 'cat', 'bunny'];

  const makeCritterMat = (hex: string, roughness = 0.84) =>
    new THREE.MeshStandardMaterial({
      color: hex,
      roughness,
      metalness: 0.02,
      emissive: new THREE.Color(isNight ? hex : '#000000'),
      emissiveIntensity: isNight ? 0.14 : 0,
    });

  for (let i = 0; i < critterCount; i++) {
    const species = speciesCycle[i % speciesCycle.length];
    const preferredPool =
      species === 'bunny' && grassWalkable.length >= 2
        ? grassWalkable
        : streetWalkable.length >= 2
          ? streetWalkable
          : allWalkable;

    const startCell = preferredPool[Math.floor(rand() * preferredPool.length)];
    const pathCells: { gx: number; gz: number; isStreet: boolean }[] = [startCell];
    let curr = startCell;
    let prevKey = '';
    const steps = 3 + Math.floor(rand() * 3);

    for (let s = 0; s < steps; s++) {
      const neighbors: { gx: number; gz: number; isStreet: boolean }[] = [];
      for (const [dx, dz] of dirs) {
        const nk = `${curr.gx + dx},${curr.gz + dz}`;
        const found = walkableMap.get(nk);
        if (found && nk !== prevKey) neighbors.push(found);
      }
      if (neighbors.length === 0) break;
      const preferGrass = species === 'bunny' ? neighbors.filter((n) => !n.isStreet) : [];
      const pool = preferGrass.length > 0 && rand() < 0.7 ? preferGrass : neighbors;
      const next = pool[Math.floor(rand() * pool.length)];
      prevKey = `${curr.gx},${curr.gz}`;
      curr = next;
      pathCells.push(curr);
    }

    const fullLoopCells = [...pathCells];
    for (let k = pathCells.length - 2; k >= 1; k--) {
      fullLoopCells.push(pathCells[k]);
    }
    if (fullLoopCells.length < 2) {
      fullLoopCells.push({ ...startCell });
    }

    const laneAngle = rand() * Math.PI * 2;
    const laneDist = 0.22 + rand() * 0.22;
    const laneOx = Math.cos(laneAngle) * laneDist;
    const laneOz = Math.sin(laneAngle) * laneDist;

    const waypoints: ResidentWaypoint[] = fullLoopCells.map((cell, idx) => {
      const jx = fullLoopCells.length === 2 && idx === 1 ? -laneOx : laneOx;
      const jz = fullLoopCells.length === 2 && idx === 1 ? -laneOz : laneOz;
      return {
        x: cell.gx * CELL_SIZE + jx,
        z: cell.gz * CELL_SIZE + jz,
        y: cell.isStreet ? 0.08 : 0.01,
      };
    });

    const root = new THREE.Group();
    const bodyGroup = new THREE.Group();
    root.add(bodyGroup);

    const headGroup = new THREE.Group();
    const tailPivot = new THREE.Group();
    let legFL: THREE.Group | undefined;
    let legFR: THREE.Group | undefined;
    let legBL: THREE.Group | undefined;
    let legBR: THREE.Group | undefined;

    if (species === 'puppy' || species === 'cat') {
      const coatHex =
        species === 'puppy'
          ? puppyCoats[i % puppyCoats.length]
          : catCoats[i % catCoats.length];
      const coatMat = makeCritterMat(coatHex, 0.85);
      const earAccentMat =
        species === 'puppy'
          ? makeCritterMat('#8F5C38', 0.84)
          : coatMat;

      // 4 articulated paws touching y = 0
      const makePaw = (x: number, z: number) => {
        const p = new THREE.Group();
        p.position.set(x, 0.095, z);
        const mesh = new THREE.Mesh(pawGeo, coatMat);
        mesh.position.set(0, -0.048, 0);
        mesh.castShadow = true;
        p.add(mesh);
        bodyGroup.add(p);
        return p;
      };
      legFL = makePaw(-0.048, 0.085);
      legFR = makePaw(0.048, 0.085);
      legBL = makePaw(-0.048, -0.085);
      legBR = makePaw(0.048, -0.085);

      const torso = new THREE.Mesh(quadBodyGeo, coatMat);
      torso.position.set(0, 0.145, 0);
      torso.castShadow = true;
      bodyGroup.add(torso);

      // Head + ears + eyes + snout
      headGroup.position.set(0, 0.21, 0.14);
      bodyGroup.add(headGroup);

      const headMesh = new THREE.Mesh(quadHeadGeo, coatMat);
      headMesh.castShadow = true;
      headGroup.add(headMesh);

      const eyeL = new THREE.Mesh(eyeGeo, darkEyeMat);
      eyeL.position.set(-0.032, 0.014, 0.068);
      headGroup.add(eyeL);
      const eyeR = new THREE.Mesh(eyeGeo, darkEyeMat);
      eyeR.position.set(0.032, 0.014, 0.068);
      headGroup.add(eyeR);

      if (species === 'puppy') {
        const snout = new THREE.Mesh(snoutGeo, makeCritterMat('#F5E6D3', 0.8));
        snout.position.set(0, -0.014, 0.072);
        headGroup.add(snout);

        const nose = new THREE.Mesh(noseGeo, noseMat);
        nose.position.set(0, -0.002, 0.115);
        headGroup.add(nose);

        const earL = new THREE.Mesh(floppyEarGeo, earAccentMat);
        earL.position.set(-0.072, 0.005, 0.005);
        earL.rotation.z = 0.22;
        headGroup.add(earL);

        const earR = new THREE.Mesh(floppyEarGeo, earAccentMat);
        earR.position.set(0.072, 0.005, 0.005);
        earR.rotation.z = -0.22;
        headGroup.add(earR);

        // Collar accent
        const collar = new THREE.Mesh(
          new THREE.TorusGeometry(0.06, 0.014, 6, 10),
          makeMatteMat('#D96F56', 0.75),
        );
        collar.rotation.x = Math.PI / 2;
        collar.position.set(0, -0.055, -0.02);
        headGroup.add(collar);
      } else {
        // Pointy cat ears + tiny pink nose
        const nose = new THREE.Mesh(noseGeo, pinkEarMat);
        nose.scale.setScalar(0.75);
        nose.position.set(0, -0.008, 0.078);
        headGroup.add(nose);

        const earL = new THREE.Mesh(catEarGeo, coatMat);
        earL.position.set(-0.045, 0.078, 0.005);
        earL.rotation.z = 0.24;
        headGroup.add(earL);

        const earR = new THREE.Mesh(catEarGeo, coatMat);
        earR.position.set(0.045, 0.078, 0.005);
        earR.rotation.z = -0.24;
        headGroup.add(earR);
      }

      // Tail
      tailPivot.position.set(0, 0.17, -0.145);
      bodyGroup.add(tailPivot);
      const tailMesh = new THREE.Mesh(tailCylGeo, coatMat);
      tailMesh.position.set(0, 0.055, -0.022);
      tailMesh.rotation.x = species === 'cat' ? -0.35 : -0.58;
      tailMesh.castShadow = true;
      tailPivot.add(tailMesh);

      root.scale.setScalar(species === 'puppy' ? 0.96 : 0.9);
    } else {
      // Hopping Park Bunny
      const coatMat = makeCritterMat(bunnyCoats[i % bunnyCoats.length], 0.86);

      const torso = new THREE.Mesh(bunnyBodyGeo, coatMat);
      torso.position.set(0, 0.095, 0);
      torso.castShadow = true;
      bodyGroup.add(torso);

      headGroup.position.set(0, 0.165, 0.092);
      bodyGroup.add(headGroup);

      const headMesh = new THREE.Mesh(bunnyHeadGeo, coatMat);
      headMesh.castShadow = true;
      headGroup.add(headMesh);

      const eyeL = new THREE.Mesh(eyeGeo, darkEyeMat);
      eyeL.position.set(-0.028, 0.01, 0.06);
      headGroup.add(eyeL);
      const eyeR = new THREE.Mesh(eyeGeo, darkEyeMat);
      eyeR.position.set(0.028, 0.01, 0.06);
      headGroup.add(eyeR);

      const nose = new THREE.Mesh(noseGeo, pinkEarMat);
      nose.scale.setScalar(0.75);
      nose.position.set(0, -0.006, 0.07);
      headGroup.add(nose);

      const earL = new THREE.Mesh(bunnyEarGeo, coatMat);
      earL.position.set(-0.028, 0.105, -0.008);
      earL.rotation.z = 0.16;
      earL.rotation.x = -0.12;
      headGroup.add(earL);

      const earR = new THREE.Mesh(bunnyEarGeo, coatMat);
      earR.position.set(0.028, 0.105, -0.008);
      earR.rotation.z = -0.16;
      earR.rotation.x = -0.12;
      headGroup.add(earR);

      tailPivot.position.set(0, 0.092, -0.115);
      bodyGroup.add(tailPivot);
      const cotton = new THREE.Mesh(cottonTailGeo, makeCritterMat('#FFFDF8', 0.9));
      tailPivot.add(cotton);

      root.scale.setScalar(0.95);
    }

    const segIndex = Math.floor(rand() * waypoints.length);
    const segT = rand();
    const wpA = waypoints[segIndex];
    const wpB = waypoints[(segIndex + 1) % waypoints.length];
    const initAngle = Math.atan2(wpB.x - wpA.x, wpB.z - wpA.z);

    root.position.set(
      wpA.x + (wpB.x - wpA.x) * segT,
      wpA.y + (wpB.y - wpA.y) * segT,
      wpA.z + (wpB.z - wpA.z) * segT,
    );
    root.rotation.y = initAngle;

    container.add(root);
    critters.push({
      species,
      group: root,
      bodyGroup,
      headGroup,
      tailPivot,
      legFL,
      legFR,
      legBL,
      legBR,
      waypoints,
      segIndex,
      segT,
      pauseTimer: rand() < 0.25 ? 0.8 + rand() * 1.0 : 0,
      speed: species === 'puppy' ? 0.92 + rand() * 0.28 : species === 'bunny' ? 0.78 + rand() * 0.22 : 0.62 + rand() * 0.22,
      gaitPhase: rand() * Math.PI * 2,
      gaitFreq: species === 'bunny' ? 5.6 + rand() * 1.2 : species === 'puppy' ? 9.5 + rand() * 2.0 : 6.8 + rand() * 1.4,
      facingAngle: initAngle,
      phase: rand() * Math.PI * 2,
    });
  }

  return { group: container, critters };
}

export function disposeObjectTree(obj: THREE.Object3D) {
  obj.traverse((child) => {
    const mesh = child as THREE.Mesh;
    if (mesh.geometry) {
      mesh.geometry.dispose();
    }
    if (mesh.material) {
      if (Array.isArray(mesh.material)) {
        mesh.material.forEach((m) => m.dispose());
      } else {
        mesh.material.dispose();
      }
    }
  });
}
