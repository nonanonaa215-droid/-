import * as THREE from 'three';
import { Soldier, SoldierClass, Team, Objective, Weapon, ParticleEffect, KillFeedEntry, AIState } from './types';
import { 
  initAudioContext, 
  playWeaponSound, 
  playExplosionSound, 
  playReviveSound, 
  playMedicBark, 
  playGrenadeThreatSound 
} from './audioSynth';

// Constants
export const MAP_SIZE = 320;
const TRENCH_DEPTH = 3.0;
const BULLET_SPEED = 280; // units/sec
const GRAVITY = 12.0;

// Keep track of engine state
let scene: THREE.Scene;
let camera: THREE.PerspectiveCamera;
let renderer: THREE.WebGLRenderer;
let active = false;

// Entities
export let players: Soldier[] = [];
export let objectives: Objective[] = [];
export let bullets: {
  id: string;
  x: number; y: number; z: number;
  vx: number; vy: number; vz: number;
  ownerId: string;
  team: Team;
  weaponType: string;
  damage: number;
  gravityY: number;
}[] = [];

export let grenades: {
  id: string;
  x: number; y: number; z: number;
  vx: number; vy: number; vz: number;
  ownerId: string;
  team: Team;
  timer: number;
}[] = [];

export let medkits: { x: number; z: number; team: Team; life: number }[] = [];
export let ammokits: { x: number; z: number; team: Team; life: number }[] = [];

export let particles: ParticleEffect[] = [];
export let killFeed: KillFeedEntry[] = [];

// Three.js Objects mapping
let soldierMeshes: { [id: string]: THREE.Group } = {};
let objectiveMeshes: { [id: string]: THREE.Group } = {};
let bulletLineMeshes: THREE.LineSegments;
let itemMarkerMeshes: THREE.Group[] = [];
let rainMesh: THREE.Points;
let rainPositions: Float32Array;

// Mobile touch input states
let mobileJoystickAngle: number | null = null;
let mobileJoystickStrength = 0;

// Textures cache generated programmatically (Zero external assets needed!)
let textures: { [name: string]: THREE.Texture } = {};

// Game callbacks
let onUpdateHUD: (data: {
  player: Soldier;
  soldiers: Soldier[];
  objectives: Objective[];
  killFeed: KillFeedEntry[];
  isAds?: boolean;
  fps?: number;
}) => void;

// Controls & Camera states
export const keysPressed: { [key: string]: boolean } = {};
let mouseLook = { x: 0, y: 0 };
let isAds = false;
let reloadTimer = 0;
let reloadState: 'none' | 'lowering' | 'inserting' | 'raising' = 'none';
let activeReloadDuration = 0;
let activeReloadWep: Weapon | null = null;

let lastShotTime = 0;
let lastGrenadeTime = 0;
let playerHeightOffset = 1.8; // Stand tall
let targetFov = 70;
let targetRotationY = 0;
let targetRotationX = 0;

// Jump & vertical physics variables
let playerY = 0;
let playerVelocityY = 0;
let isSprintingState = false;

// Names generators for realistic WWI immersion (Allies = Commonwealth / French, Enemies = German Empire)
const ALLY_NAMES = [
  "Cpl. Miller", "Sgt. O'Connor", "Pvt. Higgins", "Pvt. Dubois", 
  "Lt. Sterling", "Pvt. Murphy", "Cpl. Jenkins", "Sgt. Chasseur", 
  "Pvt. Thompson", "Pvt. Beckett"
];
const ENEMY_NAMES = [
  "Gefr. Müller", "Feldw. Schmidt", "Schtz. Weber", "Schtz. Wagner", 
  "Sgt. Fischer", "Pvt. Krieger", "Pvt. Schultz", "Cpl. Beck", 
  "Pvt. Richter", "Pvt. Hoffmann"
];

// Obstacle / Buildings bounding caches
interface CollidableObj {
  type: 'sandbag' | 'building' | 'bunker' | 'tree' | 'trench_wall' | 'house_wall';
  x: number;
  z: number;
  r: number;
  w?: number; // for box-like
  d?: number;
  height: number;
}
let obstacles: CollidableObj[] = [];

// Helper to check ground floor elevation (e.g. standard=0, trench=-3.0, enterable house level 2=2.5)
export function getFloorHeight(x: number, z: number, currentY?: number): number {
  // Check if inside trenches
  const trenchPaths = [
    { x: -30, z: 10, w: 60, d: 4, len: 65 },
    { x: 25, z: -10, w: 5, d: 50, len: 45 },
    { x: -5, z: 25, w: 5, d: 40, len: 35 },
  ];
  for (const tr of trenchPaths) {
    const rx = Math.abs(x - tr.x);
    const rz = Math.abs(z - tr.z);
    if (rx < tr.w / 2 + 1.5 && rz < tr.len / 2 + 1.5) {
      return -TRENCH_DEPTH; // Step down in trenches
    }
  }

  const checkY = currentY !== undefined ? currentY : playerY;

  // Check if inside House A (Water Mill Ruins) second floor bounds
  const hA = { x: -110, z: -50, w: 16, d: 16 };
  if (Math.abs(x - hA.x) < hA.w / 2 && Math.abs(z - hA.z) < hA.d / 2) {
    // If player is elevated or jumping high, land on second floor
    if (checkY >= 1.4) {
      return 2.5; // second floor deck
    }
    return 0.1; // ground wooden floor
  }

  // Check if inside House C (Command Farm House) second floor bounds
  const hC = { x: 110, z: -40, w: 18, d: 14 };
  if (Math.abs(x - hC.x) < hC.w / 2 && Math.abs(z - hC.z) < hC.d / 2) {
    if (checkY >= 1.4) {
      return 2.5;
    }
    return 0.1;
  }

  return 0.0; // Mud floor
}

// First-person weapons visual mesh system
let fpsHandsGroup: THREE.Group;
let fpsMuzzleFlash: THREE.Mesh;
let fpsFlashLight: THREE.PointLight;
let muzzleFlashTimer = 0;
let weaponBobTime = 0;
let weaponRecoilZ = 0;
let weaponRecoilPitch = 0;

