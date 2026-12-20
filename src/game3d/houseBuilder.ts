import * as THREE from 'three';
import { HouseTextures } from './textures';

export const FLOOR2_Y = 3.3;
export const CEIL1_Y = 3.2;
export const CEIL2_Y = 6.35;

// Staircase bounds: rises along -Z from z=2.4 (y=0) to z=-2.2 (y=3.3)
export const STAIR_MIN_X = -1.25;
export const STAIR_MAX_X = 1.25;
export const STAIR_BOTTOM_Z = 2.4;
export const STAIR_TOP_Z = -2.2;

export interface BoxCollider {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  minY: number;
  maxY: number;
}

export interface KeyEntity {
  id: number;
  label: string;
  mesh: THREE.Group;
  position: THREE.Vector3;
  baseY: number;
  collected: boolean;
}

export interface FlickerBulb {
  light: THREE.PointLight;
  bulbMat: THREE.MeshStandardMaterial;
  baseIntensity: number;
  phase: number;
}

export interface BuiltHouse {
  group: THREE.Group;
  colliders: BoxCollider[];
  keys: KeyEntity[];
  flickerBulbs: FlickerBulb[];
  rockingChair: THREE.Group;
  frontDoorLockBars: THREE.Mesh[];
  frontDoorPadlock: THREE.Mesh;
  exitDoorPos: THREE.Vector3;
  clockPendulum: THREE.Object3D;
  playerSpawn: { x: number; y: number; z: number; yaw: number };
  entitySpawn: { x: number; y: number; z: number };
  patrolPoints: THREE.Vector3[];
  getFloorHeight: (x: number, z: number, currentY: number) => number;
  dispose: () => void;
}

