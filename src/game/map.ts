// Atmospheric dark facility floorplan for IT SEE YOU.
// Legend:
//   # = Concrete wall
//   . = Walkable floor
//   P = Player spawn
//   E = Exit door (locked until all keys collected)
//   K = Key spawn point
//   M = Entity ("IT") spawn point
//   L = Faint flickering ceiling fixture

export const TILE_SIZE = 64;

export const RAW_MAP: string[] = [
  '####################',
  '#K..#....L.....#..K#',
  '#...#..##.##...#...#',
  '#.#....#...#.#...#.#',
  '#.#.##.#.M.#.##..#.#',
  '#...#..#...#...L...#',
  '###.#..#.###.#.###.#',
  '#L..#........#.....#',
  '#.#...####.#...###.#',
  '#.#.###K.#.###.#K..#',
  '#...#....#...#.#.#.#',
  '#P..#.##.#.L.#...#E#',
  '#...#..K.#...#...#.#',
  '####################',
];

export interface GridPoint {
  x: number;
  y: number;
}

export interface ParsedMap {
  cols: number;
  rows: number;
  width: number;
  height: number;
  walls: boolean[][];
  playerSpawn: GridPoint;
  entitySpawn: GridPoint;
  exitDoor: GridPoint;
  keys: GridPoint[];
  lamps: GridPoint[];
  patrolPoints: GridPoint[];
}

export function parseMap(): ParsedMap {
  const rows = RAW_MAP.length;
  const cols = RAW_MAP[0].length;
  const walls: boolean[][] = [];
  let playerSpawn: GridPoint = { x: TILE_SIZE * 1.5, y: TILE_SIZE * 11.5 };
  let entitySpawn: GridPoint = { x: TILE_SIZE * 9.5, y: TILE_SIZE * 4.5 };
  let exitDoor: GridPoint = { x: TILE_SIZE * 18.5, y: TILE_SIZE * 11.5 };
  const keys: GridPoint[] = [];
  const lamps: GridPoint[] = [];

  for (let r = 0; r < rows; r++) {
    const rowWalls: boolean[] = [];
    for (let c = 0; c < cols; c++) {
      const ch = RAW_MAP[r][c];
      const cx = (c + 0.5) * TILE_SIZE;
      const cy = (r + 0.5) * TILE_SIZE;
      rowWalls.push(ch === '#');
      if (ch === 'P') playerSpawn = { x: cx, y: cy };
      else if (ch === 'M') entitySpawn = { x: cx, y: cy };
      else if (ch === 'E') exitDoor = { x: cx, y: cy };
      else if (ch === 'K') keys.push({ x: cx, y: cy });
      else if (ch === 'L') lamps.push({ x: cx, y: cy });
    }
    walls.push(rowWalls);
  }

  const patrolPoints: GridPoint[] = [
    { x: TILE_SIZE * 2.5, y: TILE_SIZE * 1.5 },
    { x: TILE_SIZE * 9.5, y: TILE_SIZE * 1.5 },
    { x: TILE_SIZE * 17.5, y: TILE_SIZE * 1.5 },
    { x: TILE_SIZE * 15.5, y: TILE_SIZE * 5.5 },
    { x: TILE_SIZE * 9.5, y: TILE_SIZE * 7.5 },
    { x: TILE_SIZE * 2.5, y: TILE_SIZE * 7.5 },
    { x: TILE_SIZE * 6.5, y: TILE_SIZE * 10.5 },
    { x: TILE_SIZE * 16.5, y: TILE_SIZE * 9.5 },
    { x: TILE_SIZE * 17.5, y: TILE_SIZE * 12.5 },
  ];

  return {
    cols,
    rows,
    width: cols * TILE_SIZE,
    height: rows * TILE_SIZE,
    walls,
    playerSpawn,
    entitySpawn,
    exitDoor,
    keys,
    lamps,
    patrolPoints,
  };
}