// Helper to generate a procedural canvas texture
function createProceduralTexture(name: string, type: 'mud' | 'wood' | 'sandbag' | 'metal' | 'concrete' | 'grass' | 'brick') {
  if (textures[name]) return textures[name];

  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;

  if (type === 'mud') {
    ctx.fillStyle = '#6d5a47'; // Lighter, high-contrast rich muddy base
    ctx.fillRect(0, 0, 128, 128);
    for (let i = 0; i < 350; i++) {
      ctx.fillStyle = Math.random() > 0.65 ? '#8e7965' : Math.random() > 0.35 ? '#4e3e30' : '#574636'; 
      ctx.fillRect(Math.random() * 128, Math.random() * 128, 3 + Math.random() * 5, 3 + Math.random() * 5);
    }
    // Add organic battlefield moss and dry weeds patches for extra color and visibility contrast
    for (let i = 0; i < 45; i++) {
      ctx.fillStyle = Math.random() > 0.5 ? '#555a30' : '#3d4025'; 
      ctx.beginPath();
      ctx.arc(Math.random() * 128, Math.random() * 128, 2 + Math.random() * 5, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (type === 'brick') {
    ctx.fillStyle = '#7a4a35';
    ctx.fillRect(0, 0, 128, 128);
    // Draw brick tiles
    ctx.fillStyle = '#5c3321';
    for (let r = 0; r < 128; r += 16) {
      ctx.fillRect(0, r, 128, 2); // mortar line
      const offset = (r % 32 === 0) ? 16 : 0;
      for (let c = offset; c < 128 + 32; c += 32) {
        ctx.fillRect(c, r, 2, 16); // vertical joints
      }
    }
  } else if (type === 'wood') {
    ctx.fillStyle = '#51361c';
    ctx.fillRect(0, 0, 128, 128);
    ctx.fillStyle = '#3a2511';
    for (let i = 0; i < 8; i++) {
      ctx.fillRect(i * 16, 0, 3, 128);
    }
    for (let i = 0; i < 200; i++) {
      ctx.fillStyle = '#26170a';
      ctx.fillRect(Math.random() * 128, Math.random() * 128, 1 + Math.random() * 12, 1);
    }
  } else if (type === 'sandbag') {
    ctx.fillStyle = '#837766';
    ctx.fillRect(0, 0, 128, 128);
    ctx.strokeStyle = '#63594b';
    ctx.lineWidth = 1;
    for (let i = 0; i < 128; i += 8) {
      ctx.beginPath();
      ctx.moveTo(i, 0); ctx.lineTo(i, 128);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, i); ctx.lineTo(128, i);
      ctx.stroke();
    }
  } else if (type === 'concrete') {
    ctx.fillStyle = '#4c5052';
    ctx.fillRect(0, 0, 128, 128);
    for (let i = 0; i < 300; i++) {
      ctx.fillStyle = Math.random() > 0.5 ? '#2c2e2f' : '#686a6c';
      ctx.fillRect(Math.random() * 128, Math.random() * 128, 1 + Math.random() * 3, 1 + Math.random() * 3);
    }
  } else if (type === 'metal') {
    ctx.fillStyle = '#3c4042';
    ctx.fillRect(0, 0, 128, 128);
    for (let i = 0; i < 40; i++) {
      ctx.fillStyle = 'rgba(110, 48, 8, 0.45)'; // Rust patches
      ctx.beginPath();
      ctx.arc(Math.random() * 128, Math.random() * 128, 3 + Math.random() * 7, 0, Math.PI * 2);
      ctx.fill();
    }
  } else {
    ctx.fillStyle = '#3e3d2c';
    ctx.fillRect(0, 0, 128, 128);
    for (let i = 0; i < 100; i++) {
      ctx.fillStyle = '#27291a';
      ctx.fillRect(Math.random() * 128, Math.random() * 128, 2 + Math.random() * 5, 2 + Math.random() * 5);
    }
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(4, 4);
  textures[name] = texture;
  return texture;
}

// Map Layout Setup - Building true 2-Story Enterable houses, support posts, heavy detailed bunkers, dense forests
function setupBattlefieldMap() {
  obstacles = [];

  // 1. Objectives Config
  objectives = [
    {
      id: 'A',
      name: 'Objective A: Water Mill',
      description: 'Two-story enterable brick structure with tactical windows.',
      x: -110,
      z: -40,
      radius: 18,
      controllingTeam: 'Neutral',
      captureProgress: 0,
      alliesCount: 0,
      enemiesCount: 0,
    },
    {
      id: 'B',
      name: 'Objective B: Sector Trenches',
      description: 'Deep muddy central frontline, high in trench cover and bridges.',
      x: 0,
      z: 10,
      radius: 22,
      controllingTeam: 'Neutral',
      captureProgress: 0,
      alliesCount: 0,
      enemiesCount: 0,
    },
    {
      id: 'C',
      name: 'Objective C: Kaiser Hill',
      description: 'Heavy concrete command bunker next to farmhouse ruin.',
      x: 110,
      z: -40,
      radius: 18,
      controllingTeam: 'Neutral',
      captureProgress: 0,
      alliesCount: 0,
      enemiesCount: 0,
    },
  ];

  // Muddy Ground plane
  const mudTex = createProceduralTexture('mud_floor', 'mud');
  mudTex.repeat.set(64, 64); // Cleaner, visible contrast detail grid
  const floorGeo = new THREE.PlaneGeometry(MAP_SIZE * 1.6, MAP_SIZE * 1.6);
  const floorMat = new THREE.MeshStandardMaterial({
    map: mudTex,
    roughness: 0.9,
    metalness: 0.05,
    side: THREE.DoubleSide, // Always render from both sides
    color: 0x826c54 // Strong warm earth tone fallback so it is never dark or invisible
  });
  const floorMesh = new THREE.Mesh(floorGeo, floorMat);
  floorMesh.rotation.x = -Math.PI / 2;
  floorMesh.position.y = 0;
  floorMesh.receiveShadow = true;
  floorMesh.name = "floor";
  scene.add(floorMesh);

  // Gentle Undulating Sandbanks / Hills
  const hillMaterial = new THREE.MeshStandardMaterial({ map: mudTex, roughness: 0.95 });
  const hillPositions = [
    { x: -60, z: -90, rx: 35, rz: 35, h: 6 },
    { x: 50, z: -110, rx: 40, rz: 40, h: 8 },
    { x: -130, z: 120, rx: 45, rz: 45, h: 10 },
    { x: 130, z: 110, rx: 40, rz: 40, h: 9 },
  ];
  hillPositions.forEach((hp) => {
    const hillGeo = new THREE.SphereGeometry(hp.rx, 16, 16);
    hillGeo.scale(1, hp.h / hp.rx, hp.rz / hp.rx);
    const hillMesh = new THREE.Mesh(hillGeo, hillMaterial);
    hillMesh.position.set(hp.x, 0, hp.z);
    hillMesh.receiveShadow = true;
    scene.add(hillMesh);
  });

  // 2. Add Trenches (Lower walkways)
  const woodTex = createProceduralTexture('trench_wood', 'wood');
  woodTex.repeat.set(1, 3);
  const trenchMaterial = new THREE.MeshStandardMaterial({ map: woodTex, roughness: 0.9 });

  const trenchPaths = [
    { x: -30, z: 10, w: 60, d: 4, len: 65, rot: 0.05 },
    { x: 25, z: -10, w: 5, d: 50, len: 45, rot: -0.08 },
    { x: -5, z: 25, w: 5, d: 40, len: 35, rot: 0.35 },
  ];

  trenchPaths.forEach((tr) => {
    // Left edge protective trench wall
    const wall1Geo = new THREE.BoxGeometry(tr.w + 2, 3.2, 0.4);
    const wall1 = new THREE.Mesh(wall1Geo, trenchMaterial);
    wall1.position.set(tr.x, 1.6, tr.z - 2.0);
    wall1.rotation.y = tr.rot;
    wall1.castShadow = true;
    wall1.receiveShadow = true;
    scene.add(wall1);

    // Right edge protective trench wall
    const wall2 = wall1.clone();
    wall2.position.set(tr.x, 1.6, tr.z + 2.0);
    scene.add(wall2);

    // Planks flooring at the bottom of the trenches
    const bottomPlanksGeo = new THREE.BoxGeometry(tr.w, 0.1, 3.5);
    const planks = new THREE.Mesh(bottomPlanksGeo, trenchMaterial);
    planks.position.set(tr.x, -TRENCH_DEPTH + 0.05, tr.z);
    planks.rotation.y = tr.rot;
    planks.receiveShadow = true;
    scene.add(planks);

    obstacles.push({
      type: 'trench_wall',
      x: tr.x,
      z: tr.z - 2.0,
      r: tr.w / 2,
      w: tr.w,
      d: 0.8,
      height: 3.2
    });
    obstacles.push({
      type: 'trench_wall',
      x: tr.x,
      z: tr.z + 2.0,
      r: tr.w / 2,
      w: tr.w,
      d: 0.8,
      height: 3.2
    });
  });

  // Timber post bridges crossing the central deep trench!
  const bridgePlankGeo = new THREE.BoxGeometry(3.5, 0.3, 8.0);
  const timberBridge = new THREE.Mesh(bridgePlankGeo, trenchMaterial);
  timberBridge.position.set(-15, 0.15, 10);
  timberBridge.castShadow = true;
  timberBridge.receiveShadow = true;
  scene.add(timberBridge);

  // 3. Detailed Double-Story Enterable Houses (Water Mill and Fortress Ruins)
  const brickTex = createProceduralTexture('brick_wall_tex', 'brick');
  brickTex.repeat.set(1.5, 1.5);
  const brickMaterial = new THREE.MeshStandardMaterial({ map: brickTex, roughness: 0.85 });

  // HOUSE A (Objective A - Water Mill House)
  const houseAGroup = new THREE.Group();
  houseAGroup.position.set(-110, 0, -50);
  scene.add(houseAGroup);

  // Wooden Ground and Upper deck
  const houseWoodTex = createProceduralTexture('house_wood', 'wood');
  const woodMaterial = new THREE.MeshStandardMaterial({ map: houseWoodTex, roughness: 0.9 });
  
  const floorAGeo = new THREE.BoxGeometry(16, 0.2, 16);
  const hFloorA = new THREE.Mesh(floorAGeo, woodMaterial);
  hFloorA.position.y = 0.1;
  hFloorA.receiveShadow = true;
  houseAGroup.add(hFloorA);

  const upperAGeo = new THREE.BoxGeometry(16, 0.15, 12); // partial upper deck leaving room for stairs
  const hUpperA = new THREE.Mesh(upperAGeo, woodMaterial);
  hUpperA.position.set(0, 2.5, -2);
  hUpperA.castShadow = true;
  hUpperA.receiveShadow = true;
  houseAGroup.add(hUpperA);

  // Stairs ramp to reach second level
  const stairsAGeo = new THREE.BoxGeometry(4, 0.15, 8.5);
  const hStairsA = new THREE.Mesh(stairsAGeo, woodMaterial);
  hStairsA.rotation.x = 0.33; // ramp slope
  hStairsA.position.set(5.5, 1.25, 3.5);
  hStairsA.castShadow = true;
  hStairsA.receiveShadow = true;
  houseAGroup.add(hStairsA);

  // Perimetral wall block segments (leaving entry doorways and shooting windows)
  // Back Wall (fully bricked)
  const backWallGeo = new THREE.BoxGeometry(16, 5.0, 0.6);
  const backWallA = new THREE.Mesh(backWallGeo, brickMaterial);
  backWallA.position.set(0, 2.5, -8);
  backWallA.castShadow = true;
  backWallA.receiveShadow = true;
  houseAGroup.add(backWallA);

  // Left Wall (has upper window slit)
  const leftWallGeo = new THREE.Group();
  const lwL = new THREE.Mesh(new THREE.BoxGeometry(0.6, 5.0, 6.0), brickMaterial); // left half
  lwL.position.set(-8, 2.5, -5);
  leftWallGeo.add(lwL);
  const lwR = new THREE.Mesh(new THREE.BoxGeometry(0.6, 5.0, 6.0), brickMaterial); // right half
  lwR.position.set(-8, 2.5, 5);
  leftWallGeo.add(lwR);
  const lwLow = new THREE.Mesh(new THREE.BoxGeometry(0.6, 1.2, 4.0), brickMaterial); // low window breast
  lwLow.position.set(-8, 0.6, 0);
  leftWallGeo.add(lwLow);
  const lwHi = new THREE.Mesh(new THREE.BoxGeometry(0.6, 1.5, 4.0), brickMaterial); // window lintel header
  lwHi.position.set(-8, 4.25, 0);
  leftWallGeo.add(lwHi);
  houseAGroup.add(leftWallGeo);

  // Front Wall (with wide open doorway on first floor, shooting window on second floor)
  const frontWallGeo = new THREE.Group();
  const fwL = new THREE.Mesh(new THREE.BoxGeometry(5.0, 5.0, 0.6), brickMaterial); // left chunk
  fwL.position.set(-5.5, 2.5, 8);
  frontWallGeo.add(fwL);
  const fwR = new THREE.Mesh(new THREE.BoxGeometry(5.0, 5.0, 0.6), brickMaterial); // right chunk
  fwR.position.set(5.5, 2.5, 8);
  frontWallGeo.add(fwR);
  // lintel header
  const fwHi = new THREE.Mesh(new THREE.BoxGeometry(6.0, 1.8, 0.6), brickMaterial);
  fwHi.position.set(0, 4.1, 8);
  frontWallGeo.add(fwHi);
  houseAGroup.add(frontWallGeo);

  // Water Wheel rotating visual ornament
  const wheelGroup = new THREE.Group();
  wheelGroup.position.set(-8.8, 1.8, 0);
  wheelGroup.rotation.y = Math.PI / 2;
  const wheelHub = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 0.6, 8), woodMaterial);
  wheelHub.rotation.x = Math.PI / 2;
  wheelGroup.add(wheelHub);
  // Blades
  for (let r = 0; r < 8; r++) {
    const bladeGeo = new THREE.BoxGeometry(4.2, 0.15, 0.8);
    const blade = new THREE.Mesh(bladeGeo, woodMaterial);
    blade.position.x = Math.cos(r * Math.PI / 4) * 2.1;
    blade.position.y = Math.sin(r * Math.PI / 4) * 2.1;
    blade.rotation.z = r * Math.PI / 4;
    wheelGroup.add(blade);
  }
  wheelGroup.name = "water_wheel";
  houseAGroup.add(wheelGroup);

  // Add House A obstacles for precise player bounding box collisions
  obstacles.push({ type: 'house_wall', x: -110, z: -58, r: 8, w: 16, d: 1.2, height: 5.0 });
  obstacles.push({ type: 'house_wall', x: -118, z: -50, r: 8, w: 1.2, d: 16, height: 5.0 });
  obstacles.push({ type: 'house_wall', x: -115.5, z: -42, r: 3, w: 5.0, d: 1.2, height: 5.0 });
  obstacles.push({ type: 'house_wall', x: -104.5, z: -42, r: 3, w: 5.0, d: 1.2, height: 5.0 });

  // 4. Sturdy Heavy Concrete Bunker (Objective C - Kaiser Hill)
  const concreteTex = createProceduralTexture('bunker_con', 'concrete');
  concreteTex.repeat.set(2, 2);
  const concreteMat = new THREE.MeshStandardMaterial({ map: concreteTex, roughness: 0.9, metalness: 0.1 });

  const bunkerGroup = new THREE.Group();
  bunkerGroup.position.set(110, 0, -40);
  scene.add(bunkerGroup);

  // Heavy support floor
  const bunkFloor = new THREE.Mesh(new THREE.BoxGeometry(22, 0.3, 16), concreteMat);
  bunkFloor.position.y = 0.15;
  bunkFloor.receiveShadow = true;
  bunkerGroup.add(bunkFloor);

  // Outer bunker walls
  const wallBunkBack = new THREE.Mesh(new THREE.BoxGeometry(22, 4.5, 1.8), concreteMat);
  wallBunkBack.position.set(0, 2.25, -7.1);
  wallBunkBack.castShadow = true;
  wallBunkBack.receiveShadow = true;
  bunkerGroup.add(wallBunkBack);

  const wallBunkL = new THREE.Mesh(new THREE.BoxGeometry(1.8, 4.5, 12.4), concreteMat);
  wallBunkL.position.set(-10, 2.25, 0);
  wallBunkL.castShadow = true;
  wallBunkL.receiveShadow = true;
  bunkerGroup.add(wallBunkL);

  const wallBunkR = new THREE.Mesh(new THREE.BoxGeometry(1.8, 4.5, 12.4), concreteMat);
  wallBunkR.position.set(10, 2.25, 0);
  wallBunkR.castShadow = true;
  wallBunkR.receiveShadow = true;
  bunkerGroup.add(wallBunkR);

  // Front embrasure wall (with low shooting slits)
  const embLeft = new THREE.Mesh(new THREE.BoxGeometry(8, 4.5, 1.8), concreteMat);
  embLeft.position.set(-6, 2.25, 7.1);
  bunkerGroup.add(embLeft);

  const embRight = new THREE.Mesh(new THREE.BoxGeometry(8, 4.5, 1.8), concreteMat);
  embRight.position.set(6, 2.25, 7.1);
  bunkerGroup.add(embRight);

  // Slit lintel cover
  const embRoof = new THREE.Mesh(new THREE.BoxGeometry(24, 1.2, 18), concreteMat);
  embRoof.position.set(0, 4.85, 0);
  embRoof.castShadow = true;
  bunkerGroup.add(embRoof);

  // Add sandbags directly guarding the doorway opening
  const sandbagsCheck = new THREE.Mesh(new THREE.BoxGeometry(6, 1.5, 2), new THREE.MeshStandardMaterial({
    map: createProceduralTexture('sandbag_bunk', 'sandbag'),
    roughness: 0.95
  }));
  sandbagsCheck.position.set(0, 0.75, 9.5);
  sandbagsCheck.castShadow = true;
  bunkerGroup.add(sandbagsCheck);

  obstacles.push({
    type: 'bunker',
    x: 110,
    z: -40,
    r: 10,
    w: 22,
    d: 16,
    height: 5.5
  });

  // 5. Sandbag Stacks distributed across map
  const sandTex = createProceduralTexture('sandbag_pile', 'sandbag');
  sandTex.repeat.set(2, 1);
  const sandbagMaterial = new THREE.MeshStandardMaterial({ map: sandTex, roughness: 0.92 });
  const sandbagGeo = new THREE.BoxGeometry(4.2, 0.8, 1.8);

  const sandbagFormations = [
    // B frontline covers
    { x: -16, z: 2, r: 0.15 }, { x: -12, z: 4, r: 0.25 }, { x: 10, z: 12, r: -0.35 }, 
    { x: 16, z: 8, r: -0.1 }, { x: -28, z: 24, r: 0.8 }, { x: -4, z: -10, r: 0.05 },
    // A perimeter shielding
    { x: -92, z: -55, r: 1.15 }, { x: -125, z: -25, r: -0.25 }, { x: -128, z: -48, r: 0.6 },
    // C exterior posts
    { x: 92, z: -48, r: -0.65 }, { x: 125, z: -25, r: 0.45 }, { x: 88, z: -28, r: 1.45 },
    // General scattered defenses 
    { x: -35, z: -35, r: 0.1 }, { x: 45, z: 35, r: -0.85 }, { x: 55, z: -60, r: 0.35 },
    { x: -55, z: 45, r: -0.15 }, { x: 3, z: -45, r: 1.5 }
  ];

  sandbagFormations.forEach((sb) => {
    // Elegant stack of 3 sandbags
    const bagGroup = new THREE.Group();
    bagGroup.position.set(sb.x, 0.4, sb.z);
    bagGroup.rotation.y = sb.r;

    const b1 = new THREE.Mesh(sandbagGeo, sandbagMaterial);
    b1.castShadow = true;
    b1.receiveShadow = true;
    bagGroup.add(b1);

    const b2 = b1.clone();
    b2.position.y = 0.65;
    b2.position.x = 0.15;
    b2.rotation.y = 0.08;
    bagGroup.add(b2);

    const b3 = b1.clone();
    b3.position.y = 1.3;
    b3.position.z = -0.1;
    b3.rotation.y = -0.05;
    bagGroup.add(b3);

    scene.add(bagGroup);

    obstacles.push({
      type: 'sandbag',
      x: sb.x,
      z: sb.z,
      r: 2.1,
      height: 2.1
    });
  });

  // 6. Trees and Charred Spooky Forest (Highly detailed procedural branching!)
  const woodBrownMat = new THREE.MeshStandardMaterial({
    map: createProceduralTexture('tree_bark', 'wood'),
    roughness: 0.95
  });
  const leavesMat = new THREE.MeshStandardMaterial({
    map: createProceduralTexture('pine_leaves', 'grass'),
    roughness: 0.98
  });

  const treeSpots = [
    { x: -45, z: -85 }, { x: -85, z: -15 }, { x: -130, z: 35 },
    { x: -65, z: 85 }, { x: 45, z: -110 }, { x: 85, z: -90 },
    { x: 135, z: 65 }, { x: 70, z: 125 }, { x: -25, z: -125 },
    { x: -90, z: -10 }, { x: -140, z: -80 }, { x: 120, z: -95 }
  ];

  treeSpots.forEach((ts) => {
    const trunkHeight = 11 + Math.random() * 4;
    const trunkGeo = new THREE.CylinderGeometry(0.35, 0.6, trunkHeight, 8);
    const trunk = new THREE.Mesh(trunkGeo, woodBrownMat);
    trunk.position.set(ts.x, trunkHeight / 2, ts.z);
    trunk.castShadow = true;
    trunk.receiveShadow = true;
    scene.add(trunk);

    // Multi-layered realistic branches holding dark green leaf foliage
    const branchesGroup = new THREE.Group();
    branchesGroup.position.set(ts.x, trunkHeight - 1, ts.z);

    // Main canopy
    const leafGeo = new THREE.DodecahedronGeometry(3.2);
    const leafCanopy = new THREE.Mesh(leafGeo, leavesMat);
    leafCanopy.castShadow = true;
    branchesGroup.add(leafCanopy);

    // Left/Right staggered branches
    for (let c = 0; c < 3; c++) {
      const bRad = 1.4 + Math.random() * 1.2;
      const bFoliage = new THREE.Mesh(new THREE.DodecahedronGeometry(bRad), leavesMat);
      const angle = (c * Math.PI * 2) / 3;
      bFoliage.position.set(Math.cos(angle) * 1.8, -1.5 - c * 1.0, Math.sin(angle) * 1.8);
      bFoliage.castShadow = true;
      branchesGroup.add(bFoliage);
    }

    scene.add(branchesGroup);

    obstacles.push({
      type: 'tree',
      x: ts.x,
      z: ts.z,
      r: 1.2,
      height: trunkHeight
    });
  });

  // 7. Rocks and Boulders scattered for visual depth
  const rockMaterial = new THREE.MeshStandardMaterial({
    map: concreteTex,
    roughness: 0.95
  });
  const rockSpots = [
    { x: -55, z: -40, s: 2.2 }, { x: -20, z: -60, s: 3.5 }, { x: 60, z: -35, s: 2.8 },
    { x: 35, z: 60, s: 4.1 }, { x: -105, z: 25, s: 2.4 }, { x: 10, z: -105, s: 3.0 }
  ];
  rockSpots.forEach((rs) => {
    const rockGeo = new THREE.DodecahedronGeometry(rs.s);
    rockGeo.scale(1.2, 0.8, 1.0); // flatten irregularly
    const rock = new THREE.Mesh(rockGeo, rockMaterial);
    rock.position.set(rs.x, rs.s * 0.4, rs.z);
    rock.rotation.set(Math.random(), Math.random(), Math.random());
    rock.castShadow = true;
    rock.receiveShadow = true;
    scene.add(rock);

    obstacles.push({
      type: 'tree', // cylindrical push
      x: rs.x,
      z: rs.z,
      r: rs.s * 0.9,
      height: rs.s * 1.2
    });
  });

  // Barb Wire Posts (Aesthetic hazards)
  const wireMat = new THREE.MeshBasicMaterial({ color: 0x444444, wireframe: true });
  const barbSpots = [
    { x: -35, z: -20, r: 0.5 }, { x: 45, z: -10, r: -0.4 }, { x: -15, z: 45, r: 1.2 }
  ];
  barbSpots.forEach((bs) => {
    const fenceGeo = new THREE.BoxGeometry(9, 1.4, 0.3);
    const fence = new THREE.Mesh(fenceGeo, wireMat);
    fence.position.set(bs.x, 0.7, bs.z);
    fence.rotation.y = bs.r;
    scene.add(fence);
  });
}

// Draw Flag Objective Banners
function setupObjectiveFlags() {
  objectiveMeshes = {};
  objectives.forEach((obj) => {
    const labelGroup = new THREE.Group();
    labelGroup.position.set(obj.x, 0.5, obj.z);

    // flag pole
    const poleGeo = new THREE.CylinderGeometry(0.12, 0.12, 8.5, 4);
    const poleMat = new THREE.MeshBasicMaterial({ color: 0x222222 });
    const pole = new THREE.Mesh(poleGeo, poleMat);
    pole.position.y = 4.25;
    pole.castShadow = true;
    labelGroup.add(pole);

    // Flapping banner mesh
    const bannerGeo = new THREE.BoxGeometry(2.4, 1.4, 0.08);
    const bannerMat = new THREE.MeshBasicMaterial({ color: 0x777777 }); // Neutral
    const banner = new THREE.Mesh(bannerGeo, bannerMat);
    banner.position.set(1.2, 7.5, 0);
    banner.name = "banner_cloth";
    labelGroup.add(banner);

    // Indicator capturing ground base ring ring
    const ringGeo = new THREE.RingGeometry(obj.radius - 0.5, obj.radius, 32);
    ringGeo.rotateX(-Math.PI / 2);
    const ringMat = new THREE.MeshBasicMaterial({ color: 0xaaaaaa, side: THREE.DoubleSide });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.position.y = 0.05;
    ring.name = "capture_ring";
    labelGroup.add(ring);

    scene.add(labelGroup);
    objectiveMeshes[obj.id] = labelGroup;
  });
}

// Generate premium procedural First Person sleeves and weapons
function setupFirstPersonVisuals() {
  fpsHandsGroup = new THREE.Group();
  fpsHandsGroup.name = "fps_hands_group";
  // Attach directly to the camera so it is locked in first person!
  camera.add(fpsHandsGroup);

  // Muzzle flash double cone mesh
  const flashGeo = new THREE.ConeGeometry(0.12, 0.35, 6);
  flashGeo.rotateX(-Math.PI / 2);
  const flashMat = new THREE.MeshBasicMaterial({ color: 0xffaa00, transparent: true, opacity: 0 });
  fpsMuzzleFlash = new THREE.Mesh(flashGeo, flashMat);
  fpsMuzzleFlash.position.set(0.2, -0.22, -1.1); // right at the tip of muzzle
  fpsHandsGroup.add(fpsMuzzleFlash);

  // Muzzle flash point light source (lights up immediate ground/walls!)
  fpsFlashLight = new THREE.PointLight(0xffea99, 0, 15);
  fpsFlashLight.position.set(0.2, -0.22, -1.1);
  fpsHandsGroup.add(fpsFlashLight);

  // Update visual models and meshes based on player.activeWeaponIndex!
  rebuildFpsWeaponMeshes('rifle');
}

// Rebuild custom first person firearms procedurally
function rebuildFpsWeaponMeshes(type: 'rifle' | 'sniper_rifle' | 'smg' | 'lmg' | 'pistol' | 'melee') {
  // Clear any existing children of fpsHandsGroup except target flash elements
  const toRemove: THREE.Object3D[] = [];
  fpsHandsGroup.children.forEach((child) => {
    if (child !== fpsMuzzleFlash && child !== fpsFlashLight) {
      toRemove.push(child);
    }
  });
  toRemove.forEach(c => fpsHandsGroup.remove(c));

  // Materials
  const khakiMat = new THREE.MeshStandardMaterial({ color: 0x82705a, roughness: 0.95 }); // Allied sleeve
  const woodMat = new THREE.MeshStandardMaterial({ color: 0x4a2a10, roughness: 0.92 }); // Woodstock
  const steelMat = new THREE.MeshStandardMaterial({ color: 0x1f2224, roughness: 0.5, metalness: 0.85 }); // Barrel
  const brassMat = new THREE.MeshStandardMaterial({ color: 0x9c8a4c, roughness: 0.4, metalness: 0.85 }); // Bolt details

  // 1. Draw Left and Right Sleeves/Arms
  const sleeveLGeo = new THREE.CylinderGeometry(0.08, 0.08, 0.5, 8);
  sleeveLGeo.rotateX(Math.PI / 2.5);
  const sleeveL = new THREE.Mesh(sleeveLGeo, khakiMat);
  sleeveL.position.set(-0.24, -0.38, -0.32);
  fpsHandsGroup.add(sleeveL);

  const sleeveRGeo = sleeveLGeo.clone();
  sleeveRGeo.rotateX(-0.1); // slightly different angle
  const sleeveR = new THREE.Mesh(sleeveRGeo, khakiMat);
  sleeveR.position.set(0.22, -0.35, -0.35);
  fpsHandsGroup.add(sleeveR);

  // 2. Build Specific Weapon Model
  const gunGroup = new THREE.Group();
  gunGroup.name = "first_person_gun_mesh";
  
  // Custom offsets
  gunGroup.position.set(0.22, -0.25, -0.5);

  if (type === 'rifle' || type === 'sniper_rifle') {
    const isSniper = type === 'sniper_rifle';
    // Woodstock body
    const bodyGeo = new THREE.BoxGeometry(0.08, 0.12, 1.0);
    const body = new THREE.Mesh(bodyGeo, woodMat);
    body.position.z = -0.15;
    gunGroup.add(body);

    const stockGeo = new THREE.BoxGeometry(0.07, 0.14, 0.45);
    const stock = new THREE.Mesh(stockGeo, woodMat);
    stock.position.set(0, -0.06, 0.42);
    stock.rotation.x = 0.15;
    gunGroup.add(stock);

    // Barrel
    const barrelGeo = new THREE.CylinderGeometry(0.02, 0.02, 1.25, 6);
    barrelGeo.rotateX(Math.PI / 2);
    const barrel = new THREE.Mesh(barrelGeo, steelMat);
    barrel.position.set(0, 0.04, -0.75);
    gunGroup.add(barrel);

    // Bolt mechanism handle
    const boltGeo = new THREE.CylinderGeometry(0.015, 0.015, 0.12, 4);
    boltGeo.rotateZ(Math.PI / 2);
    const bolt = new THREE.Mesh(boltGeo, brassMat);
    bolt.position.set(0.06, 0.05, -0.05);
    gunGroup.add(bolt);

    if (isSniper) {
      // Big telescope scope tube mounted high
      const scopeTubeGeo = new THREE.CylinderGeometry(0.024, 0.024, 0.58, 6);
      scopeTubeGeo.rotateX(Math.PI / 2);
      const scopeTube = new THREE.Mesh(scopeTubeGeo, steelMat);
      scopeTube.position.set(0, 0.11, -0.15);
      gunGroup.add(scopeTube);

      // Metalling mounting brackets
      const bracketsGeo = new THREE.BoxGeometry(0.015, 0.08, 0.03);
      const b1 = new THREE.Mesh(bracketsGeo, steelMat);
      b1.position.set(0, 0.07, -0.3);
      gunGroup.add(b1);
      const b2 = b1.clone();
      b2.position.set(0, 0.07, 0.0);
      gunGroup.add(b2);
    }
  } else if (type === 'smg' || type === 'lmg') {
    const isLMG = type === 'lmg';
    // Industrial steel heavy frame
    const bodyGeo = new THREE.BoxGeometry(0.1, 0.16, 0.75);
    const body = new THREE.Mesh(bodyGeo, steelMat);
    gunGroup.add(body);

    // Rounded water-cooling shroud barrel or heatshield
    const shroudGeo = new THREE.CylinderGeometry(0.045, 0.045, 0.8, 8);
    shroudGeo.rotateX(Math.PI / 2);
    const shroud = new THREE.Mesh(shroudGeo, isLMG ? woodMat : steelMat);
    shroud.position.set(0, 0.02, -0.6);
    gunGroup.add(shroud);

    // Ammo drum / magazine magazine attached bottom
    const magGeo = isLMG 
      ? new THREE.CylinderGeometry(0.16, 0.16, 0.09, 10) // circular LMG pan magazine
      : new THREE.BoxGeometry(0.06, 0.35, 0.12); // curved organic magazine
    const mag = new THREE.Mesh(magGeo, steelMat);
    if (isLMG) {
      mag.rotation.x = Math.PI / 2;
      mag.position.set(0, 0.11, -0.1);
    } else {
      mag.position.set(0, -0.22, -0.15);
      mag.rotation.x = -0.15;
    }
    mag.name = "weapon_magazine_mesh";
    gunGroup.add(mag);

    // Front iron sight peg
    const ironSight = new THREE.Mesh(new THREE.BoxGeometry(0.015, 0.06, 0.015), steelMat);
    ironSight.position.set(0, 0.09, -0.95);
    gunGroup.add(ironSight);
  } else {
    // Semi-automatic M1911 Pistol with high-fidelity components
    // Slide (movable part, will translate backward during recoil)
    const slideGroup = new THREE.Group();
    slideGroup.name = "pistol_slide_mesh";
    
    // Main slide top box
    const sliderGeo = new THREE.BoxGeometry(0.052, 0.065, 0.36);
    const slider = new THREE.Mesh(sliderGeo, steelMat);
    slider.position.set(0, 0.04, -0.05);
    slideGroup.add(slider);

    // Front iron sight peg
    const fsightGeo = new THREE.BoxGeometry(0.01, 0.02, 0.015);
    const fsight = new THREE.Mesh(fsightGeo, steelMat);
    fsight.position.set(0, 0.08, -0.2);
    slideGroup.add(fsight);

    // Rear iron sight U-notch block
    const rsightGeo = new THREE.BoxGeometry(0.015, 0.015, 0.015);
    const rsight = new THREE.Mesh(rsightGeo, steelMat);
    rsight.position.set(0, 0.08, 0.1);
    slideGroup.add(rsight);

    gunGroup.add(slideGroup);

    // Frame/Receiver base structure
    const receiverGeo = new THREE.BoxGeometry(0.05, 0.05, 0.22);
    const receiver = new THREE.Mesh(receiverGeo, steelMat);
    receiver.position.set(0, 0.0, 0.0);
    gunGroup.add(receiver);

    // Realistic angled trigger guard
    const guardGeo = new THREE.BoxGeometry(0.048, 0.08, 0.02);
    const guard = new THREE.Mesh(guardGeo, steelMat);
    guard.position.set(0, -0.04, -0.06);
    guard.rotation.x = -0.4;
    gunGroup.add(guard);

    // Trigger curved geometry representation
    const triggerGeo = new THREE.BoxGeometry(0.01, 0.03, 0.02);
    const trigger = new THREE.Mesh(triggerGeo, brassMat);
    trigger.position.set(0, -0.03, -0.04);
    gunGroup.add(trigger);

    // Pistol Grip
    const gripGeo = new THREE.BoxGeometry(0.048, 0.18, 0.08);
    const grip = new THREE.Mesh(gripGeo, steelMat);
    grip.position.set(0, -0.11, 0.05);
    grip.rotation.x = 0.28; // angled grip
    gunGroup.add(grip);

    // Elegant wood grip side panels
    const panelLGeo = new THREE.BoxGeometry(0.012, 0.16, 0.072);
    const panelL = new THREE.Mesh(panelLGeo, woodMat);
    panelL.position.set(-0.025, -0.11, 0.05);
    panelL.rotation.x = 0.28;
    gunGroup.add(panelL);

    const panelR = panelL.clone();
    panelR.position.x = 0.025;
    gunGroup.add(panelR);

    // External protruding barrel inside slide front
    const barrelGeo = new THREE.CylinderGeometry(0.015, 0.015, 0.38, 6);
    barrelGeo.rotateX(Math.PI / 2);
    const barrel = new THREE.Mesh(barrelGeo, steelMat);
    barrel.position.set(0, 0.035, -0.08);
    gunGroup.add(barrel);
  }

  fpsHandsGroup.add(gunGroup);

  // Re-adjust muzzle flash offset according to firearm parameters
  let barrelTipZ = -0.6;
  let barrelTipY = -0.22;
  if (type === 'rifle' || type === 'sniper_rifle') {
    barrelTipZ = -1.35;
    barrelTipY = -0.19;
  } else if (type === 'smg' || type === 'lmg') {
    barrelTipZ = -1.1;
    barrelTipY = -0.22;
  } else {
    barrelTipZ = -0.55;
    barrelTipY = -0.24;
  }
  fpsMuzzleFlash.position.set(0.22, barrelTipY, barrelTipZ);
  fpsFlashLight.position.set(0.22, barrelTipY, barrelTipZ);
}

// Spawn single soldier (Player or intelligent AI)
function spawnSoldier(
  id: string, name: string, team: Team, classType: SoldierClass, 
  isPlayer: boolean, x: number, z: number
): Soldier {
  // Weapon loadout specifications according to Soldier Class specs
  const rifle: Weapon = {
    name: 'M1907 Semi-Auto',
    type: 'rifle',
    damage: 42,
    fireRate: 380,
    ammoMax: 80,
    ammoInClip: 10,
    clipSize: 10,
    recoilSeed: 1.4,
    accuracy: 0.9,
    range: 120,
    zoomFov: 42,
  };

  const sniper: Weapon = {
    name: 'Gewehr 98 Bolt-Action',
    type: 'sniper_rifle',
    damage: 96,
    fireRate: 1500,
    ammoMax: 30,
    ammoInClip: 5,
    clipSize: 5,
    recoilSeed: 3.5,
    accuracy: 0.98,
    range: 220,
    zoomFov: 15,
  };

  const smg: Weapon = {
    name: 'MP18 Submachine Gun',
    type: 'smg',
    damage: 24,
    fireRate: 100, // super fast automatic
    ammoMax: 128,
    ammoInClip: 32,
    clipSize: 32,
    recoilSeed: 0.8,
    accuracy: 0.72,
    range: 50,
    zoomFov: 48,
  };

  const lmg: Weapon = {
    name: 'Lewis Machine Gun',
    type: 'lmg',
    damage: 34,
    fireRate: 180,
    ammoMax: 141,
    ammoInClip: 47,
    clipSize: 47,
    recoilSeed: 1.1,
    accuracy: 0.78,
    range: 90,
    zoomFov: 45,
  };

  const pistol: Weapon = {
    name: 'M1911 Colt Pistol',
    type: 'pistol',
    damage: 22,
    fireRate: 200,
    ammoMax: 49,
    ammoInClip: 7,
    clipSize: 7,
    recoilSeed: 0.6,
    accuracy: 0.8,
    range: 30,
    zoomFov: 55,
  };

  let primary: Weapon;
  if (classType === 'Sniper') primary = sniper;
  else if (classType === 'Assault') primary = smg;
  else if (classType === 'Support') primary = lmg;
  else primary = rifle; // Medic

  return {
    id,
    name,
    team,
    classType,
    isPlayer,
    health: 100,
    maxHealth: 100,
    isDead: false,
    revivableUntil: 0,
    kills: 0,
    deaths: 0,
    score: 0,
    x,
    z,
    y: getFloorHeight(x, z),
    rotation: team === 'Allies' ? 0.0 : Math.PI,
    aimRotationX: 0,
    primaryWeapon: primary,
    secondaryWeapon: pistol,
    activeWeaponIndex: 0,
    grenadesCount: 3,
    medkitsCount: classType === 'Medic' ? 3 : 0,
    ammokitsCount: classType === 'Support' ? 3 : 0,
    aiState: 'idle',
    targetObjectiveId: null,
    targetSoldierId: null,
    coverPosition: null,
    lastShotTime: 0,
    lastCoverCheckTime: 0,
    lastDecisionTime: 0,
    speed: 4.8, // general walk speed units/sec
    isSprinting: false,
    isCrouching: false,
    isProne: false,
    pathPoints: [],
    currentPathIdx: 0,
  };
}

// Spawns/Redistributes soldiers across spawn locations
function initializeAllSoldiers(userClass: SoldierClass, spawnLocation: string = 'western_trench') {
  soldierMeshes = {};
  players = [];
  
  // Decide user player starting coordinates based on selected site
  let px = -60;
  let pz = 20;
  if (spawnLocation === 'mill_a') {
    px = -105;
    pz = -35;
  } else if (spawnLocation === 'trenches_b') {
    px = -15;
    pz = 10;
  }

  // 1 Human Player (Allies)
  const player = spawnSoldier('player', 'المهاجم السوري (You)', 'Allies', userClass, true, px, pz);
  players.push(player);

  playerY = getFloorHeight(px, pz);
  player.y = playerY;

  // 10 AI Allied Troops distributed strategically to ensure active combat engagement
  for (let i = 0; i < 10; i++) {
    const classes: SoldierClass[] = ['Assault', 'Medic', 'Support', 'Sniper'];
    const sC = classes[i % 4];
    
    let sx = -60;
    let sz = 15;
    
    if (spawnLocation === 'mill_a') {
      // Concentrated fight at Objective A
      sx = -110 + (Math.random() - 0.5) * 20;
      sz = -40 + (Math.random() - 0.5) * 20;
    } else if (spawnLocation === 'trenches_b') {
      // Concentrated fight at Objective B (Central trench)
      sx = -15 + (Math.random() - 0.5) * 15;
      sz = 10 + (Math.random() - 0.5) * 15;
    } else {
      // Distributed standard spawns (Objective A defend, Objective B attack, Allies Base)
      if (i < 3) {
        sx = -105 + (Math.random() - 0.5) * 15;
        sz = -35 + (Math.random() - 0.5) * 15;
      } else if (i < 7) {
        sx = -15 + (Math.random() - 0.5) * 15;
        sz = 10 + (Math.random() - 0.5) * 15;
      } else {
        sx = -60 + (Math.random() - 0.5) * 35;
        sz = 15 + (Math.random() - 0.5) * 35;
      }
    }

    const ai = spawnSoldier(`ally_${i}`, ALLY_NAMES[i % ALLY_NAMES.length], 'Allies', sC, false, sx, sz);
    players.push(ai);
  }

  // 11 AI Enemy Soldiers strategically deployed in squads to prevent dead maps
  for (let i = 0; i < 11; i++) {
    const classes: SoldierClass[] = ['Assault', 'Medic', 'Support', 'Sniper'];
    const sC = classes[i % 4];
    
    let ex = 60;
    let ez = -15;

    if (spawnLocation === 'mill_a') {
      // Opponent storm squad at Objective A
      ex = -80 + (Math.random() - 0.5) * 15;
      ez = -40 + (Math.random() - 0.5) * 15;
    } else if (spawnLocation === 'trenches_b') {
      // Opponent trench defenders at Objective B
      ex = 15 + (Math.random() - 0.5) * 15;
      ez = 10 + (Math.random() - 0.5) * 15;
    } else {
      // Standard distributed enemies (Defend Objective C, Attack B, Enemies Base)
      if (i < 4) {
        ex = 15 + (Math.random() - 0.5) * 15;
        ez = 10 + (Math.random() - 0.5) * 15;
      } else if (i < 8) {
        ex = 110 + (Math.random() - 0.5) * 15;
        ez = -40 + (Math.random() - 0.5) * 15;
      } else {
        ex = 60 + (Math.random() - 0.5) * 35;
        ez = -15 + (Math.random() - 0.5) * 35;
      }
    }

    const ai = spawnSoldier(`enemy_${i}`, ENEMY_NAMES[i % ENEMY_NAMES.length], 'Enemies', sC, false, ex, ez);
    players.push(ai);
  }

  // Generate 3D soldier representation models
  players.forEach((sol) => {
    const mesh = drawSoldierMesh(sol);
    mesh.position.set(sol.x, sol.y, sol.z);
    scene.add(mesh);
    soldierMeshes[sol.id] = mesh;

    if (sol.isPlayer) {
      // Hide Player indicator Tag on local viewport
      const headTag = mesh.getObjectByName("head_tag");
      if (headTag) headTag.visible = false;
    }
  });
}

// Build 3D modular representative mesh of a soldier with uniform, detailed limbs, and stahlhelm
function drawSoldierMesh(soldier: Soldier): THREE.Group {
  const group = new THREE.Group();
  group.name = `soldier_${soldier.id}`;

  const isEnemy = soldier.team === 'Enemies';

  // Realistic professional Soldier styling (Allies = sand-olive; Enemies = elite midnight black)
  const coatColor = isEnemy ? 0x22252a : 0x5a6344;
  const helmetColor = isEnemy ? 0x111113 : 0x464c39;
  const skinColor = isEnemy ? 0xebe0d5 : 0xddb892; // Natural human tones for both teams

  const uniformMat = new THREE.MeshStandardMaterial({ color: coatColor, roughness: 0.85 });
  const helmetMat = new THREE.MeshStandardMaterial({ color: helmetColor, roughness: 0.55, metalness: 0.62 });
  const skinMat = new THREE.MeshStandardMaterial({ color: skinColor, roughness: 0.6 });
  const metalBlackMat = new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.6, metalness: 0.95 });

  // Torso / Body Coat
  const torsoGeo = new THREE.CylinderGeometry(0.38, 0.32, 1.35, 8);
  const torso = new THREE.Mesh(torsoGeo, uniformMat);
  torso.position.y = 0.68;
  torso.castShadow = true;
  torso.receiveShadow = true;
  torso.name = "body_torso";
  group.add(torso);

  // A realistic neck connecting body to head
  const neckGeo = new THREE.CylinderGeometry(0.14, 0.16, 0.22, 8);
  const neck = new THREE.Mesh(neckGeo, skinMat);
  neck.position.y = 1.32;
  neck.castShadow = true;
  neck.name = "body_neck";
  group.add(neck);

  // A nice leather utility belt with buckle around the lower torso (waist)
  const beltGeo = new THREE.CylinderGeometry(0.34, 0.33, 0.08, 8);
  const beltMat = new THREE.MeshStandardMaterial({ color: isEnemy ? 0x111113 : 0x3d2716, roughness: 0.9 });
  const belt = new THREE.Mesh(beltGeo, beltMat);
  belt.position.y = 0.16;
  group.add(belt);

  // Metallic buckle on the front of belt
  const buckleGeo = new THREE.BoxGeometry(0.08, 0.10, 0.05);
  const buckleMat = new THREE.MeshStandardMaterial({ color: 0xd8d8d8, roughness: 0.2, metalness: 0.9 });
  const buckle = new THREE.Mesh(buckleGeo, buckleMat);
  buckle.position.set(0, 0.16, 0.34);
  group.add(buckle);

  // Formidable combat backpack/rucksack on back
  const packMat = new THREE.MeshStandardMaterial({ color: isEnemy ? 0x131417 : 0x353a28, roughness: 0.92 });
  const packGeo = new THREE.BoxGeometry(0.36, 0.65, 0.24);
  const pack = new THREE.Mesh(packGeo, packMat);
  pack.position.set(0, 0.85, -0.28);
  pack.castShadow = true;
  group.add(pack);

  // Backpack rolls/sleeping bag on top
  const BedrollGeo = new THREE.CylinderGeometry(0.10, 0.10, 0.38, 6);
  BedrollGeo.rotateZ(Math.PI / 2);
  const BedrollMat = new THREE.MeshStandardMaterial({ color: isEnemy ? 0x30353b : 0x222619, roughness: 0.9 });
  const Bedroll = new THREE.Mesh(BedrollGeo, BedrollMat);
  Bedroll.position.set(0, 1.22, -0.26);
  Bedroll.castShadow = true;
  group.add(Bedroll);

  // Add realistic Tactical Gear details (Plates & Shoulder Pauldrons)
  if (isEnemy) {
    // Professional heavy slate-black carbon shoulders
    const shoulderLGeo = new THREE.SphereGeometry(0.16, 8, 8);
    const shoulderMat = new THREE.MeshStandardMaterial({ color: 0x1c1e22, roughness: 0.6, metalness: 0.5 });
    const shoulderL = new THREE.Mesh(shoulderLGeo, shoulderMat);
    shoulderL.position.set(-0.43, 1.15, 0.05);
    group.add(shoulderL);

    const shoulderR = shoulderL.clone();
    shoulderR.position.set(0.43, 1.15, 0.05);
    group.add(shoulderR);

    // Bulletproof breastplate design
    const vestPlateGeo = new THREE.BoxGeometry(0.39, 0.48, 0.12);
    const vestMat = new THREE.MeshStandardMaterial({ color: 0x151619, roughness: 0.85 });
    const vestPlate = new THREE.Mesh(vestPlateGeo, vestMat);
    vestPlate.position.set(0, 0.95, 0.20);
    group.add(vestPlate);

    // Glowing red identifier shoulder beacon patch for extreme battlefield clarity and cool realism
    const indicatorLGeo = new THREE.BoxGeometry(0.04, 0.08, 0.08);
    const indicatorLMat = new THREE.MeshBasicMaterial({ color: 0xff1122 });
    const indicatorL = new THREE.Mesh(indicatorLGeo, indicatorLMat);
    indicatorL.position.set(-0.44, 1.20, 0.05);
    group.add(indicatorL);

    const indicatorR = indicatorL.clone();
    indicatorR.position.x = 0.44;
    group.add(indicatorR);
  } else {
    // Military level bulletproof tactical load carrier vest
    const vestGeo = new THREE.BoxGeometry(0.40, 0.50, 0.12);
    const vestMat = new THREE.MeshStandardMaterial({ color: 0x323a2b, roughness: 0.9 });
    const vest = new THREE.Mesh(vestGeo, vestMat);
    vest.position.set(0, 0.95, 0.20);
    group.add(vest);

    const pouchGeo = new THREE.BoxGeometry(0.10, 0.15, 0.06);
    const pouchMat = new THREE.MeshStandardMaterial({ color: 0x1f251a, roughness: 0.95 });
    const pouch1 = new THREE.Mesh(pouchGeo, pouchMat);
    pouch1.position.set(-0.11, 0.85, 0.26);
    group.add(pouch1);

    const pouch2 = pouch1.clone();
    pouch2.position.set(0.11, 0.85, 0.26);
    group.add(pouch2);

    // Friendly green/blue signal shoulders
    const shoulderLGeo = new THREE.SphereGeometry(0.15, 8, 8);
    const shoulderMat = new THREE.MeshStandardMaterial({ color: 0x3b442b, roughness: 0.7 });
    const shoulderL = new THREE.Mesh(shoulderLGeo, shoulderMat);
    shoulderL.position.set(-0.43, 1.15, 0.05);
    group.add(shoulderL);

    const shoulderR = shoulderL.clone();
    shoulderR.position.set(0.43, 1.15, 0.05);
    group.add(shoulderR);

    // Glowing blue tactical identification strip for military allies
    const indicatorLGeo = new THREE.BoxGeometry(0.04, 0.08, 0.08);
    const indicatorLMat = new THREE.MeshBasicMaterial({ color: 0x00a3ff });
    const indicatorL = new THREE.Mesh(indicatorLGeo, indicatorLMat);
    indicatorL.position.set(-0.44, 1.19, 0.05);
    group.add(indicatorL);

    const indicatorR = indicatorL.clone();
    indicatorR.position.x = 0.44;
    group.add(indicatorR);
  }

  // Head representing a realistic human shape
  const headGeo = new THREE.SphereGeometry(0.22, 10, 10);
  const head = new THREE.Mesh(headGeo, skinMat);
  head.position.y = 1.48;
  head.castShadow = true;
  head.name = "body_head";
  group.add(head);

  // REAL DETAILED EYES: SCLERA, DISTINCT IRISES, AND PUPILS (Human appearance)
  const scleraMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const irisMat = new THREE.MeshBasicMaterial({ color: isEnemy ? 0xcc2211 : 0x3366cc });
  const pupilMat = new THREE.MeshBasicMaterial({ color: 0x000000 });

  // Left Eye Group
  const eyeL = new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 8), scleraMat);
  eyeL.position.set(-0.07, 1.50, 0.17);
  group.add(eyeL);

  const irisL = new THREE.Mesh(new THREE.SphereGeometry(0.03, 6, 6), irisMat);
  irisL.position.set(-0.07, 1.50, 0.20);
  group.add(irisL);

  const pupilL = new THREE.Mesh(new THREE.SphereGeometry(0.016, 6, 6), pupilMat);
  pupilL.position.set(-0.07, 1.50, 0.215);
  group.add(pupilL);

  // Right Eye Group
  const eyeR = new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 8), scleraMat);
  eyeR.position.set(0.07, 1.50, 0.17);
  group.add(eyeR);

  const irisR = new THREE.Mesh(new THREE.SphereGeometry(0.03, 6, 6), irisMat);
  irisR.position.set(0.07, 1.50, 0.20);
  group.add(irisR);

  const pupilR = new THREE.Mesh(new THREE.SphereGeometry(0.016, 6, 6), pupilMat);
  pupilR.position.set(0.07, 1.50, 0.215);
  group.add(pupilR);

  if (isEnemy) {
    // Beautiful elite black tactical mask (balaclava style) wrapping lower face - 100% human!
    const maskMat = new THREE.MeshStandardMaterial({ color: 0x121214, roughness: 0.9 });
    const lowerMask = new THREE.Mesh(new THREE.CylinderGeometry(0.225, 0.235, 0.13, 8), maskMat);
    lowerMask.position.set(0, 1.34, 0.04);
    group.add(lowerMask);

    // Highly advanced special-ops tactical HUD visor/googles glowing red (Very visible on dark environments)
    const visorFrameGeo = new THREE.BoxGeometry(0.32, 0.08, 0.12);
    const visorFrame = new THREE.Mesh(visorFrameGeo, new THREE.MeshStandardMaterial({ color: 0x101011, roughness: 0.8 }));
    visorFrame.position.set(0, 1.50, 0.16);
    group.add(visorFrame);

    const visorGlassGeo = new THREE.BoxGeometry(0.26, 0.05, 0.03);
    const visorGlass = new THREE.Mesh(visorGlassGeo, new THREE.MeshBasicMaterial({ color: 0xff0a1c }));
    visorGlass.position.set(0, 1.50, 0.225);
    group.add(visorGlass);
  } else {
    // Allied standard face geometry: realistic detailed nose & neck camo scarf
    const noseGeo = new THREE.ConeGeometry(0.025, 0.08, 4);
    noseGeo.rotateX(Math.PI / 2);
    const nose = new THREE.Mesh(noseGeo, skinMat);
    nose.position.set(0, 1.46, 0.21);
    group.add(nose);

    const scarfMat = new THREE.MeshStandardMaterial({ color: 0x222a1b, roughness: 0.9 });
    const scarf = new THREE.Mesh(new THREE.CylinderGeometry(0.23, 0.24, 0.10, 8), scarfMat);
    scarf.position.set(0, 1.32, 0.05);
    group.add(scarf);

    // A beautiful professional tactical communication headset (headphones + mic pin)
    const headsetMat = new THREE.MeshStandardMaterial({ color: 0x1c1e22, roughness: 0.65 });
    
    // Left ear cup
    const earCupL = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.04, 6), headsetMat);
    earCupL.rotateZ(Math.PI / 2);
    earCupL.position.set(-0.23, 1.48, 0);
    group.add(earCupL);

    // Right ear cup
    const earCupR = earCupL.clone();
    earCupR.position.x = 0.23;
    group.add(earCupR);

    // Headband linking ear cups
    const bandGeo = new THREE.CylinderGeometry(0.21, 0.21, 0.03, 8);
    bandGeo.rotateZ(Math.PI / 2);
    const band = new THREE.Mesh(bandGeo, headsetMat);
    band.position.set(0, 1.68, 0);
    group.add(band);

    // Tactical mic reaching mouth
    const micGeo = new THREE.CylinderGeometry(0.01, 0.01, 0.16, 4);
    micGeo.rotateX(Math.PI / 2);
    const mic = new THREE.Mesh(micGeo, headsetMat);
    mic.position.set(-0.16, 1.38, 0.13);
    mic.rotation.y = -0.4;
    group.add(mic);
  }

  // WWI Helmet
  const helmGeo = new THREE.SphereGeometry(0.24, 10, 10, 0, Math.PI * 2, 0, Math.PI / 1.8);
  const helm = new THREE.Mesh(helmGeo, helmetMat);
  helm.position.y = 1.5;
  helm.rotation.x = -0.15;
  helm.castShadow = true;
  group.add(helm);

  // Brimplate rim
  const brimGeo = new THREE.CylinderGeometry(0.38, 0.25, 0.04, 12);
  const brim = new THREE.Mesh(brimGeo, helmetMat);
  brim.position.y = 1.44;
  brim.rotation.x = -0.1;
  group.add(brim);

  // 3D REALISTIC HANDS THAT HOLD THE GUN FROM ITS POSITION
  const handRMat = isEnemy ? new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.8 }) : skinMat;
  const handR = new THREE.Mesh(new THREE.SphereGeometry(0.07, 8, 8), handRMat);
  handR.position.set(0.24, 0.8, 0.32); // Placed exactly on the gun stock grip
  handR.castShadow = true;
  group.add(handR);

  // Left hand holding the barrel guard
  const handL = new THREE.Mesh(new THREE.SphereGeometry(0.07, 8, 8), handRMat);
  handL.position.set(0.18, 0.81, 0.62); // Placed beautifully supporting the handguard
  handL.castShadow = true;
  group.add(handL);

  // Right arm extending perfectly to handR
  const armRGeo = new THREE.CylinderGeometry(0.07, 0.055, 0.60, 6);
  const armR = new THREE.Mesh(armRGeo, uniformMat);
  armR.position.set(0.295, 0.90, 0.22);
  armR.rotation.x = -0.85; 
  armR.rotation.y = -0.25;
  armR.rotation.z = -0.15;
  armR.castShadow = true;
  armR.name = "limb_arm_right";
  group.add(armR);

  // Left arm extending perfectly to handL (supporting the barrel guard)
  const armLGeo = new THREE.CylinderGeometry(0.07, 0.055, 0.75, 6);
  const armL = new THREE.Mesh(armLGeo, uniformMat);
  armL.position.set(-0.08, 0.90, 0.36);
  armL.rotation.x = -1.15; 
  armL.rotation.y = -0.85;
  armL.rotation.z = -0.35;
  armL.castShadow = true;
  armL.name = "limb_arm_left";
  group.add(armL);

  // Limbs: Two Legs
  const legLGeo = new THREE.CylinderGeometry(0.09, 0.08, 0.7, 6);
  const legL = new THREE.Mesh(legLGeo, uniformMat);
  legL.position.set(-0.18, 0.35, 0);
  legL.castShadow = true;
  legL.name = "limb_leg_left";
  group.add(legL);

  const legRGeo = legLGeo.clone();
  const legR = new THREE.Mesh(legRGeo, uniformMat);
  legR.position.set(0.18, 0.35, 0);
  legR.castShadow = true;
  legR.name = "limb_leg_right";
  group.add(legR);

  // Dynamic Boots pointing forward (رجال حقيقي)
  const bootMat = new THREE.MeshStandardMaterial({ color: 0x121214, roughness: 0.85 });
  
  // Left boot
  const bootLGeo = new THREE.BoxGeometry(0.14, 0.11, 0.24);
  const bootL = new THREE.Mesh(bootLGeo, bootMat);
  bootL.position.set(-0.18, 0.055, 0.06); // pointing slightly forward
  bootL.castShadow = true;
  group.add(bootL);

  // Right boot
  const bootR = bootL.clone();
  bootR.position.x = 0.18;
  group.add(bootR);

  // Knee guards
  const kneeGuardGeo = new THREE.CylinderGeometry(0.11, 0.11, 0.08, 6);
  kneeGuardGeo.rotateX(Math.PI / 2);
  const kneeGuardMat = new THREE.MeshStandardMaterial({ color: 0x1a1a1a, roughness: 0.7 });
  const kneeL = new THREE.Mesh(kneeGuardGeo, kneeGuardMat);
  kneeL.position.set(-0.18, 0.38, 0.10);
  group.add(kneeL);

  const kneeR = kneeL.clone();
  kneeR.position.x = 0.18;
  group.add(kneeR);

  // Gun mesh model carried by bots
  const gunGroup = new THREE.Group();
  gunGroup.position.set(0.24, 0.8, 0.45);
  gunGroup.rotation.y = -0.1;
  gunGroup.name = "weapon_visual";

  const stockGeo = new THREE.BoxGeometry(0.08, 0.09, 0.75);
  const stock = new THREE.Mesh(stockGeo, new THREE.MeshStandardMaterial({ color: 0x472d15 }));
  stock.position.z = -0.15;
  gunGroup.add(stock);

  const barrelGeo = new THREE.CylinderGeometry(0.018, 0.018, 1.0, 5);
  barrelGeo.rotateX(Math.PI / 2);
  const barrel = new THREE.Mesh(barrelGeo, metalBlackMat);
  barrel.position.set(0, 0.03, 0.35);
  gunGroup.add(barrel);

  if (soldier.classType === 'Sniper') {
    const scope = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.5, 4), metalBlackMat);
    scope.rotation.x = Math.PI / 2;
    scope.position.y = 0.07;
    gunGroup.add(scope);
  }

  group.add(gunGroup);

  // Soldier Team Floating ID Marker
  const markerGeo = new THREE.BoxGeometry(0.12, 0.12, 0.12);
  const tagColor = soldier.team === 'Allies' ? 0x009bff : 0xff2a00;
  const marker = new THREE.Mesh(markerGeo, new THREE.MeshBasicMaterial({ color: tagColor }));
  marker.position.y = 2.15;
  marker.name = "head_tag";
  group.add(marker);

  return group;
}