export function buildGrannyHouse(tex: HouseTextures): BuiltHouse {
  const group = new THREE.Group();
  const colliders: BoxCollider[] = [];
  const flickerBulbs: FlickerBulb[] = [];
  const disposables: Array<{ dispose: () => void }> = [];

  const track = <T extends { dispose: () => void }>(res: T): T => {
    disposables.push(res);
    return res;
  };

  // ── Shared PBR Materials ───────────────────────────────────────────────────
  const matFloorWood = track(
    new THREE.MeshStandardMaterial({ map: tex.woodFloor, roughness: 0.82, metalness: 0.05 })
  );
  const matDarkWood = track(
    new THREE.MeshStandardMaterial({ map: tex.darkWood, roughness: 0.72, metalness: 0.08 })
  );
  const matWallSepia = track(
    new THREE.MeshStandardMaterial({ map: tex.wallpaper, roughness: 0.92, metalness: 0.0 })
  );
  const matWallGreen = track(
    new THREE.MeshStandardMaterial({ map: tex.wallpaperGreen, roughness: 0.92, metalness: 0.0 })
  );
  const matTileKitchen = track(
    new THREE.MeshStandardMaterial({ map: tex.tileKitchen, roughness: 0.65, metalness: 0.06 })
  );
  const matTileBath = track(
    new THREE.MeshStandardMaterial({ map: tex.tileBath, roughness: 0.48, metalness: 0.08 })
  );
  const matCeiling = track(
    new THREE.MeshStandardMaterial({ map: tex.plasterCeiling, roughness: 0.95, metalness: 0.0 })
  );
  const matBrick = track(
    new THREE.MeshStandardMaterial({ map: tex.brick, roughness: 0.92, metalness: 0.02 })
  );
  const matRug = track(
    new THREE.MeshStandardMaterial({
      map: tex.rug,
      roughness: 0.96,
      metalness: 0.0,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    })
  );
  const matDoor = track(
    new THREE.MeshStandardMaterial({ map: tex.doorWood, roughness: 0.78, metalness: 0.08 })
  );
  const matWindow = track(
    new THREE.MeshStandardMaterial({
      map: tex.windowGlass,
      emissive: new THREE.Color(0x162233),
      emissiveMap: tex.windowGlass,
      emissiveIntensity: 0.18,
      roughness: 0.25,
      metalness: 0.1,
    })
  );
  const matIron = track(
    new THREE.MeshStandardMaterial({ color: 0x2a2826, roughness: 0.48, metalness: 0.82 })
  );
  const matRust = track(
    new THREE.MeshStandardMaterial({ color: 0x4b2a1e, roughness: 0.78, metalness: 0.55 })
  );
  const matPorcelain = track(
    new THREE.MeshStandardMaterial({ color: 0xa4a096, roughness: 0.28, metalness: 0.08 })
  );
  const matFabricBed = track(
    new THREE.MeshStandardMaterial({ color: 0x4e4238, roughness: 0.96, metalness: 0.0 })
  );
  const matPillow = track(
    new THREE.MeshStandardMaterial({ color: 0x8a8275, roughness: 0.95, metalness: 0.0 })
  );
  const matBrass = track(
    new THREE.MeshStandardMaterial({
      color: 0xd9a84c,
      emissive: 0x5c3a0a,
      emissiveIntensity: 0.65,
      roughness: 0.26,
      metalness: 0.9,
    })
  );
  const matPadlockRed = track(
    new THREE.MeshStandardMaterial({
      color: 0x8f1d1d,
      emissive: 0x380808,
      emissiveIntensity: 0.55,
      roughness: 0.35,
      metalness: 0.78,
    })
  );
  const matPortrait = track(
    new THREE.MeshStandardMaterial({ map: tex.portrait, roughness: 0.68, metalness: 0.05 })
  );

  // Helper: add a box mesh with optional collision
  const addBox = (
    w: number,
    h: number,
    d: number,
    x: number,
    y: number,
    z: number,
    mat: THREE.Material,
    collide = true,
    castShadow = false
  ): THREE.Mesh => {
    const geo = track(new THREE.BoxGeometry(w, h, d));
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(x, y, z);
    mesh.castShadow = castShadow;
    mesh.receiveShadow = true;
    group.add(mesh);
    if (collide) {
      colliders.push({
        minX: x - w / 2,
        maxX: x + w / 2,
        minY: y - h / 2,
        maxY: y + h / 2,
        minZ: z - d / 2,
        maxZ: z + d / 2,
      });
    }
    return mesh;
  };

  // Helper: hanging flickering bare bulb
  const addHangingLamp = (x: number, ceilY: number, z: number, color: number, intensity: number, dist = 10, phase = 0) => {
    const cordH = 0.42;
    const cord = new THREE.Mesh(track(new THREE.CylinderGeometry(0.015, 0.015, cordH, 6)), matIron);
    cord.position.set(x, ceilY - cordH / 2, z);
    group.add(cord);

    const shade = new THREE.Mesh(track(new THREE.ConeGeometry(0.18, 0.12, 10, 1, true)), matIron);
    shade.position.set(x, ceilY - cordH, z);
    group.add(shade);

    const bulbMat = track(
      new THREE.MeshStandardMaterial({
        color,
        emissive: color,
        emissiveIntensity: 1.8,
        roughness: 0.2,
      })
    );
    const bulb = new THREE.Mesh(track(new THREE.SphereGeometry(0.065, 8, 8)), bulbMat);
    bulb.position.set(x, ceilY - cordH - 0.05, z);
    group.add(bulb);

    const light = new THREE.PointLight(color, intensity, dist, 1.8);
    light.position.set(x, ceilY - cordH - 0.18, z);
    group.add(light);

    flickerBulbs.push({ light, bulbMat, baseIntensity: intensity, phase });
  };

  // Helper: boarded grimy moonlit window
  const addWindow = (x: number, y: number, z: number, rotY: number) => {
    const wg = new THREE.Group();
    wg.position.set(x, y, z);
    wg.rotation.y = rotY;

    const glass = new THREE.Mesh(track(new THREE.PlaneGeometry(1.5, 1.7)), matWindow);
    glass.position.z = 0.02;
    wg.add(glass);

    // Dark frame bars
    const frameGeoH = track(new THREE.BoxGeometry(1.66, 0.12, 0.1));
    const frameGeoV = track(new THREE.BoxGeometry(0.12, 1.86, 0.1));
    const topF = new THREE.Mesh(frameGeoH, matDarkWood);
    topF.position.set(0, 0.88, 0.04);
    const botF = new THREE.Mesh(frameGeoH, matDarkWood);
    botF.position.set(0, -0.88, 0.04);
    const leftF = new THREE.Mesh(frameGeoV, matDarkWood);
    leftF.position.set(-0.78, 0, 0.04);
    const rightF = new THREE.Mesh(frameGeoV, matDarkWood);
    rightF.position.set(0.78, 0, 0.04);
    wg.add(topF, botF, leftF, rightF);

    // Diagonal wooden planks nailed across window
    const plankGeo = track(new THREE.BoxGeometry(1.78, 0.18, 0.05));
    const p1 = new THREE.Mesh(plankGeo, matDarkWood);
    p1.position.set(0, 0.28, 0.09);
    p1.rotation.z = 0.14;
    const p2 = new THREE.Mesh(plankGeo, matDarkWood);
    p2.position.set(0, -0.24, 0.09);
    p2.rotation.z = -0.18;
    wg.add(p1, p2);

    group.add(wg);
  };

  // Helper: framed vintage sepia painting
  const addPainting = (x: number, y: number, z: number, rotY: number) => {
    const pg = new THREE.Group();
    pg.position.set(x, y, z);
    pg.rotation.y = rotY;
    const back = new THREE.Mesh(track(new THREE.BoxGeometry(0.92, 1.22, 0.05)), matDarkWood);
    const art = new THREE.Mesh(track(new THREE.PlaneGeometry(0.76, 1.06)), matPortrait);
    art.position.z = 0.03;
    pg.add(back, art);
    group.add(pg);
  };

  // ── OUTER SHELL (20m wide x 16m deep, 2 floors) ────────────────────────────
  // Ground floor slabs (distinct rooms)
  addBox(7.0, 0.2, 16.0, 0, -0.1, 0, matFloorWood, false); // Central hall & landing base
  addBox(6.6, 0.2, 9.0, -6.7, -0.1, 3.5, matTileKitchen, false); // Kitchen floor
  addBox(6.6, 0.2, 7.0, -6.7, -0.1, -4.5, matTileBath, false); // Bathroom floor
  addBox(6.6, 0.2, 16.0, 6.7, -0.1, 0, matFloorWood, false); // Parlor + Pantry

  // Upper Floor Slab (Floor 2, y=3.3) with central stairwell cutout (x:-1.35..1.35, z:-2.25..2.5)
  addBox(6.6, 0.18, 16.0, -6.7, FLOOR2_Y - 0.09, 0, matFloorWood, false); // West bedroom + hall
  addBox(6.6, 0.18, 16.0, 6.7, FLOOR2_Y - 0.09, 0, matFloorWood, false);  // East bedroom + hall
  addBox(7.0, 0.18, 5.75, 0, FLOOR2_Y - 0.09, -5.125, matFloorWood, false); // North back landing (z:-8..-2.25)
  addBox(7.0, 0.18, 5.5, 0, FLOOR2_Y - 0.09, 5.25, matFloorWood, false);    // South front landing (z:2.5..8)
  addBox(2.15, 0.18, 4.75, -2.425, FLOOR2_Y - 0.09, 0.125, matFloorWood, false); // West stairwell bridge
  addBox(2.15, 0.18, 4.75, 2.425, FLOOR2_Y - 0.09, 0.125, matFloorWood, false);  // East stairwell bridge

  // Top Ceiling (y = 6.35)
  addBox(20.4, 0.2, 16.4, 0, CEIL2_Y + 0.1, 0, matCeiling, false);

  // Outer Perimeter Walls (full height)
  const fullH = CEIL2_Y;
  const midY = fullH / 2;
  addBox(20.4, fullH, 0.35, 0, midY, -8.0, matWallSepia); // North back wall
  addBox(20.4, fullH, 0.35, 0, midY, 8.0, matWallSepia);  // South front wall
  addBox(0.35, fullH, 16.4, -10.0, midY, 0, matWallSepia); // West outer wall
  addBox(0.35, fullH, 16.4, 10.0, midY, 0, matWallGreen);  // East outer wall

  // Windows with cold moonlight
  addWindow(-9.8, 4.9, 1.5, Math.PI / 2);  // Starting Bedroom moonlit window
  addWindow(-9.8, 1.8, 3.8, Math.PI / 2);  // Kitchen window
  addWindow(9.8, 4.9, 1.5, -Math.PI / 2);  // East Bedroom window
  addWindow(9.8, 1.8, 4.5, -Math.PI / 2);  // Parlor window
  addWindow(0, 4.9, 7.8, Math.PI);         // Upper front hall window overlooking yard
  addWindow(-6.7, 1.8, -7.8, 0);           // Bathroom window

  // Subtle moonlight pools entering rooms (5x darker)
  const moonBed = new THREE.SpotLight(0x6d92c4, 0.72, 11, Math.PI / 4.2, 0.7, 1.8);
  moonBed.position.set(-9.5, 5.2, 1.5);
  moonBed.target.position.set(-5.0, 3.3, 1.5);
  group.add(moonBed, moonBed.target);

  const moonEast = new THREE.SpotLight(0x6b8ebf, 0.52, 10, Math.PI / 4.2, 0.75, 1.8);
  moonEast.position.set(9.5, 5.2, 1.5);
  moonEast.target.position.set(5.2, 3.3, 1.5);
  group.add(moonEast, moonEast.target);

  // ── GROUND FLOOR INTERIOR WALLS (y: 0..3.2) ────────────────────────────────
  const h1 = CEIL1_Y;
  const y1 = h1 / 2;

  // West divider (x = -3.5): doorways at z=3.4..5.2 (Kitchen) & z=-5.5..-3.7 (Bathroom)
  addBox(0.28, h1, 2.8, -3.5, y1, 6.6, matWallSepia);   // z: 5.2..8
  addBox(0.28, h1, 7.1, -3.5, y1, -0.15, matWallSepia); // z: -3.7..3.4
  addBox(0.28, h1, 2.5, -3.5, y1, -6.75, matWallSepia); // z: -8..-5.5

  // East divider (x = 3.5): doorways at z=3.4..5.2 (Parlor) & z=-5.5..-3.7 (Pantry)
  addBox(0.28, h1, 2.8, 3.5, y1, 6.6, matWallGreen);
  addBox(0.28, h1, 7.1, 3.5, y1, -0.15, matWallGreen);
  addBox(0.28, h1, 2.5, 3.5, y1, -6.75, matWallGreen);

  // Cross wall separating Kitchen / Bathroom (x:-10..-3.5, z:-1.0) with door x:-7.6..-5.8
  addBox(2.4, h1, 0.28, -8.8, y1, -1.0, matWallSepia);
  addBox(2.3, h1, 0.28, -4.65, y1, -1.0, matWallSepia);

  // Cross wall separating Parlor / Pantry (x:3.5..10, z:-1.0) with door x:5.8..7.6
  addBox(2.3, h1, 0.28, 4.65, y1, -1.0, matWallGreen);
  addBox(2.4, h1, 0.28, 8.8, y1, -1.0, matWallGreen);

  // ── UPPER FLOOR INTERIOR WALLS (y: 3.3..6.35) ──────────────────────────────
  const h2 = CEIL2_Y - FLOOR2_Y;
  const y2 = FLOOR2_Y + h2 / 2;

  // West Bedroom wall (x = -3.5): doorway into landing at z=3.2..5.0
  addBox(0.28, h2, 3.0, -3.5, y2, 6.5, matWallSepia);   // z: 5..8
  addBox(0.28, h2, 7.2, -3.5, y2, -0.4, matWallSepia);  // z: -4..3.2 (open back hall z:-8..-4)

  // East Bedroom wall (x = 3.5): doorway into landing at z=3.2..5.0
  addBox(0.28, h2, 3.0, 3.5, y2, 6.5, matWallGreen);
  addBox(0.28, h2, 7.2, 3.5, y2, -0.4, matWallGreen);

  // Back wall closing Bedrooms slightly (z=-4) with generous archway x:-7.6..-5.8 and x:5.8..7.6
  addBox(2.4, h2, 0.28, -8.8, y2, -4.0, matWallSepia);
  addBox(2.3, h2, 0.28, -4.65, y2, -4.0, matWallSepia);
  addBox(2.3, h2, 0.28, 4.65, y2, -4.0, matWallGreen);
  addBox(2.4, h2, 0.28, 8.8, y2, -4.0, matWallGreen);

  // Guardrails around Upper Stairwell opening (leaving north stair exit open at z=-2.2)
  addBox(0.14, 1.0, 4.8, -1.35, FLOOR2_Y + 0.5, 0.15, matDarkWood); // West rail
  addBox(0.14, 1.0, 4.8, 1.35, FLOOR2_Y + 0.5, 0.15, matDarkWood);  // East rail
  addBox(2.8, 1.0, 0.14, 0, FLOOR2_Y + 0.5, 2.5, matDarkWood);      // South rail

  // ── CENTRAL STAIRCASE (14 Wooden Steps from y=0 to y=3.3) ──────────────────
  const steps = 14;
  const stepDepth = (STAIR_BOTTOM_Z - STAIR_TOP_Z) / steps;
  const stepHeight = FLOOR2_Y / steps;
  for (let i = 0; i < steps; i++) {
    const sy = (i + 0.5) * stepHeight;
    const sz = STAIR_BOTTOM_Z - (i + 0.5) * stepDepth;
    addBox(2.5, stepHeight, stepDepth + 0.04, 0, sy, sz, matDarkWood, false, false);
  }
  // Angled side stringers / handrails along stairs
  for (const side of [-1, 1]) {
    const postBot = new THREE.Mesh(track(new THREE.BoxGeometry(0.14, 1.05, 0.14)), matDarkWood);
    postBot.position.set(side * 1.25, 0.52, STAIR_BOTTOM_Z);
    group.add(postBot);
    const railLen = Math.hypot(STAIR_BOTTOM_Z - STAIR_TOP_Z, FLOOR2_Y);
    const rail = new THREE.Mesh(track(new THREE.BoxGeometry(0.1, 0.1, railLen)), matDarkWood);
    rail.position.set(side * 1.25, FLOOR2_Y * 0.5 + 0.92, (STAIR_BOTTOM_Z + STAIR_TOP_Z) * 0.5);
    rail.rotation.x = Math.atan2(FLOOR2_Y, STAIR_BOTTOM_Z - STAIR_TOP_Z);
    group.add(rail);
  }

  // ── FRONT EXIT DOOR (Iconic Granny-locked wooden front door) ───────────────
  const exitDoorPos = new THREE.Vector3(0, 1.2, 7.62);
  addBox(1.5, 2.45, 0.16, 0, 1.22, 7.78, matDoor, false);
  addBox(0.14, 2.55, 0.24, -0.82, 1.27, 7.78, matDarkWood, false);
  addBox(0.14, 2.55, 0.24, 0.82, 1.27, 7.78, matDarkWood, false);
  addBox(1.78, 0.16, 0.24, 0, 2.52, 7.78, matDarkWood, false);

  // Heavy wooden lock bars & red padlock visible across the front door
  const bar1 = addBox(1.62, 0.16, 0.08, 0, 1.55, 7.66, matDarkWood, false);
  const bar2 = addBox(1.62, 0.16, 0.08, 0, 0.92, 7.66, matDarkWood, false);
  bar1.rotation.z = 0.08;
  bar2.rotation.z = -0.07;

  const frontDoorPadlock = new THREE.Mesh(track(new THREE.BoxGeometry(0.24, 0.3, 0.12)), matPadlockRed);
  frontDoorPadlock.position.set(0.45, 1.22, 7.62);
  group.add(frontDoorPadlock);

  const exitSignGlow = new THREE.PointLight(0xa82828, 0.28, 4.0, 2.2);
  exitSignGlow.position.set(0, 2.25, 7.1);
  group.add(exitSignGlow);

  // Hallway crimson runner rug
  const hallRug = new THREE.Mesh(track(new THREE.PlaneGeometry(1.7, 4.9)), matRug);
  hallRug.rotation.x = -Math.PI / 2;
  hallRug.position.set(0, 0.02, 5.15);
  hallRug.receiveShadow = true;
  group.add(hallRug);

  // ── GRANDFATHER CLOCK (beside front stairs) ────────────────────────────────
  const clockG = new THREE.Group();
  clockG.position.set(-2.95, 0, 2.6);
  const cBody = new THREE.Mesh(track(new THREE.BoxGeometry(0.58, 2.15, 0.42)), matDarkWood);
  cBody.position.y = 1.075;
  const cFace = new THREE.Mesh(track(new THREE.CircleGeometry(0.19, 16)), matPorcelain);
  cFace.position.set(0, 1.72, 0.22);
  const clockPendulum = new THREE.Mesh(track(new THREE.CylinderGeometry(0.06, 0.06, 0.04, 12)), matBrass);
  clockPendulum.rotation.x = Math.PI / 2;
  clockPendulum.position.set(0, 0.88, 0.22);
  clockG.add(cBody, cFace, clockPendulum);
  group.add(clockG);
  colliders.push({ minX: -3.25, maxX: -2.65, minZ: 2.38, maxZ: 2.82, minY: 0, maxY: 2.2 });

  // ── GROUND FLOOR FURNITURE ─────────────────────────────────────────────────
  // KITCHEN (west front)
  addBox(1.0, 0.9, 5.2, -9.3, 0.45, 3.6, matDarkWood); // Countertop
  addBox(0.95, 0.92, 1.0, -9.3, 0.46, 0.6, matIron);    // Cast-iron stove
  addBox(2.2, 0.08, 1.2, -6.5, 0.78, 3.6, matDarkWood); // Dining table top
  addBox(0.12, 0.78, 0.12, -7.4, 0.39, 3.1, matDarkWood, false);
  addBox(0.12, 0.78, 0.12, -5.6, 0.39, 3.1, matDarkWood, false);
  addBox(0.12, 0.78, 0.12, -7.4, 0.39, 4.1, matDarkWood, false);
  addBox(0.12, 0.78, 0.12, -5.6, 0.39, 4.1, matDarkWood, false);
  // Overturned kitchen chair
  const chair = new THREE.Group();
  chair.position.set(-5.6, 0.24, 5.0);
  chair.rotation.z = Math.PI * 0.46;
  chair.rotation.y = 0.5;
  const chSeat = new THREE.Mesh(track(new THREE.BoxGeometry(0.45, 0.06, 0.45)), matDarkWood);
  const chBack = new THREE.Mesh(track(new THREE.BoxGeometry(0.45, 0.52, 0.06)), matDarkWood);
  chBack.position.set(0, 0.26, -0.2);
  chair.add(chSeat, chBack);
  group.add(chair);

  // PARLOR / FIREPLACE ROOM (east front)
  addBox(0.75, 1.85, 2.2, 9.45, 0.925, 3.5, matBrick); // Brick fireplace hearth
  addBox(0.9, 0.12, 2.5, 9.4, 1.9, 3.5, matDarkWood);  // Mantel shelf
  const fireBox = new THREE.Mesh(track(new THREE.BoxGeometry(0.4, 0.75, 1.1)), matIron);
  fireBox.position.set(9.15, 0.42, 3.5);
  group.add(fireBox);
  // Dying ember glow inside fireplace (5x darker)
  const emberLight = new THREE.PointLight(0xd1521f, 0.38, 5.0, 2.2);
  emberLight.position.set(8.6, 0.55, 3.5);
  group.add(emberLight);
  // Sideboard & dusty armchair
  addBox(0.65, 0.95, 2.2, 6.7, 0.475, 7.45, matDarkWood);
  addBox(0.95, 0.52, 0.95, 6.8, 0.26, 2.1, matFabricBed);
  addBox(0.95, 1.1, 0.22, 6.8, 0.65, 1.68, matFabricBed);
  // Parlor rug & painting
  const pRug = new THREE.Mesh(track(new THREE.PlaneGeometry(3.2, 2.6)), matRug);
  pRug.rotation.x = -Math.PI / 2;
  pRug.position.set(6.8, 0.02, 3.5);
  group.add(pRug);
  addPainting(9.78, 2.45, 3.5, -Math.PI / 2);
  addPainting(3.68, 1.75, 6.2, Math.PI / 2);

  // BATHROOM (west back)
  addBox(1.85, 0.68, 0.92, -8.5, 0.34, -6.9, matPorcelain); // Clawfoot bathtub
  addBox(0.75, 0.85, 0.55, -5.0, 0.425, -7.45, matPorcelain); // Rusty sink pedestal
  addBox(0.6, 0.8, 0.08, -5.0, 1.55, -7.75, matIron, false); // Mirror frame

  // PANTRY / STORAGE (east back)
  addBox(0.55, 2.2, 2.8, 9.45, 1.1, -4.5, matDarkWood); // Shelving unit
  addBox(0.9, 0.85, 0.9, 5.2, 0.425, -6.9, matDarkWood); // Dusty crate 1
  addBox(0.75, 0.65, 0.75, 6.15, 0.325, -7.0, matRust); // Rusty box

  // ── UPPER FLOOR FURNITURE ──────────────────────────────────────────────────
  // STARTING BEDROOM (west upper — iconic Granny spawn room!)
  addBox(2.25, 0.5, 1.35, -8.65, FLOOR2_Y + 0.38, 4.9, matFabricBed); // Mattress
  addBox(2.35, 0.14, 1.45, -8.65, FLOOR2_Y + 0.25, 4.9, matIron);     // Bed frame
  addBox(0.1, 1.05, 1.45, -9.75, FLOOR2_Y + 0.52, 4.9, matIron);      // Headboard
  addBox(0.1, 0.78, 1.45, -7.52, FLOOR2_Y + 0.39, 4.9, matIron);      // Footboard
  const pillow = new THREE.Mesh(track(new THREE.BoxGeometry(0.45, 0.14, 0.85)), matPillow);
  pillow.position.set(-9.35, FLOOR2_Y + 0.68, 4.9);
  group.add(pillow);
  // Nightstand & tall wardrobe
  addBox(0.65, 0.65, 0.65, -9.35, FLOOR2_Y + 0.325, 3.6, matDarkWood);
  addBox(0.75, 2.25, 1.5, -9.35, FLOOR2_Y + 1.125, -1.6, matDarkWood);
  addPainting(-3.68, FLOOR2_Y + 1.7, 1.0, Math.PI / 2);

  // EAST BEDROOM / NURSERY (east upper)
  // Animated self-swaying Rocking Chair
  const rockingChair = new THREE.Group();
  rockingChair.position.set(7.4, FLOOR2_Y, 1.2);
  rockingChair.rotation.y = -2.25;
  const rcSeat = new THREE.Mesh(track(new THREE.BoxGeometry(0.62, 0.08, 0.62)), matDarkWood);
  rcSeat.position.y = 0.45;
  const rcBack = new THREE.Mesh(track(new THREE.BoxGeometry(0.62, 0.78, 0.08)), matDarkWood);
  rcBack.position.set(0, 0.84, -0.27);
  const rcRockL = new THREE.Mesh(track(new THREE.BoxGeometry(0.06, 0.08, 0.92)), matDarkWood);
  rcRockL.position.set(-0.28, 0.04, 0);
  const rcRockR = new THREE.Mesh(track(new THREE.BoxGeometry(0.06, 0.08, 0.92)), matDarkWood);
  rcRockR.position.set(0.28, 0.04, 0);
  rockingChair.add(rcSeat, rcBack, rcRockL, rcRockR);
  group.add(rockingChair);
  colliders.push({ minX: 7.0, maxX: 7.8, minZ: 0.8, maxZ: 1.6, minY: FLOOR2_Y, maxY: FLOOR2_Y + 1.3 });

  // Desk & Wardrobe
  addBox(1.6, 0.78, 0.75, 8.6, FLOOR2_Y + 0.39, 6.9, matDarkWood);
  addBox(0.75, 2.25, 1.4, 9.35, FLOOR2_Y + 1.125, -1.5, matDarkWood);
  const eastRug = new THREE.Mesh(track(new THREE.PlaneGeometry(3.0, 2.6)), matRug);
  eastRug.rotation.x = -Math.PI / 2;
  eastRug.position.set(6.8, FLOOR2_Y + 0.02, 2.4);
  group.add(eastRug);

  // ── HANGING FLICKERING BULBS (5x darker oppressive gloom) ──────────────────
  addHangingLamp(0, CEIL1_Y, 4.6, 0xffc680, 0.72, 9, 0.2);           // Foyer
  addHangingLamp(-6.8, CEIL1_Y, 3.5, 0xffd296, 0.62, 8.5, 1.4);      // Kitchen
  addHangingLamp(6.8, CEIL1_Y, 3.5, 0xffbc78, 0.54, 8.5, 2.8);       // Parlor
  addHangingLamp(-6.7, CEIL1_Y, -4.6, 0x9fc4c2, 0.52, 8, 4.1);       // Bathroom (cold tint)
  addHangingLamp(6.8, CEIL1_Y, -4.6, 0xe8b57c, 0.44, 7.5, 5.2);      // Pantry
  addHangingLamp(0, CEIL2_Y, 4.6, 0xffc88a, 0.58, 9, 0.9);           // Upper Landing
  addHangingLamp(-6.6, CEIL2_Y, 2.2, 0xd8b48a, 0.48, 8.5, 2.2);      // Spawn Bedroom
  addHangingLamp(6.8, CEIL2_Y, 2.8, 0xdab082, 0.52, 8.5, 3.5);       // East Bedroom

  // Keys intentionally removed
  const keys: KeyEntity[] = [];

  // Smooth ground height query (handles Ground Floor, Upper Floor & central Staircase!)
  const getFloorHeight = (x: number, z: number, currentY: number): number => {
    // Check if inside staircase X/Z corridor
    if (x >= STAIR_MIN_X - 0.15 && x <= STAIR_MAX_X + 0.15 && z <= STAIR_BOTTOM_Z + 0.2 && z >= STAIR_TOP_Z - 0.2) {
      const t = THREE.MathUtils.clamp((STAIR_BOTTOM_Z - z) / (STAIR_BOTTOM_Z - STAIR_TOP_Z), 0, 1);
      return t * FLOOR2_Y;
    }
    return currentY > FLOOR2_Y * 0.55 ? FLOOR2_Y : 0;
  };

  // Patrol waypoints spanning both floors seamlessly via the central staircase
  const patrolPoints = [
    new THREE.Vector3(0, 0, 4.8),
    new THREE.Vector3(-6.2, 0, 4.6),
    new THREE.Vector3(-6.2, 0, -4.4),
    new THREE.Vector3(0, 0, -5.0),
    new THREE.Vector3(6.2, 0, -4.4),
    new THREE.Vector3(6.2, 0, 4.6),
    new THREE.Vector3(0, 0, 2.2),
    new THREE.Vector3(0, FLOOR2_Y, -2.5),
    new THREE.Vector3(0, FLOOR2_Y, -5.6),
    new THREE.Vector3(6.0, FLOOR2_Y, 4.0),
    new THREE.Vector3(-6.0, FLOOR2_Y, 3.8),
    new THREE.Vector3(0, FLOOR2_Y, 4.5),
  ];

  return {
    group,
    colliders,
    keys,
    flickerBulbs,
    rockingChair,
    frontDoorLockBars: [bar1, bar2],
    frontDoorPadlock,
    exitDoorPos,
    clockPendulum,
    playerSpawn: { x: -6.4, y: FLOOR2_Y, z: 4.5, yaw: -Math.PI * 0.5 },
    entitySpawn: { x: 6.4, y: 0, z: 3.6 },
    patrolPoints,
    getFloorHeight,
    dispose: () => {
      disposables.forEach((d) => d.dispose());
    },
  };
}
