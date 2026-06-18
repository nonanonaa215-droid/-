export type SoldierClass = 'Assault' | 'Medic' | 'Support' | 'Sniper';

export type Team = 'Allies' | 'Enemies';

export type AIState = 
  | 'spawn_delay'
  | 'idle'
  | 'patrolling'
  | 'moving_to_objective'
  | 'taking_cover'
  | 'aiming_and_shooting'
  | 'reviving'
  | 'fleeing_explosion'
  | 'dead';

export interface Weapon {
  name: string;
  type: 'rifle' | 'sniper_rifle' | 'smg' | 'lmg' | 'pistol' | 'melee';
  damage: number;
  fireRate: number; // in milliseconds between shots
  ammoMax: number;
  ammoInClip: number;
  clipSize: number;
  recoilSeed: number; // intensity
  accuracy: number; // 0 to 1
  range: number;
  zoomFov: number; // degrees
}

export interface Soldier {
  id: string;
  name: string;
  team: Team;
  classType: SoldierClass;
  isPlayer: boolean;
  health: number;
  maxHealth: number;
  isDead: boolean;
  revivableUntil: number; // timestamp
  kills: number;
  deaths: number;
  score: number;
  
  // Positional logic for game engine
  x: number;
  z: number;
  y: number;
  rotation: number;
  aimRotationX: number; // look up/down

  // Current weapons and tools
  primaryWeapon: Weapon;
  secondaryWeapon: Weapon;
  activeWeaponIndex: 0 | 1; // 0 = primary, 1 = secondary
  grenadesCount: number;
  medkitsCount: number; // For Medic (to place down)
  ammokitsCount: number; // For Support

  // AI states
  aiState: AIState;
  targetObjectiveId: string | null;
  targetSoldierId: string | null;
  coverPosition: { x: number; z: number } | null;
  lastShotTime: number;
  lastCoverCheckTime: number;
  lastDecisionTime: number;
  speed: number;
  isSprinting: boolean;
  isCrouching: boolean;
  isProne: boolean;
  pathPoints: { x: number; z: number }[];
  currentPathIdx: number;
  stuckTime?: number;
  lastMovedX?: number;
  lastMovedZ?: number;
  lastPathRecalcTime?: number;
}

export interface Objective {
  id: string;
  name: string; // "Point A: Water Mill", "Point B: Trench Line", "Point C: Church Ruins"
  description: string;
  x: number;
  z: number;
  radius: number;
  controllingTeam: Team | 'Neutral';
  captureProgress: number; // -100 (fully Enemies) to +100 (fully Allies)
  alliesCount: number;
  enemiesCount: number;
}

export interface ParticleEffect {
  id: string;
  type: 'blood' | 'dust' | 'spark' | 'smoke' | 'explosion' | 'revive_flash';
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  color: string;
  size: number;
  alpha: number;
  life: number; // 0 to 1 decay
  maxLife: number; // seconds
}

export interface KillFeedEntry {
  id: string;
  killerName: string;
  killerTeam: Team;
  victimName: string;
  victimTeam: Team;
  weaponName: string;
  timestamp: number;
}

export interface GameSettings {
  weather: 'rainy_mist' | 'mud_storm' | 'clear_sunset';
  soundEnabled: boolean;
  hasMusicStarted: boolean;
}