// Particle spawners
export function spawnParticle(
  type: ParticleEffect['type'],
  x: number, y: number, z: number,
  vx: number, vy: number, vz: number,
  color = '#ff0000',
  size = 0.25,
  maxLife = 1.0
) {
  particles.push({
    id: Math.random().toString(),
    type, x, y, z, vx, vy, vz, color, size,
    alpha: 1.0,
    life: 1.0,
    maxLife,
  });
}

// Tick particles
function updateVisualParticles(delta: number) {
  particles = particles.filter((p) => {
    p.life -= delta / p.maxLife;
    p.x += p.vx * delta;
    p.y += p.vy * delta;
    p.z += p.vz * delta;

    if (p.type === 'blood') {
      p.vy -= 9.8 * delta; // gravity pull
    } else if (p.type === 'dust' || p.type === 'smoke') {
      p.vy += 0.18 * delta; // slow float
      p.vx *= 0.92;
      p.vz *= 0.92;
    }

    p.alpha = Math.max(0, p.life);
    return p.life > 0;
  });
}

// Bounding box collision solver
export function solveCollisions(sol: Soldier, originalX: number, originalZ: number) {
  const border = (MAP_SIZE / 2) * 1.5;
  if (Math.abs(sol.x) > border) sol.x = originalX;
  if (Math.abs(sol.z) > border) sol.z = originalZ;

  for (const obs of obstacles) {
    const dx = sol.x - obs.x;
    const dz = sol.z - obs.z;
    const dist = Math.hypot(dx, dz);

    // Box obstacle collision checks (Bunker, Houses)
    if (obs.w !== undefined && obs.d !== undefined) {
      const buffer = 1.25;
      const insideX = Math.abs(dx) < (obs.w / 2 + buffer);
      const insideZ = Math.abs(dz) < (obs.d / 2 + buffer);

      if (insideX && insideZ) {
        // Resolve closest side offset push
        const overlapX = (obs.w / 2 + buffer) - Math.abs(dx);
        const overlapZ = (obs.d / 2 + buffer) - Math.abs(dz);

        if (overlapX < overlapZ) {
          sol.x = originalX;
        } else {
          sol.z = originalZ;
        }
      }
    } else {
      // Cylinder bounding check (sandbags, posts, trunks)
      const safeRad = obs.r + 0.8;
      if (dist < safeRad) {
        const angle = Math.atan2(dz, dx);
        sol.x = obs.x + Math.cos(angle) * safeRad;
        sol.z = obs.z + Math.sin(angle) * safeRad;
      }
    }
  }
}

// Raycast Bullet collisions
function processBulletCollision(bl: typeof bullets[0], currentPos: THREE.Vector3, nextPos: THREE.Vector3) {
  for (let i = 0; i < players.length; i++) {
    const sol = players[i];
    if (sol.isDead) continue;
    if (sol.team === bl.team) continue; // No friendly fire

    const dx = sol.x - currentPos.x;
    const dz = sol.z - currentPos.z;
    const dist = Math.hypot(dx, dz);

    if (dist < 1.8) {
      // Cylindrical vertical boundary check
      const eyeLvl = sol.isProne ? 0.45 : sol.isCrouching ? 0.95 : 1.8;
      if (currentPos.y >= sol.y && currentPos.y <= sol.y + eyeLvl) {
        // Impact hit registered! Direct damage processing
        sol.health = Math.max(0, sol.health - bl.damage);
        
        // Spawn blood splash particles
        for (let j = 0; j < 8; j++) {
          spawnParticle(
            'blood', sol.x, sol.y + eyeLvl - 0.2, sol.z,
            (Math.random() - 0.5) * 5, Math.random() * 4, (Math.random() - 0.5) * 5,
            '#aa0000', 0.22, 0.7
          );
        }

        // Trigger cover alarm for bot when hit!
        if (!sol.isPlayer) {
          sol.aiState = 'taking_cover';
          sol.isCrouching = true;
          sol.lastCoverCheckTime = Date.now();
        }

        // Dead checks
        if (sol.health <= 0) {
          sol.isDead = true;
          sol.deaths++;
          sol.revivableUntil = Date.now() + 18000; // 18 seconds revivable frame window

          // Find assailant owner to award score
          const killer = players.find(k => k.id === bl.ownerId);
          if (killer) {
            killer.kills++;
            killer.score += 100;
            
            // Push to killfeed list with safe name parameters
            killFeed.unshift({
              id: Math.random().toString(),
              killerName: killer.name,
              killerTeam: killer.team,
              victimName: sol.name,
              victimTeam: sol.team,
              weaponName: bl.weaponType,
              timestamp: Date.now()
            });
            if (killFeed.length > 5) killFeed.pop();
          }
        }
        return true;
      }
    }
  }

  // Check static structural overlaps to create realistic collision particles!
  for (const obs of obstacles) {
    if (obs.w && obs.d) {
      const dx = nextPos.x - obs.x;
      const dz = nextPos.z - obs.z;
      if (Math.abs(dx) < obs.w / 2 && Math.abs(dz) < obs.d / 2 && nextPos.y < obs.height) {
        // Bullet hit wood/concrete wall! Spark/dust splash
        for (let j = 0; j < 5; j++) {
          spawnParticle(
            'spark', nextPos.x, nextPos.y, nextPos.z,
            (Math.random() - 0.5) * 6, Math.random() * 5, (Math.random() - 0.5) * 6,
            '#eebd3a', 0.18, 0.55
          );
        }
        return true;
      }
    } else {
      const dx = nextPos.x - obs.x;
      const dz = nextPos.z - obs.z;
      const dist = Math.hypot(dx, dz);
      if (dist < obs.r && nextPos.y < obs.height) {
        // Particle feedback splash
        for (let j = 0; j < 5; j++) {
          spawnParticle(
            'dust', nextPos.x, nextPos.y, nextPos.z,
            (Math.random() - 0.5) * 4, Math.random() * 3, (Math.random() - 0.5) * 4,
            '#a3937d', 0.25, 0.8
          );
        }
        return true;
      }
    }
  }

  return false;
}

// Tick active bullets list
function updateBullets(delta: number) {
  const linePoints: number[] = [];
  const lineColors: number[] = [];

  bullets = bullets.filter((bl) => {
    const current = new THREE.Vector3(bl.x, bl.y, bl.z);
    
    // Apply aerodynamic drop formulas
    bl.vy -= GRAVITY * delta * 0.16;

    bl.x += bl.vx * delta;
    bl.y += bl.vy * delta;
    bl.z += bl.vz * delta;

    const next = new THREE.Vector3(bl.x, bl.y, bl.z);
    
    linePoints.push(current.x, current.y, current.z);
    linePoints.push(next.x, next.y, next.z);

    const tc = bl.team === 'Allies' ? [0.1, 0.75, 1.0] : [1.0, 0.25, 0.1];
    lineColors.push(...tc, ...tc);

    const hit = processBulletCollision(bl, current, next);
    const border = MAP_SIZE / 2 * 1.5;
    const isOut = Math.abs(bl.x) > border || Math.abs(bl.z) > border || bl.y < -5.0;

    return !hit && !isOut;
  });

  if (bulletLineMeshes) {
    bulletLineMeshes.geometry.setAttribute('position', new THREE.Float32BufferAttribute(linePoints, 3));
    bulletLineMeshes.geometry.setAttribute('color', new THREE.Float32BufferAttribute(lineColors, 3));
    bulletLineMeshes.geometry.computeBoundingSphere();
  }
}

// Grenade dispenser explosions
function updateGrenades(delta: number) {
  grenades = grenades.filter((gn) => {
    gn.timer -= delta;
    gn.vy -= GRAVITY * delta;
    
    gn.x += gn.vx * delta;
    gn.y += gn.vy * delta;
    gn.z += gn.vz * delta;

    // bounce on floor detection
    const currentFloor = getFloorHeight(gn.x, gn.z);
    if (gn.y <= currentFloor + 0.1) {
      gn.y = currentFloor + 0.1;
      gn.vy = -gn.vy * 0.42; // elastic buffer
      gn.vx *= 0.65;
      gn.vz *= 0.65;
    }

    if (gn.timer <= 0) {
      explodeGrenade(gn);
      return false;
    }
    return true;
  });
}

function explodeGrenade(gn: typeof grenades[0]) {
  playExplosionSound();

  // Draw epic explosion shockwave particles
  for (let j = 0; j < 30; j++) {
    const angle = Math.random() * Math.PI * 2;
    const speed = 4 + Math.random() * 12;
    const vx = Math.cos(angle) * speed;
    const vy = 3 + Math.random() * 10;
    const vz = Math.sin(angle) * speed;
    
    spawnParticle(
      'explosion', gn.x, gn.y, gn.z,
      vx, vy, vz,
      Math.random() > 0.4 ? '#ff5500' : '#444444', 0.5 + Math.random() * 0.8, 1.4
    );
  }

  // Damage blast radius check on living entities
  players.forEach((sol) => {
    if (sol.isDead) return;
    const dist = Math.hypot(sol.x - gn.x, sol.z - gn.z);
    if (dist < 15) {
      const ratio = 1 - (dist / 15);
      const splashDamage = Math.round(92 * ratio);
      sol.health = Math.max(0, sol.health - splashDamage);

      if (sol.health <= 0) {
        sol.isDead = true;
        sol.deaths++;
        sol.revivableUntil = Date.now() + 18000;

        const killer = players.find(k => k.id === gn.ownerId);
        if (killer) {
          killer.kills++;
          killer.score += 1500; // grenade multiplier

          killFeed.unshift({
            id: Math.random().toString(),
            killerName: killer.name,
            killerTeam: killer.team,
            victimName: sol.name,
            victimTeam: sol.team,
            weaponName: 'M15 Grenade',
            timestamp: Date.now()
          });
        }
      }
    }
  });
}

// Objective conquest capture ticks
function updateObjectivesControl(delta: number) {
  objectives.forEach((obj) => {
    // Audit living presence
    let alliesIn = 0;
    let enemiesIn = 0;

    players.forEach((p) => {
      if (p.isDead) return;
      const dist = Math.hypot(p.x - obj.x, p.z - obj.z);
      if (dist < obj.radius) {
        if (p.team === 'Allies') alliesIn++;
        else enemiesIn++;
      }
    });

    obj.alliesCount = alliesIn;
    obj.enemiesCount = enemiesIn;

    // Tick capture progress
    const rate = 14 * delta; // speed percentage captured per tick
    if (alliesIn > 0 && enemiesIn === 0) {
      obj.captureProgress = Math.min(100, obj.captureProgress + rate);
    } else if (enemiesIn > 0 && alliesIn === 0) {
      obj.captureProgress = Math.max(-100, obj.captureProgress - rate);
    }

    // Capture boundary threshold resolutions
    const previousTeam = obj.controllingTeam;
    if (obj.captureProgress >= 90) {
      obj.controllingTeam = 'Allies';
    } else if (obj.captureProgress <= -90) {
      obj.controllingTeam = 'Enemies';
    } else if (Math.abs(obj.captureProgress) < 25) {
      obj.controllingTeam = 'Neutral';
    }

    // Reward points on control change
    if (obj.controllingTeam !== previousTeam && obj.controllingTeam !== 'Neutral') {
      const awardTeam = obj.controllingTeam;
      players.forEach((sol) => {
        if (sol.team === awardTeam && !sol.isDead) {
          const d = Math.hypot(sol.x - obj.x, sol.z - obj.z);
          if (d < obj.radius + 5) {
            sol.score += 250; // objective cap bonus
          }
        }
      });
    }

    // Update 3D banner cloth element color
    const bannerGroup = objectiveMeshes[obj.id];
    if (bannerGroup) {
      const banner = bannerGroup.getObjectByName("banner_cloth") as THREE.Mesh;
      if (banner) {
        const mat = banner.material as THREE.MeshBasicMaterial;
        if (obj.controllingTeam === 'Allies') mat.color.setHex(0x009bff);
        else if (obj.controllingTeam === 'Enemies') mat.color.setHex(0xff3300);
        else mat.color.setHex(0x888888);
      }

      // Update ring indicator color
      const ring = bannerGroup.getObjectByName("capture_ring") as THREE.Mesh;
      if (ring) {
        const ringMat = ring.material as THREE.MeshBasicMaterial;
        if (obj.controllingTeam === 'Allies') {
          ringMat.color.setHex(0x009bff);
        } else if (obj.controllingTeam === 'Enemies') {
          ringMat.color.setHex(0xff3300);
        } else {
          ringMat.color.setHex(0xbbbbbb);
        }
      }
    }
  });
}

// -------------------------------------------------------------
// BOT AI SQUAD BEHAVIORS - Uses cover, patrols objectives, shoots targets, drop medical syringe assists
// -------------------------------------------------------------
function updateAISoldier(sol: Soldier, delta: number, gameTimeNow: number) {
  if (sol.isDead) return;

  // Track position to detect if bots get stuck against walls / buildings / trenches
  if (sol.aiState !== 'aiming_and_shooting') {
    if (sol.lastMovedX === undefined) sol.lastMovedX = sol.x;
    if (sol.lastMovedZ === undefined) sol.lastMovedZ = sol.z;
    if (sol.stuckTime === undefined) sol.stuckTime = 0;

    const distMoved = Math.hypot(sol.x - sol.lastMovedX, sol.z - sol.lastMovedZ);
    // If the soldier is in a moving state but not making progress
    if ((sol.aiState === 'moving_to_objective' || sol.aiState === 'taking_cover' || sol.aiState === 'patrolling') && distMoved < 0.15) {
      sol.stuckTime += delta;
    } else {
      sol.stuckTime = 0;
      sol.lastMovedX = sol.x;
      sol.lastMovedZ = sol.z;
    }

    // After 1.0 seconds of being stuck, perform unstuck nudge and re-route
    if (sol.stuckTime > 1.0) {
      sol.stuckTime = 0;
      sol.aiState = 'idle';
      sol.pathPoints = [];
      sol.currentPathIdx = 0;
      
      // Slight pushback & randomize looking slightly to squeeze past obstacles
      const escapeAngle = sol.rotation + Math.PI + (Math.random() - 0.5) * Math.PI * 0.5;
      sol.x += Math.cos(escapeAngle) * 3.5;
      sol.z += Math.sin(escapeAngle) * 3.5;
      
      // Keep within map boundaries
      sol.x = Math.max(-150, Math.min(150, sol.x));
      sol.z = Math.max(-150, Math.min(150, sol.z));
    }
  }

  // Periodic pathfinder refreshing for tracking dynamic targets
  if (sol.lastPathRecalcTime === undefined) sol.lastPathRecalcTime = 0;
  sol.lastPathRecalcTime += delta;
  if (sol.lastPathRecalcTime > 3.0) {
    sol.lastPathRecalcTime = 0;
    if (sol.aiState === 'moving_to_objective') {
      sol.aiState = 'idle';
      sol.pathPoints = [];
      sol.currentPathIdx = 0;
    }
  }

  // 1. Core periodic state machine decision loop (Every 500ms for computing efficiency)
  if (gameTimeNow - sol.lastDecisionTime > 500) {
    sol.lastDecisionTime = gameTimeNow;
    executeAIDecisionMatrix(sol);
  }

  // 2. Perform moving path kinematics
  let hasPathMove = false;
  let targetNodeX = sol.x;
  let targetNodeZ = sol.z;

  if (sol.aiState === 'taking_cover' && sol.coverPosition) {
    targetNodeX = sol.coverPosition.x;
    targetNodeZ = sol.coverPosition.z;
    hasPathMove = true;
    sol.isSprinting = true; // sprint to cover!
  } else if (sol.pathPoints.length > 0 && sol.currentPathIdx < sol.pathPoints.length) {
    const pt = sol.pathPoints[sol.currentPathIdx];
    targetNodeX = pt.x;
    targetNodeZ = pt.z;
    hasPathMove = true;

    // Check arrival at current path list node
    const dist = Math.hypot(sol.x - targetNodeX, sol.z - targetNodeZ);
    if (dist < 2.0) {
      sol.currentPathIdx++;
    }
  }

  const originalX = sol.x;
  const originalZ = sol.z;

  if (hasPathMove && sol.aiState !== 'aiming_and_shooting') {
    const angle = Math.atan2(targetNodeZ - sol.z, targetNodeX - sol.x);
    sol.rotation = angle; // look facing direction of progress

    let currentSpeed = sol.speed;
    if (sol.isCrouching) currentSpeed *= 0.45;
    else if (sol.isProne) currentSpeed *= 0.22;
    else if (sol.isSprinting) currentSpeed *= 1.45;

    sol.x += Math.cos(angle) * currentSpeed * delta;
    sol.z += Math.sin(angle) * currentSpeed * delta;

    // Animate limbs swinging using standard sin curves!
    const mesh = soldierMeshes[sol.id];
    if (mesh) {
      const t = gameTimeNow * 0.009 * (sol.isSprinting ? 1.6 : 1.0);
      const armL = mesh.getObjectByName("limb_arm_left");
      const armR = mesh.getObjectByName("limb_arm_right");
      const legL = mesh.getObjectByName("limb_leg_left");
      const legR = mesh.getObjectByName("limb_leg_right");

      if (armL) armL.rotation.x = Math.sin(t) * 0.6 - 0.3;
      if (armR) armR.rotation.x = -Math.sin(t) * 0.6 - 0.5;
      if (legL) legL.rotation.x = -Math.sin(t) * 0.6;
      if (legR) legR.rotation.x = Math.sin(t) * 0.6;
    }

    solveCollisions(sol, originalX, originalZ);
    sol.y = getFloorHeight(sol.x, sol.z, sol.y);
  }

  // 3. Firing mechanic ticks for bots
  if (sol.aiState === 'aiming_and_shooting' && sol.targetSoldierId) {
    const target = players.find(p => p.id === sol.targetSoldierId);
    if (target && !target.isDead) {
      // Face target directly
      const eyeOffset = target.isProne ? 0.45 : target.isCrouching ? 0.95 : 1.7;
      const angle = Math.atan2(target.z - sol.z, target.x - sol.x);
      sol.rotation = angle;

      const deltaY = target.y + eyeOffset - (sol.y + 1.6);
      sol.aimRotationX = Math.atan2(deltaY, Math.hypot(target.x - sol.x, target.z - sol.z));

      // Trigger shots based on weapon parameters
      const wep = sol.primaryWeapon;
      if (gameTimeNow - sol.lastShotTime > wep.fireRate + Math.random() * 200) {
        sol.lastShotTime = gameTimeNow;
        executeAISoldierShot(sol, target);
      }
    }
  }
}

// Complex tactical squad decision matrix
function executeAIDecisionMatrix(sol: Soldier) {
  // If health is critically low, take cover and deploy gear!
  if (sol.health < 32 && sol.aiState !== 'taking_cover') {
    const nearestObstacle = findClosestTacticalObstacle(sol);
    if (nearestObstacle) {
      sol.aiState = 'taking_cover';
      sol.coverPosition = { x: nearestObstacle.x, z: nearestObstacle.z };
      sol.isCrouching = true;
      return;
    }
  }

  // Medical syringe retrieval assist check for Medic classes
  if (sol.classType === 'Medic' && Math.random() > 0.3) {
    const downedAlly = players.find(p => p.isDead && p.team === sol.team && Date.now() < p.revivableUntil);
    if (downedAlly) {
      sol.aiState = 'reviving';
      sol.targetSoldierId = downedAlly.id;
      generateAIPathWay(sol, downedAlly.x, downedAlly.z);
      playMedicBark(sol.team === 'Allies');
      return;
    }
  }

  // Combat target scan targets in range
  const visibleEnemy = findNearestEnemyTarget(sol, sol.primaryWeapon.range);
  if (visibleEnemy) {
    sol.aiState = 'aiming_and_shooting';
    sol.targetSoldierId = visibleEnemy.id;
    sol.isSprinting = false;
    
    // Low probability to crouch when firing to improve bot profile defence
    if (Math.random() > 0.72) sol.isCrouching = true;
    return;
  }

  // Reviving logic arrival check
  if (sol.aiState === 'reviving' && sol.targetSoldierId) {
    const ally = players.find(p => p.id === sol.targetSoldierId);
    if (ally && ally.isDead) {
      const dist = Math.hypot(sol.x - ally.x, sol.z - ally.z);
      if (dist < 4.0) {
        // Successful revive syringe delivery!
        ally.isDead = false;
        ally.health = 45; // half heal
        playReviveSound();
        spawnParticle('revive_flash', ally.x, ally.y, ally.z, 0, 3, 0, '#00ffaa', 0.4, 0.95);
        
        // Reset states
        sol.aiState = 'idle';
        sol.targetSoldierId = null;
      }
    } else {
      sol.aiState = 'idle';
    }
    return;
  }

  // Default path patrol objectives or aggressive player/ally hunting
  if (sol.aiState === 'idle' || sol.pathPoints.length === 0 || sol.currentPathIdx >= sol.pathPoints.length) {
    let targetX = 0;
    let targetZ = 0;
    let huntMode = false;

    // Enemies aggressively hunt down the human player or Allied soldiers
    if (sol.team === 'Enemies' && Math.random() < 0.85) {
      const playerObj = players.find(p => p.id === 'player');
      if (playerObj && !playerObj.isDead) {
        targetX = playerObj.x;
        targetZ = playerObj.z;
        huntMode = true;
      } else {
        // Hunt the closest living Allied soldier
        const alliesList = players.filter(p => p.team === 'Allies' && !p.isDead);
        if (alliesList.length > 0) {
          const nearestAlly = alliesList.reduce((prev, curr) => {
            const d1 = Math.hypot(prev.x - sol.x, prev.z - sol.z);
            const d2 = Math.hypot(curr.x - sol.x, curr.z - sol.z);
            return d1 < d2 ? prev : curr;
          });
          targetX = nearestAlly.x;
          targetZ = nearestAlly.z;
          huntMode = true;
        }
      }
    }

    if (huntMode) {
      sol.aiState = 'moving_to_objective';
      sol.targetObjectiveId = null;
      // Scatter slightly so they spread out beautifully
      const ox = targetX + (Math.random() - 0.5) * 10;
      const oz = targetZ + (Math.random() - 0.5) * 10;
      generateAIPathWay(sol, ox, oz);
      sol.isSprinting = true; // Always sprint when hunting!
      sol.isCrouching = false;
    } else {
      // Pick standard contested objective point to march
      const openObjectives = objectives.filter(o => o.controllingTeam !== sol.team);
      const targetObj = openObjectives.length > 0 
        ? openObjectives[Math.floor(Math.random() * openObjectives.length)]
        : objectives[Math.floor(Math.random() * objectives.length)];

      sol.aiState = 'moving_to_objective';
      sol.targetObjectiveId = targetObj.id;
      
      // Add minor target coordinate offsets so they disperse beautifully
      const ox = targetObj.x + (Math.random() - 0.5) * 16;
      const oz = targetObj.z + (Math.random() - 0.5) * 16;
      generateAIPathWay(sol, ox, oz);

      sol.isSprinting = Math.random() > 0.4;
      sol.isCrouching = false;
    }
  }
}

function findNearestEnemyTarget(sol: Soldier, maxRange: number): Soldier | null {
  let closest: Soldier | null = null;
  let minDist = maxRange;

  players.forEach((other) => {
    if (other.isDead || other.team === sol.team) return;
    const dist = Math.hypot(other.x - sol.x, other.z - sol.z);
    if (dist < minDist) {
      minDist = dist;
      closest = other;
    }
  });

  return closest;
}

function findClosestTacticalObstacle(sol: Soldier): CollidableObj | null {
  let closest: CollidableObj | null = null;
  let minDist = 35.0;

  obstacles.forEach((obs) => {
    const d = Math.hypot(obs.x - sol.x, obs.z - sol.z);
    if (d < minDist) {
      minDist = d;
      closest = obs;
    }
  });

  return closest;
}

function generateAIPathWay(sol: Soldier, tx: number, tz: number) {
  sol.pathPoints = [];
  sol.currentPathIdx = 0;

  // Break straight lines with dynamic intermediates to bypass buildings
  const cx = sol.x;
  const cz = sol.z;
  const steps = 3;

  for (let i = 1; i <= steps; i++) {
    const ratio = i / steps;
    const px = cx + (tx - cx) * ratio + (Math.random() - 0.5) * 12;
    const pz = cz + (tz - cz) * ratio + (Math.random() - 0.5) * 12;
    sol.pathPoints.push({ x: px, z: pz });
  }
}

function executeAISoldierShot(sol: Soldier, target: Soldier) {
  playWeaponSound(sol.primaryWeapon.type);

  // Muzzle flash particle trigger
  const muzzleX = sol.x + Math.cos(sol.rotation) * 1.5;
  const muzzleZ = sol.z + Math.sin(sol.rotation) * 1.5;
  const muzzleY = sol.y + 1.2;

  spawnParticle('spark', muzzleX, muzzleY, muzzleZ, 0, 1, 0, '#ffa500', 0.15, 0.3);

  // Bullet trajectories
  const angle = sol.rotation + (Math.random() - 0.5) * (1.2 - sol.primaryWeapon.accuracy) * 0.15;
  const vx = Math.cos(angle) * BULLET_SPEED;
  const vy = Math.sin(sol.aimRotationX) * BULLET_SPEED;
  const vz = Math.sin(angle) * BULLET_SPEED;

  bullets.push({
    id: Math.random().toString(),
    x: muzzleX,
    y: muzzleY,
    z: muzzleZ,
    vx, vy, vz,
    ownerId: sol.id,
    team: sol.team,
    weaponType: sol.primaryWeapon.name,
    damage: sol.primaryWeapon.damage,
    gravityY: 0
  });
}

// Helper to calculate movement relative to camera look direction
function getRelativeMovement(inputX: number, inputZ: number, rotation: number): { x: number, z: number } {
  // inputX: right (+1) / left (-1)
  // inputZ: forward (-1) / backward (+1)
  // Forward look vector is (-sin(rotation), -cos(rotation))
  // Right look vector is (cos(rotation), -sin(rotation))
  const dx = inputX * Math.cos(rotation) + inputZ * Math.sin(rotation);
  const dz = inputX * (-Math.sin(rotation)) + inputZ * Math.cos(rotation);
  return { x: dx, z: dz };
}

// -------------------------------------------------------------
// PLAYER FPS MOVEMENT & JUMP FLUIDITY CORES
// -------------------------------------------------------------
function updatePlayerMovement(delta: number, player: Soldier) {
  if (player.isDead) {
    camera.position.set(player.x, 24, player.z + 14);
    camera.lookAt(player.x, 0, player.z);
    return;
  }

  // Smoothly blend looking direction (Yaw & Pitch) for realistic camera control and prevent overshooting/instability
  const lookLerpSpeed = 18; 
  const lerpFactor = Math.min(1.0, lookLerpSpeed * delta);
  player.rotation += (targetRotationY - player.rotation) * lerpFactor;
  player.aimRotationX += (targetRotationX - player.aimRotationX) * lerpFactor;

  const originalX = player.x;
  const originalZ = player.z;

  // Establish standard keyboard flags
  player.isCrouching = keysPressed['c'] || keysPressed['C'] || player.isCrouching;
  player.isProne = keysPressed['z'] || keysPressed['Z'] || player.isProne;
  
  if (keysPressed['shift'] || keysPressed['Shift'] || isSprintingState) {
    player.isSprinting = true;
    player.isCrouching = false;
    player.isProne = false;
  } else {
    player.isSprinting = false;
  }

  let speedMult = player.isProne ? 0.22 : player.isCrouching ? 0.45 : 1.0;
  if (player.isSprinting) speedMult *= 1.45;

  let moveX = 0;
  let moveZ = 0;

  if (keysPressed['w'] || keysPressed['W'] || keysPressed['ArrowUp']) moveZ -= 1;
  if (keysPressed['s'] || keysPressed['S'] || keysPressed['ArrowDown']) moveZ += 1;
  if (keysPressed['a'] || keysPressed['A'] || keysPressed['ArrowLeft']) moveX -= 1;
  if (keysPressed['d'] || keysPressed['D'] || keysPressed['ArrowRight']) moveX += 1;

  const speed = player.speed * speedMult * delta;

  // Kinematic calculations relative to player camera looking angles
  if (moveX !== 0 || moveZ !== 0) {
    // Normalize keyboard movement to avoid faster diagonal speeds
    const length = Math.hypot(moveX, moveZ);
    const normX = moveX / length;
    const normZ = moveZ / length;

    const relMove = getRelativeMovement(normX, normZ, player.rotation);
    player.x += relMove.x * speed;
    player.z += relMove.z * speed;
    
    // Bob weapons holding during movement
    weaponBobTime += delta * (player.isSprinting ? 15 : 9);
  } else if (mobileJoystickAngle !== null) {
    const inputX = Math.cos(mobileJoystickAngle);
    const inputZ = Math.sin(mobileJoystickAngle);

    const relMove = getRelativeMovement(inputX, inputZ, player.rotation);
    player.x += relMove.x * speed * mobileJoystickStrength;
    player.z += relMove.z * speed * mobileJoystickStrength;
    weaponBobTime += delta * 9 * mobileJoystickStrength;
  }

  // COLLISION CHECKS
  solveCollisions(player, originalX, originalZ);

  // HEIGHT PHYSICS (Vertical Gravity + Stairs Ramps + Jumping)
  const currentFloor = getFloorHeight(player.x, player.z);

  // Apply gravity force
  playerVelocityY -= GRAVITY * delta;
  playerY += playerVelocityY * delta;

  // Floor deck collision boundaries
  if (playerY <= currentFloor) {
    playerY = currentFloor;
    playerVelocityY = 0; // stop vertical descent
  }

  player.y = playerY;

  // Visual head crouching height lerp
  const eyeLvlOffset = player.isProne ? 0.4 : player.isCrouching ? 0.92 : 1.78;
  playerHeightOffset += (eyeLvlOffset - playerHeightOffset) * 12 * delta;

  // Dynamic Head Bobbing for ultimate realism while walking or running
  let bobValueY = 0;
  let bobValueX = 0;
  if ((moveX !== 0 || moveZ !== 0 || mobileJoystickAngle !== null) && !player.isDead) {
    const bobFreq = player.isSprinting ? 15 : player.isCrouching ? 7 : 10;
    const bobAmp = player.isSprinting ? 0.08 : player.isCrouching ? 0.022 : 0.045;
    bobValueY = Math.sin(weaponBobTime) * bobAmp;
    bobValueX = Math.cos(weaponBobTime * 0.5) * bobAmp * 0.4;
  }

  camera.position.set(
    player.x + bobValueX,
    player.y + playerHeightOffset + bobValueY,
    player.z
  );

  // -------------------------------------------------------------
  // ANIMATED WEAPON HANDS TRANSFORMATIONS (BOB, RECOIL, AIM ADS)
  // -------------------------------------------------------------
  if (fpsHandsGroup) {
    let targetX = 0;
    let targetY = 0;
    let targetZ = 0;

    let rotX = 0;
    let rotY = 0;
    let rotZ = 0;

    // Bobbing variables
    let bobX = 0;
    let bobY = 0;

    if (moveX !== 0 || moveZ !== 0 || mobileJoystickAngle !== null) {
      bobX = Math.cos(weaponBobTime * 0.5) * (player.isSprinting ? 0.04 : 0.015);
      bobY = Math.sin(weaponBobTime) * (player.isSprinting ? 0.03 : 0.012);
    }

    if (isAds) {
      // CENTER CAMERA ZOOM (Align iron sights directly down viewport center!)
      targetX = -0.22; // Centers the gun mesh offset (-0.22 + 0.22 = 0)
      targetY = -0.21; // Perfectly lines up iron sights
      targetZ = -0.36;
      rotX = 0;
      rotY = 0;
      rotZ = 0;
    } else if (player.isSprinting) {
      // Lower and swing firearm sideways during print sprint
      targetX = 0.12 + bobX;
      targetY = -0.45 + bobY;
      targetZ = -0.45;
      rotX = -0.35;
      rotY = -0.62;
      rotZ = -0.22;
    } else {
      // Standard idle holding offsets
      targetX = 0.18 + bobX;
      targetY = -0.25 + bobY;
      targetZ = -0.48;
      
      // Minor breathing bob
      rotY = Math.sin(performance.now() * 0.001) * 0.02;
    }

    // Dynamic Weapon Sway / Lag for authentic physics weight feel
    let swayX = (targetRotationX - player.aimRotationX) * 0.45;
    let swayY = (targetRotationY - player.rotation) * 0.45;
    swayX = THREE.MathUtils.clamp(swayX, -0.15, 0.15);
    swayY = THREE.MathUtils.clamp(swayY, -0.15, 0.15);

    targetX -= swayY * 0.15;
    targetY += swayX * 0.15;
    rotY += swayY * 0.3;
    rotX += swayX * 0.3;

    // Apply Snappy Recoil spring recovery using lerps
    weaponRecoilZ += (0 - weaponRecoilZ) * 14 * delta;
    weaponRecoilPitch += (0 - weaponRecoilPitch) * 15 * delta;

    targetZ += weaponRecoilZ;
    rotX += weaponRecoilPitch;

    // Slide-pull recoil animation for pistol slider mesh
    const gunMesh = fpsHandsGroup.getObjectByName("first_person_gun_mesh");
    if (gunMesh) {
      const slide = gunMesh.getObjectByName("pistol_slide_mesh");
      if (slide) {
        // Slide slides back based on negative weaponRecoilZ!
        // We set slide's relative Z translation (slide starts at z = -0.05)
        slide.position.z = -0.05 + weaponRecoilZ * 0.38;
      }
    }

    // Apply reload lower/raise visual states
    if (reloadTimer > 0 && activeReloadDuration > 0) {
      const reloadRatio = (reloadTimer) / activeReloadDuration; // 1 to 0
      
      if (reloadRatio > 0.6) {
        // Step 1: Lower the firearm
        const lerpCo = (reloadRatio - 0.6) / 0.4; // 1 to 0
        targetY -= 0.6 * lerpCo;
        rotX -= 0.8 * lerpCo;
      } else if (reloadRatio > 0.25) {
        // Step 2: Slot in ammo (Lowered position)
        targetY -= 0.6;
        rotX -= 0.8;
        // Minor dynamic hand shake
        targetX += Math.sin(reloadTimer * 0.02) * 0.015;
      } else {
        // Step 3: Raise back up
        const lerpCo = reloadRatio / 0.25; // 1 to 0
        targetY -= 0.6 * lerpCo;
        rotX -= 0.8 * lerpCo;
      }
    }

    // Smooth transition interpolations
    fpsHandsGroup.position.x += (targetX - fpsHandsGroup.position.x) * 12 * delta;
    fpsHandsGroup.position.y += (targetY - fpsHandsGroup.position.y) * 12 * delta;
    fpsHandsGroup.position.z += (targetZ - fpsHandsGroup.position.z) * 12 * delta;

    fpsHandsGroup.rotation.x += (rotX - fpsHandsGroup.rotation.x) * 12 * delta;
    fpsHandsGroup.rotation.y += (rotY - fpsHandsGroup.rotation.y) * 12 * delta;
    fpsHandsGroup.rotation.z += (rotZ - fpsHandsGroup.rotation.z) * 12 * delta;
  }

  // Camera looking vectors
  const lookDir = new THREE.Vector3(0, 0, -1);
  lookDir.applyEuler(new THREE.Euler(player.aimRotationX, player.rotation, 0, 'YXZ'));
  
  const targetLookCenter = new THREE.Vector3().copy(camera.position).add(lookDir);
  camera.lookAt(targetLookCenter);

  // Weapon reload timeout trigger
  if (reloadTimer > 0) {
    reloadTimer -= delta * 1000;
    if (reloadTimer <= 0) {
      reloadTimer = 0;
      if (activeReloadWep) {
        const space = activeReloadWep.clipSize - activeReloadWep.ammoInClip;
        const fill = Math.min(space, activeReloadWep.ammoMax);
        activeReloadWep.ammoInClip += fill;
        activeReloadWep.ammoMax -= fill;
      }
      activeReloadWep = null;
    }
  }
}

// -------------------------------------------------------------
// CORE HANDLER TRIGGERS EXPORTS (BOUNDS TO MOBILE AND KEYBOARD BUTTONS)
// -------------------------------------------------------------
export function playerShoot() {
  const player = players.find(p => p.id === 'player');
  if (!player || player.isDead || reloadTimer > 0) return;

  const wep = player.activeWeaponIndex === 0 ? player.primaryWeapon : player.secondaryWeapon;
  if (wep.ammoInClip <= 0) {
    playerReload();
    return;
  }

  const now = Date.now();
  if (now - lastShotTime < wep.fireRate) return;
  lastShotTime = now;

  wep.ammoInClip--;
  playWeaponSound(wep.type);

  // SNAPPY WEAPON RECOIL TRIGGER
  weaponRecoilZ = -0.32;
  weaponRecoilPitch = wep.recoilSeed * 0.08;
  
  // Dynamic camera shake!
  player.aimRotationX += wep.recoilSeed * 0.008;

  // FLASH MUZZLE TRIGGERS
  muzzleFlashTimer = 0.05; // active 50ms
  (fpsMuzzleFlash.material as THREE.MeshBasicMaterial).opacity = 1.0;
  fpsMuzzleFlash.rotation.z = Math.random() * Math.PI;
  fpsFlashLight.intensity = 2.4;

  const lookDir = new THREE.Vector3(0, 0, -1);
  lookDir.applyEuler(new THREE.Euler(player.aimRotationX, player.rotation, 0, 'YXZ'));

  // Project bullet entity
  const tipOffset = new THREE.Vector3(0.2, -0.22, -1.2);
  tipOffset.applyEuler(new THREE.Euler(player.aimRotationX, player.rotation, 0, 'YXZ'));
  const bX = player.x + tipOffset.x;
  const bY = player.y + playerHeightOffset + tipOffset.y;
  const bZ = player.z + tipOffset.z;

  const vx = lookDir.x * BULLET_SPEED;
  const vy = lookDir.y * BULLET_SPEED;
  const vz = lookDir.z * BULLET_SPEED;

  bullets.push({
    id: Math.random().toString(),
    x: bX,
    y: bY,
    z: bZ,
    vx, vy, vz,
    ownerId: 'player',
    team: 'Allies',
    weaponType: wep.name,
    damage: wep.damage,
    gravityY: 0
  });
}

export function playerReload() {
  const player = players.find(p => p.id === 'player');
  if (!player || player.isDead || reloadTimer > 0) return;

  const wep = player.activeWeaponIndex === 0 ? player.primaryWeapon : player.secondaryWeapon;
  if (wep.ammoInClip === wep.clipSize || wep.ammoMax <= 0) return;

  // Trigger reloading countdown (Rifles = slow 1.8s, Pistols = 1.2s)
  reloadTimer = wep.type === 'rifle' || wep.type === 'sniper_rifle' ? 1800 : 1300;
  activeReloadDuration = reloadTimer;
  activeReloadWep = wep;
}

export function cyclePlayerWeapon() {
  const player = players.find(p => p.id === 'player');
  if (!player || player.isDead || reloadTimer > 0) return;

  player.activeWeaponIndex = player.activeWeaponIndex === 0 ? 1 : 0;
  const wep = player.activeWeaponIndex === 0 ? player.primaryWeapon : player.secondaryWeapon;
  
  if (isAds) togglePlayerAds(false);

  // Transition FP model meshes smoothly
  rebuildFpsWeaponMeshes(wep.type);
}

export function playerThrowGrenade() {
  const player = players.find(p => p.id === 'player');
  if (!player || player.isDead || player.grenadesCount <= 0) return;

  const now = Date.now();
  if (now - lastGrenadeTime < 1800) return;
  lastGrenadeTime = now;

  player.grenadesCount--;
  playGrenadeThreatSound();

  const lookDir = new THREE.Vector3(0, 0, -1);
  lookDir.applyEuler(new THREE.Euler(player.aimRotationX, player.rotation, 0, 'YXZ'));

  // Throw projectile vector
  const gSpeed = 22.0;

  grenades.push({
    id: Math.random().toString(),
    x: player.x,
    y: player.y + playerHeightOffset,
    z: player.z,
    vx: lookDir.x * gSpeed,
    vy: Math.max(2, lookDir.y * gSpeed + 6.0), // give upward arc
    vz: lookDir.z * gSpeed,
    ownerId: 'player',
    team: 'Allies',
    timer: 2.3
  });
}

export function togglePlayerAds(on: boolean) {
  isAds = on;
  const player = players.find(p => p.id === 'player');
  if (player) {
    const wep = player.activeWeaponIndex === 0 ? player.primaryWeapon : player.secondaryWeapon;
    targetFov = on ? wep.zoomFov : 70;
  }
}

export function playerCrouchToggle() {
  const player = players.find(p => p.id === 'player');
  if (!player || player.isDead) return;

  player.isCrouching = !player.isCrouching;
  player.isProne = false;
}

export function playerProneToggle() {
  const player = players.find(p => p.id === 'player');
  if (!player || player.isDead) return;

  player.isProne = !player.isProne;
  player.isCrouching = false;
}

export function playerJump() {
  const player = players.find(p => p.id === 'player');
  if (!player || player.isDead) return;

  const currentFloor = getFloorHeight(player.x, player.z);
  // Only allow jumping when grounded
  if (playerY <= currentFloor + 0.1) {
    playerVelocityY = 6.0; // dynamic upward thrust
    player.isCrouching = false;
    player.isProne = false;
  }
}

export function playerSprintToggle(on: boolean) {
  isSprintingState = on;
}

// -------------------------------------------------------------
// MAIN THREE.JS APPLET INITIALIZER
// -------------------------------------------------------------
export function initGame(
  container: HTMLDivElement,
  selectedClass: SoldierClass,
  weather: 'rainy_mist' | 'mud_storm' | 'clear_sunset',
  spawnLocation: string,
  onHUDCallback: typeof onUpdateHUD
) {
  active = true;
  onUpdateHUD = onHUDCallback;

  while (container.firstChild) {
    container.removeChild(container.firstChild);
  }

  // 1. Scene setup
  scene = new THREE.Scene();
  
  // Set atmospheric sky slate grey-sepia look
  const bgColor = weather === 'clear_sunset' ? 0x988a75 : weather === 'mud_storm' ? 0x3d372d : 0x4d5153;
  scene.background = new THREE.Color(bgColor);
  scene.fog = new THREE.FogExp2(bgColor, weather === 'clear_sunset' ? 0.004 : 0.012);

  // 2. Camera setup
  camera = new THREE.PerspectiveCamera(70, container.clientWidth / container.clientHeight, 0.1, 650);
  camera.position.set(-110, 2, 40);
  scene.add(camera);

  // 3. Renderer setup - High efficiency rendering optimizations for smooth mobile FPS (60+)
  renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setSize(container.clientWidth, container.clientHeight);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.15));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  container.appendChild(renderer.domElement);

  // Set up high-performance resize observer for modern responsive scaling
  const resizeObserver = new ResizeObserver((entries) => {
    for (let entry of entries) {
      if (!active) return;
      const width = entry.contentRect.width || container.clientWidth;
      const height = entry.contentRect.height || container.clientHeight;
      if (renderer) {
        renderer.setSize(width, height, false);
      }
      if (camera) {
        camera.aspect = width / height;
        camera.updateProjectionMatrix();
      }
    }
  });
  resizeObserver.observe(container);

  // 4. Ambient and Hemisphere lighting
  const hemiLight = new THREE.HemisphereLight(0xffffff, 0x333333, weather === 'clear_sunset' ? 1.1 : 0.5);
  hemiLight.position.set(0, 100, 0);
  scene.add(hemiLight);

  // Direct sun highlights
  const sunLight = new THREE.DirectionalLight(weather === 'clear_sunset' ? 0xf4e1cb : 0x727a7c, 1.3);
  sunLight.position.set(80, 120, -50);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.width = 1024;
  sunLight.shadow.mapSize.height = 1024;
  sunLight.shadow.camera.near = 0.5;
  sunLight.shadow.camera.far = 400;
  sunLight.shadow.bias = -0.0006;      // Prevent shadow acne causing entire floor to black out
  sunLight.shadow.normalBias = 0.04;    // Smooth shadow borders on low-poly or large planes
  const d = 160;
  sunLight.shadow.camera.left = -d;
  sunLight.shadow.camera.right = d;
  sunLight.shadow.camera.top = d;
  sunLight.shadow.camera.bottom = -d;
  scene.add(sunLight);

  // 5. Build procedural battlefield map geometries & flags
  setupBattlefieldMap();
  setupObjectiveFlags();

  // 6. Spawn Soldier entities
  initializeAllSoldiers(selectedClass, spawnLocation);
  const playEntity = players.find(x => x.id === 'player');
  if (playEntity) {
    targetRotationY = playEntity.rotation;
    targetRotationX = playEntity.aimRotationX;
  }

  // 7. Setup first-person hands and gun visual overlays!
  setupFirstPersonVisuals();

  // 8. Bullet visuals
  const lineGeo = new THREE.BufferGeometry();
  const lineMat = new THREE.LineBasicMaterial({
    vertexColors: true,
    linewidth: 2.0,
    transparent: true,
    opacity: 0.95
  });
  bulletLineMeshes = new THREE.LineSegments(lineGeo, lineMat);
  scene.add(bulletLineMeshes);

  // 9. Rain climatology particles
  const rainCount = 500;
  const rainGeo = new THREE.BufferGeometry();
  rainPositions = new Float32Array(rainCount * 3);
  for (let i = 0; i < rainCount * 3; i += 3) {
    rainPositions[i] = (Math.random() - 0.5) * 160;
    rainPositions[i + 1] = Math.random() * 50;
    rainPositions[i + 2] = (Math.random() - 0.5) * 160;
  }
  rainGeo.setAttribute('position', new THREE.BufferAttribute(rainPositions, 3));
  const rMat = new THREE.PointsMaterial({
    color: 0x93a2b0,
    size: 0.16,
    transparent: true,
    opacity: weather === 'clear_sunset' ? 0 : 0.65
  });
  rainMesh = new THREE.Points(rainGeo, rMat);
  scene.add(rainMesh);

  // Mouse camera controllers when pointerlock is captured
  const handleMouseMove = (e: MouseEvent) => {
    if (document.pointerLockElement !== container) return;

    const p = players.find(x => x.id === 'player');
    if (!p || p.isDead) return;

    const scale = isAds ? 0.0008 : 0.0018;
    targetRotationY -= e.movementX * scale;
    targetRotationX = Math.max(
      -Math.PI / 2.2,
      Math.min(THREE.MathUtils.degToRad(82), targetRotationX - e.movementY * scale)
    );
  };
  container.addEventListener('mousemove', handleMouseMove);

  // Keyboard binding arrays
  const kd = (e: KeyboardEvent) => {
    keysPressed[e.key] = true;
    keysPressed[e.code] = true;
    keysPressed[e.key.toLowerCase()] = true;

    // Swap numerical items switcher
    if (e.key === '1') {
      const p = players.find(x => x.id === 'player');
      if (p && p.activeWeaponIndex !== 0) {
        cyclePlayerWeapon();
      }
    } else if (e.key === '2') {
      const p = players.find(x => x.id === 'player');
      if (p && p.activeWeaponIndex !== 1) {
        cyclePlayerWeapon();
      }
    } else if (e.key === 'r' || e.key === 'R') {
      playerReload();
    } else if (e.key === 'g' || e.key === 'G') {
      playerThrowGrenade();
    } else if (e.key === 'c' || e.key === 'C') {
      playerCrouchToggle();
    } else if (e.key === 'z' || e.key === 'Z') {
      playerProneToggle();
    } else if (e.key === ' ' || e.key === 'Spacebar') {
      playerJump();
    }
  };

  const ku = (e: KeyboardEvent) => {
    keysPressed[e.key] = false;
    keysPressed[e.code] = false;
    keysPressed[e.key.toLowerCase()] = false;
  };

  window.addEventListener('keydown', kd);
  window.addEventListener('keyup', ku);

  // Drag to look around fallback when pointerlock is blocked in an iframe
  let isDraggingLook = false;
  let lastDragMouseX = 0;
  let lastDragMouseY = 0;

  const dragMd = (e: MouseEvent) => {
    if (document.pointerLockElement !== container) {
      isDraggingLook = true;
      lastDragMouseX = e.clientX;
      lastDragMouseY = e.clientY;
      initAudioContext();
    }
  };

  const dragMm = (e: MouseEvent) => {
    if (isDraggingLook && document.pointerLockElement !== container) {
      const p = players.find(x => x.id === 'player');
      if (!p || p.isDead) return;

      const dx = e.clientX - lastDragMouseX;
      const dy = e.clientY - lastDragMouseY;
      lastDragMouseX = e.clientX;
      lastDragMouseY = e.clientY;

      const scale = isAds ? 0.0015 : 0.0035;
      targetRotationY -= dx * scale;
      targetRotationX = Math.max(
        -Math.PI / 2.2,
        Math.min(THREE.MathUtils.degToRad(82), targetRotationX - dy * scale)
      );
    }
  };

  const dragMu = () => {
    isDraggingLook = false;
  };

  container.addEventListener('mousedown', dragMd);
  window.addEventListener('mousemove', dragMm);
  window.addEventListener('mouseup', dragMu);

  // Modern screen-wide Touch Look fallback controls for mobile devices (drag anywhere on non-joystick screen areas to look/turn)
  let isTouchingLook = false;
  let lastTouchX = 0;
  let lastTouchY = 0;
  let lookTouchId: number | null = null;

  const ts = (e: TouchEvent) => {
    if (lookTouchId === null && e.changedTouches.length > 0) {
      const touch = e.changedTouches[0];
      // Exclude left-side touches (below 35% of width) which belong to the joystick zone
      if (touch.clientX > window.innerWidth * 0.35) {
        isTouchingLook = true;
        lookTouchId = touch.identifier;
        lastTouchX = touch.clientX;
        lastTouchY = touch.clientY;
        initAudioContext();
      }
    }
  };

  const tm = (e: TouchEvent) => {
    if (isTouchingLook && lookTouchId !== null) {
      const touch = Array.from(e.touches).find(t => t.identifier === lookTouchId);
      if (touch) {
        const p = players.find(x => x.id === 'player');
        if (!p || p.isDead) return;

        const dx = touch.clientX - lastTouchX;
        const dy = touch.clientY - lastTouchY;
        lastTouchX = touch.clientX;
        lastTouchY = touch.clientY;

        const scale = isAds ? 0.0035 : 0.0084; // responsive look factor
        targetRotationY -= dx * scale;
        targetRotationX = Math.max(
          -Math.PI / 2.2,
          Math.min(THREE.MathUtils.degToRad(82), targetRotationX - dy * scale)
        );
      }
    }
  };

  const te = (e: TouchEvent) => {
    if (lookTouchId !== null) {
      const hasEnded = Array.from(e.changedTouches).some(t => t.identifier === lookTouchId);
      if (hasEnded) {
        isTouchingLook = false;
        lookTouchId = null;
      }
    }
  };

  container.addEventListener('touchstart', ts, { passive: true });
  container.addEventListener('touchmove', tm, { passive: true });
  container.addEventListener('touchend', te, { passive: true });
  container.addEventListener('touchcancel', te, { passive: true });

  // Fire triggers via primary click, zoom via right click
  let isMouseDown = false;
  const md = (e: MouseEvent) => {
    if (document.pointerLockElement !== container) {
      container.requestPointerLock();
      initAudioContext();
      
      // Even if pointerlock is not active/blocked, let them fire or zoom instantly!
      if (e.button === 0) {
        isMouseDown = true;
        playerShoot();
      } else if (e.button === 2) {
        togglePlayerAds(true);
      }
      return;
    }
    
    if (e.button === 0) {
      isMouseDown = true;
      playerShoot();
    } else if (e.button === 2) {
      togglePlayerAds(true);
    }
  };

  const mu = (e: MouseEvent) => {
    if (document.pointerLockElement !== container) {
      if (e.button === 0) {
        isMouseDown = false;
      } else if (e.button === 2) {
        togglePlayerAds(false);
      }
      return;
    }

    if (e.button === 0) {
      isMouseDown = false;
    } else if (e.button === 2) {
      togglePlayerAds(false);
    }
  };

  container.addEventListener('mousedown', md);
  window.addEventListener('mouseup', mu);

  // Setup main gameloop clock
  let lastTime = performance.now();
  let frameCount = 0;
  let fpsLastTime = performance.now();
  let currentFps = 60;

  const tick = () => {
    if (!active) return;
    requestAnimationFrame(tick);

    frameCount++;
    const fpsNow = performance.now();
    if (fpsNow >= fpsLastTime + 1000) {
      currentFps = Math.round((frameCount * 1000) / (fpsNow - fpsLastTime));
      frameCount = 0;
      fpsLastTime = fpsNow;
    }

    const now = performance.now();
    const delta = Math.min(0.06, (now - lastTime) / 1000); // capped friction delta
    lastTime = now;

    const gameTimeNow = Date.now();

    // Weather translation - Highly optimized zero CPU overhead rain translation centered near the player!
    if (weather !== 'clear_sunset' && rainMesh) {
      const p = players.find(x => x.id === 'player');
      const px = p ? p.x : 0;
      const pz = p ? p.z : 0;
      
      // Keep rain centered around player x/z
      rainMesh.position.x = px;
      rainMesh.position.z = pz;
      
      // Translate the rain points down smoothly as a single system
      rainMesh.position.y -= delta * 34;
      if (rainMesh.position.y < -35) {
        rainMesh.position.y = 15; // wrap height offset smoothly
      }
    }

    // Capture objectives ticker audits
    updateObjectivesControl(delta);

    // Update active visual fx particles
    updateVisualParticles(delta);

    // Update bullets
    updateBullets(delta);

    // Update Grenades
    updateGrenades(delta);

    // Handle Automatic Respawning for dead soldiers (AI Allies, Enemies and the player)
    players.forEach((sol) => {
      if (sol.isDead) {
        // Super exciting and fast respawn delay of 3 seconds for both player and AI so that they return quickly
        const respawnDelay = 3000;
        const timeSinceDeath = Date.now() - (sol.revivableUntil - 18000);
        if (timeSinceDeath >= respawnDelay) {
          sol.isDead = false;
          sol.health = 100;
          
          // Refill ammunition and gear
          sol.primaryWeapon.ammoInClip = sol.primaryWeapon.clipSize;
          sol.secondaryWeapon.ammoInClip = sol.secondaryWeapon.clipSize;
          sol.grenadesCount = 3;
          
          // Reset status states
          sol.aiState = 'idle';
          sol.pathPoints = [];
          sol.currentPathIdx = 0;
          sol.targetObjectiveId = null;
          sol.targetSoldierId = null;
          sol.coverPosition = null;
          sol.isCrouching = false;
          sol.isProne = false;
          sol.isSprinting = false;

          // Re-locate to base spawn areas
          if (sol.team === 'Allies') {
            sol.x = -60 + (Math.random() - 0.5) * 35;
            sol.z = 20 + (Math.random() - 0.5) * 35;
          } else {
            sol.x = 60 + (Math.random() - 0.5) * 35;
            sol.z = -20 + (Math.random() - 0.5) * 35;
          }
          sol.y = getFloorHeight(sol.x, sol.z);
          sol.rotation = sol.team === 'Allies' ? 0 : Math.PI;

          // If it is the user player, align their velocity and camera target variables
          if (sol.isPlayer) {
            playerY = sol.y;
            playerVelocityY = 0;
            targetRotationY = sol.rotation;
            targetRotationX = 0;
            // Display clean message
            killFeed.unshift({
              id: Math.random().toString(),
              killerName: 'الدعم العسكري',
              killerTeam: 'Allies',
              victimName: 'لقد قمت بإعادة الانتشار بنجاح',
              victimTeam: 'Allies',
              weaponName: '🪂 انتشار جديد',
              timestamp: Date.now()
            });
          } else {
            // Push standard AI respawn feed entry
            killFeed.unshift({
              id: Math.random().toString(),
              killerName: 'الدعم الميداني',
              killerTeam: sol.team,
              victimName: sol.name,
              victimTeam: sol.team,
              weaponName: 'إعادة انتشار 🪂',
              timestamp: Date.now()
            });
          }
          if (killFeed.length > 5) killFeed.pop();

          // Reset its 3D mesh posture and positions
          const mesh = soldierMeshes[sol.id];
          if (mesh) {
            mesh.position.set(sol.x, sol.y, sol.z);
            mesh.rotation.set(0, sol.rotation, 0); // reset corpse angles
            const meshGun = mesh.getObjectByName("weapon_visual");
            if (meshGun) meshGun.visible = true;

            const legL = mesh.getObjectByName("limb_leg_left");
            const legR = mesh.getObjectByName("limb_leg_right");
            const armL = mesh.getObjectByName("limb_arm_left");
            const armR = mesh.getObjectByName("limb_arm_right");
            if (legL) legL.rotation.x = 0;
            if (legR) legR.rotation.x = 0;
            if (armL) armL.rotation.x = 0;
            if (armR) armR.rotation.x = 0;
          }
        }
      }
    });

    // Continuous automatic gunshot trigger
    const p = players.find(x => x.id === 'player');
    if (isMouseDown && p && !p.isDead) {
      const wep = p.activeWeaponIndex === 0 ? p.primaryWeapon : p.secondaryWeapon;
      if (wep.type === 'smg' || wep.type === 'lmg') {
        playerShoot();
      }
    }

    // Smooth ADS zoom camera FoV transitions
    camera.fov += (targetFov - camera.fov) * 16 * delta;
    camera.updateProjectionMatrix();

    // Muzzle flash decay timer
    if (muzzleFlashTimer > 0) {
      muzzleFlashTimer -= delta;
      if (muzzleFlashTimer <= 0) {
        (fpsMuzzleFlash.material as THREE.MeshBasicMaterial).opacity = 0;
        fpsFlashLight.intensity = 0;
      }
    }

    // Animate Water wheels procedurally
    const wwGroup = scene.getObjectByName("water_wheel");
    if (wwGroup) {
      wwGroup.rotation.z += delta * 0.4;
    }

    // 10. Position sync & 3D coordinate updates of all characters
    players.forEach((sol) => {
      if (sol.isPlayer) {
        updatePlayerMovement(delta, sol);
      } else {
        updateAISoldier(sol, delta, gameTimeNow);
      }

      // Translate coordinates to visual THREE geometries
      const mesh = soldierMeshes[sol.id];
      if (mesh) {
        if (sol.isPlayer) {
          mesh.visible = false; // Hide player's local mesh to prevent 1st person clipping
        }
        mesh.position.set(sol.x, sol.y, sol.z);
        mesh.rotation.y = sol.rotation;

        const meshGun = mesh.getObjectByName("weapon_visual");

        if (sol.isDead) {
          // Lie flat horizontal (corpse ragdoll state)
          mesh.rotation.z = Math.PI / 2;
          mesh.position.y = 0.15;
          if (meshGun) meshGun.visible = false;
        } else {
          mesh.rotation.z = 0;
          mesh.position.y = sol.y;

          // Align limbs visual postures based on crouching modes
          const legL = mesh.getObjectByName("limb_leg_left");
          const legR = mesh.getObjectByName("limb_leg_right");
          const armL = mesh.getObjectByName("limb_arm_left");
          const armR = mesh.getObjectByName("limb_arm_right");

          if (sol.isProne) {
            mesh.position.y = sol.y - 0.25;
            mesh.rotation.x = -Math.PI / 2.2; // lie flat forward
            if (meshGun) meshGun.position.set(0.1, 0.25, 0.4);
          } else if (sol.isCrouching) {
            mesh.position.y = sol.y - 0.15;
            mesh.rotation.x = 0;
            // Crouch legs tucked in
            if (legL) legL.rotation.x = -1.1;
            if (legR) legR.rotation.x = -1.1;
            if (meshGun) meshGun.position.set(0.2, 0.45, 0.4);
          } else {
            mesh.rotation.x = 0;
            // Standard walking leg joints updated by AISoldiers walk steps, but idle stays neutral
            if (sol.aiState === 'aiming_and_shooting' && legL && legR) {
              legL.rotation.x = 0;
              legR.rotation.x = 0;
            }
            if (meshGun) meshGun.position.set(0.24, 0.8, 0.45);
          }
          if (meshGun) meshGun.visible = true;
        }
      }
    });

    renderer.render(scene, camera);

    if (p && onUpdateHUD) {
      onUpdateHUD({
        player: p,
        soldiers: players,
        objectives,
        killFeed,
        isAds,
        fps: currentFps,
      });
    }
  };

  tick();

  return {
    destroy: () => {
      active = false;
      resizeObserver.disconnect();
      container.removeEventListener('mousemove', handleMouseMove);
      container.removeEventListener('mousedown', md);
      window.removeEventListener('mouseup', mu);
      window.removeEventListener('keydown', kd);
      window.removeEventListener('keyup', ku);
      container.removeEventListener('mousedown', dragMd);
      window.removeEventListener('mousemove', dragMm);
      window.removeEventListener('mouseup', dragMu);
      container.removeEventListener('touchstart', ts);
      container.removeEventListener('touchmove', tm);
      container.removeEventListener('touchend', te);
      container.removeEventListener('touchcancel', te);

      while (container.firstChild) {
        container.removeChild(container.firstChild);
      }
    },
    triggerContinuousAim: (deltaX: number, deltaY: number) => {
      const p = players.find(pt => pt.id === 'player');
      if (p && !p.isDead) {
        const scale = isAds ? 1.0 : 2.2;
        targetRotationY -= deltaX * scale;
        targetRotationX = Math.max(
          -Math.PI / 2.2,
          Math.min(THREE.MathUtils.degToRad(82), targetRotationX - deltaY * scale)
        );
      }
    },
    triggerDeviceJoystickWalk: (angle: number, strength: number) => {
      mobileJoystickAngle = strength > 0 ? angle : null;
      mobileJoystickStrength = strength;
    }
  };
}

export function destroyGame() {
  active = false;
}
