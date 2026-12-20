import pygame, sys, os, random, math
import cv2

pygame.init()
pygame.mixer.init()

info = pygame.display.Info()
WIDTH, HEIGHT = info.current_w, info.current_h
TILE = max(40, min(WIDTH // 24, HEIGHT // 16))
screen = pygame.display.set_mode((WIDTH, HEIGHT), pygame.FULLSCREEN)
pygame.display.set_caption("BATHROOM — 2D Horror")
clock = pygame.time.Clock()

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
FOOTSTEPS_DIR   = os.path.join(BASE_DIR, "assets", "footsteps_parts")
BATHROOM_VIDEO  = os.path.join(BASE_DIR, "assets", "bathroom_video.mp4")
BATHROOM_AUDIO  = os.path.join(BASE_DIR, "assets", "bathroom_video_audio.mp3")
DEATH_SOUND     = os.path.join(BASE_DIR, "assets", "death.mp3")
AMBIENT_NORMAL  = os.path.join(BASE_DIR, "assets", "ambient_normal.mp3")
AMBIENT_SCARY   = os.path.join(BASE_DIR, "assets", "ambient_scary.mp3")
VIDEO_DURATION  = 12.0

F_BIG  = pygame.font.SysFont("arial", 72, bold=True)
F_MED  = pygame.font.SysFont("arial", 26, bold=True)
F_SM   = pygame.font.SysFont("arial", 18)
F_HINT = pygame.font.SysFont("arial", 18, bold=True)
F_LOC  = pygame.font.SysFont("arial", 32, bold=True)

# ============================================================
#  КАРТИ
# ============================================================
MAP_F1 = [
    "11111111111111111111",
    "10000000000000000001",
    "10000000000000000001",
    "10000000000000000001",
    "10000000000000000001",
    "10000000000000000001",
    "11111111111111110001",
    "10000000000000000001",
    "10000000000000000001",
    "10000000000000000001",
    "10000000000000000001",
    "10000000000000000001",
    "10000000000000000001",
    "11111111111111111111",
]
MAP_F2 = [
    "11111111111111111111",
    "10000010000000000001",
    "10000010000000000001",
    "10000000000000000001",
    "10000010000000000001",
    "10000010000000000001",
    "11111110000000000001",
    "10000000000000000001",
    "10000000000000000001",
    "10000000000000000001",
    "10000000000000000001",
    "10000000000000000001",
    "10000000000000000001",
    "11111111111111111111",
]
MAPS = {1: MAP_F1, 2: MAP_F2}
MAP_W, MAP_H = 20, 14
OFF_X = (WIDTH - MAP_W * TILE) // 2
OFF_Y = (HEIGHT - MAP_H * TILE) // 2

C_WALL       = (70, 60, 55)
C_FLOOR_A    = (45, 40, 38)
C_FLOOR_B    = (55, 48, 45)
C_FLOOR_BATH = (85, 110, 130)
C_DOOR       = (130, 80, 45)
C_DOOR_OP    = (80, 60, 40)
C_DOOR_LK    = (160, 60, 60)
C_DOOR_BATH  = (60, 40, 30)
C_CABINET    = (95, 65, 40)
C_STAIRS     = (190, 170, 60)
C_PLAYER     = (240, 240, 240)
C_MONSTER    = (240, 240, 250)
C_KEY_RED    = (220, 60, 60)
C_MEDKIT     = (240, 240, 240)
C_BATTERY    = (240, 220, 60)

P_RADIUS = 14
P_SPEED  = 3.5
RUN_MULT = 1.9
MAX_HP     = 100
MAX_STAM   = 100.0
STAM_DRAIN = 40.0
STAM_WALK  = 18.0
STAM_IDLE  = 35.0
MONSTER_DAMAGE = 25
MONSTER_DAMAGE_CD = 1.2
BATTERY_DRAIN = 1.2
MONSTER_FLOOR_COOLDOWN = 3.0   # затримка перед зміною поверху

BATH = {'x1': 1, 'y1': 1, 'x2': 5, 'y2': 5}

def in_bathroom(x, y):
    return BATH['x1'] <= x <= BATH['x2'] and BATH['y1'] <= y <= BATH['y2']

def is_wall(tx, ty, floor):
    if tx < 0 or ty < 0 or tx >= MAP_W or ty >= MAP_H:
        return True
    return MAPS[floor][ty][tx] == '1'

def t2s(tx, ty):
    return OFF_X + tx * TILE, OFF_Y + ty * TILE

# ============================================================
#  КЛАСИ
# ============================================================
class Door:
    def __init__(self, tx, ty, floor, locked=False, key=None,
                 exit_door=False, bathroom=False):
        self.tx, self.ty = tx, ty
        self.floor = floor
        self.open = False
        self.locked = locked
        self.key = key
        self.exit_door = exit_door
        self.bathroom = bathroom

class Item:
    def __init__(self, tx, ty, floor, kind):
        self.tx, self.ty = tx, ty
        self.floor = floor
        self.kind = kind
        self.picked = False

class Cabinet:
    def __init__(self, tx, ty, floor):
        self.tx, self.ty = tx, ty
        self.floor = floor
        self.occupied = False

class Stairs:
    def __init__(self, tx, ty, floor, ttx, tty, tfloor):
        self.tx, self.ty = tx, ty
        self.floor = floor
        self.ttx, self.tty, self.tfloor = ttx, tty, tfloor

class Monster:
    def __init__(self, x, y, floor, color, speed=1.7, bathroom=False):
        self.x, self.y = x, y
        self.floor = floor
        self.color = color
        self.speed = speed
        self.activated = False
        self.idle_timer = 5.0
        self.target = None
        self.damage_cd = 0
        self.bathroom = bathroom
        self.left_bathroom = False
        # НОВЕ
        self.heading_to_stairs = False
        self.stairs_target = None   # (floor, tx, ty)
        self.floor_change_cd = 0.0

# ============================================================
#  СВІТ
# ============================================================
doors, items, cabinets, stairs = [], [], [], []

doors.append(Door(18, 6, 1, locked=True, key='red', exit_door=True))
items.append(Item(3, 3, 1, 'medkit'))
items.append(Item(16, 11, 1, 'battery'))
items.append(Item(10, 3, 1, 'medkit'))
cabinets.append(Cabinet(15, 2, 1))
cabinets.append(Cabinet(15, 11, 1))
stairs.append(Stairs(10, 12, 1, 10, 12, 2))

doors.append(Door(6, 3, 2, bathroom=True))
items.append(Item(3, 3, 2, 'key_red'))
items.append(Item(15, 3, 2, 'medkit'))
items.append(Item(2, 11, 2, 'battery'))
items.append(Item(16, 11, 2, 'medkit'))
cabinets.append(Cabinet(17, 2, 2))
cabinets.append(Cabinet(3, 10, 2))
stairs.append(Stairs(10, 12, 2, 10, 12, 1))

player_x, player_y = 10.5, 8.5
player_floor = 1
player_angle = 0
hp = 100
stamina = MAX_STAM
hiding_in = None

monsters = [
    Monster(2.0, 2.0, 2, C_MONSTER, speed=1.6, bathroom=True),
]

inventory = {'key_red': False}
flashlight_on = True
flashlight_battery = 100.0

# ---- Кроки ----
footstep_sounds = []
if os.path.exists(FOOTSTEPS_DIR):
    for f in sorted(os.listdir(FOOTSTEPS_DIR)):
        if f.endswith('.wav'):
            try:
                footstep_sounds.append(pygame.mixer.Sound(os.path.join(FOOTSTEPS_DIR, f)))
            except Exception as e:
                print(f"❌ {f}: {e}")
print(f"👣 {len(footstep_sounds)} звуків кроків")

step_timer = 0
step_index = 0

def play_step():
    global step_index
    if not footstep_sounds:
        return
    s = footstep_sounds[step_index]
    step_index = (step_index + 1) % len(footstep_sounds)
    s.set_volume(random.uniform(0.4, 0.75))
    s.play()

# ---- Звук смерті ----
death_sound = None
if os.path.exists(DEATH_SOUND):
    try:
        death_sound = pygame.mixer.Sound(DEATH_SOUND)
        death_sound.set_volume(1.0)
        print("🔊 death.mp3 завантажено")
    except Exception as e:
        print(f"❌ death.mp3: {e}")
else:
    print("⚠️  death.mp3 не знайдено")

# ============================================================
#  AMBIENT
# ============================================================
ambient_state = "none"

def play_ambient(kind):
    global ambient_state
    path = AMBIENT_NORMAL if kind == "normal" else AMBIENT_SCARY
    if not os.path.exists(path):
        print(f"⚠️  Немає ambient: {path}")
        ambient_state = "none"
        return
    try:
        pygame.mixer.music.load(path)
        pygame.mixer.music.set_volume(0.45)
        pygame.mixer.music.play(-1)
        ambient_state = kind
        print(f"🎵 Ambient: {kind}")
    except Exception as e:
        print(f"❌ ambient: {e}")
        ambient_state = "none"

def stop_ambient():
    global ambient_state
    try:
        pygame.mixer.music.stop()
    except:
        pass
    ambient_state = "none"
    print("🔇 Ambient stopped")

# ============================================================
#  СТАН
# ============================================================
game_over = False
won = False
messages = []
video_triggered = False

loc_old = ""
loc_new = "ПОВЕРХ 1"
loc_crossfade = 1.0
LOC_FADE_SPEED = 1.5

def get_location_name():
    if player_floor == 2 and in_bathroom(player_x, player_y):
        return "ВАННА"
    elif player_floor == 1:
        return "ПОВЕРХ 1"
    else:
        return "ПОВЕРХ 2"

def update_location(dt):
    global loc_old, loc_new, loc_crossfade
    current = get_location_name()
    if current != loc_new:
        loc_old = loc_new
        loc_new = current
        loc_crossfade = 0.0
    if loc_crossfade < 1.0:
        loc_crossfade = min(1.0, loc_crossfade + LOC_FADE_SPEED * dt)

def show_msg(text, dur=2.5):
    messages.append([text, dur])

# ============================================================
#  ВІДЕО
# ============================================================
def play_bathroom_video(duration=VIDEO_DURATION):
    if not os.path.exists(BATHROOM_VIDEO):
        print(f"⚠️  Немає відео")
        return

    if os.path.exists(BATHROOM_AUDIO):
        try:
            pygame.mixer.music.load(BATHROOM_AUDIO)
            pygame.mixer.music.set_volume(0.9)
            pygame.mixer.music.play()
            print("🔊 bathroom audio started")
        except Exception as e:
            print(f"❌ audio: {e}")

    cap = cv2.VideoCapture(BATHROOM_VIDEO)
    if not cap.isOpened():
        pygame.mixer.music.stop()
        return

    fps = cap.get(cv2.CAP_PROP_FPS) or 30
    start = pygame.time.get_ticks() / 1000
    vclock = pygame.time.Clock()

    while True:
        now = pygame.time.get_ticks() / 1000
        if (now - start) >= duration:
            break

        for event in pygame.event.get():
            if event.type == pygame.QUIT:
                cap.release()
                pygame.mixer.music.stop()
                pygame.quit()
                sys.exit()

        ret, frame = cap.read()
        if not ret:
            cap.set(cv2.CAP_PROP_POS_FRAMES, 0)
            continue

        frame = cv2.cvtColor(frame, cv2.COLOR_BGR2RGB)
        frame = cv2.resize(frame, (WIDTH, HEIGHT))
        surface = pygame.surfarray.make_surface(frame.swapaxes(0, 1))
        screen.blit(surface, (0, 0))
        pygame.display.flip()
        vclock.tick(fps)

    cap.release()
    pygame.mixer.music.stop()
    print("🔇 video ended")

# ============================================================
#  КОЛІЗІЇ
# ============================================================
def tile_blocked(tx, ty, floor):
    if is_wall(tx, ty, floor):
        return True
    for d in doors:
        if d.floor == floor and not d.open and d.tx == tx and d.ty == ty:
            return True
    return False

def can_move(nx, ny):
    r = P_RADIUS / TILE
    for cx, cy in [(nx - r, ny - r), (nx + r, ny - r),
                   (nx - r, ny + r), (nx + r, ny + r)]:
        if tile_blocked(int(cx), int(cy), player_floor):
            return False
    return True

def move_player(dx, dy):
    global player_x, player_y
    nx = player_x + dx
    if can_move(nx, player_y):
        player_x = nx
    ny = player_y + dy
    if can_move(player_x, ny):
        player_y = ny

def dist_tiles(x1, y1, x2, y2):
    return math.hypot(x2 - x1, y2 - y1)

def has_los(x1, y1, x2, y2, floor):
    steps = int(dist_tiles(x1, y1, x2, y2) * 5)
    if steps < 1:
        return True
    for i in range(1, steps):
        t = i / steps
        cx = x1 + (x2 - x1) * t
        cy = y1 + (y2 - y1) * t
        if is_wall(int(cx), int(cy), floor):
            return False
        for d in doors:
            if d.floor == floor and not d.open:
                if abs(d.tx + 0.5 - cx) < 0.6 and abs(d.ty + 0.5 - cy) < 0.6:
                    return False
    return True

# ============================================================
#  ВЗАЄМОДІЯ
# ============================================================
def find_interactive():
    px, py = player_x, player_y
    best = None
    bd = 1.6
    for d in doors:
        if d.floor != player_floor:
            continue
        dist = dist_tiles(d.tx + 0.5, d.ty + 0.5, px, py)
        if dist < bd:
            bd, best = dist, ('door', d)
    for it in items:
        if it.floor != player_floor or it.picked:
            continue
        dist = dist_tiles(it.tx + 0.5, it.ty + 0.5, px, py)
        if dist < bd:
            bd, best = dist, ('item', it)
    for c in cabinets:
        if c.floor != player_floor:
            continue
        dist = dist_tiles(c.tx + 0.5, c.ty + 0.5, px, py)
        if dist < bd:
            bd, best = dist, ('cabinet', c)
    for s in stairs:
        if s.floor != player_floor:
            continue
        dist = dist_tiles(s.tx + 0.5, s.ty + 0.5, px, py)
        if dist < bd:
            bd, best = dist, ('stairs', s)
    return best

def interact():
    global hiding_in, player_x, player_y, player_floor
    global hp, flashlight_battery, won, video_triggered

    if game_over or won:
        return
    target = find_interactive()
    if not target:
        return
    kind, obj = target

    if kind == 'door':
        if obj.locked:
            if obj.key and inventory.get(f'key_{obj.key}', False):
                obj.locked = False
                obj.open = True
                show_msg("🔓 Відчинено ключем")
                if obj.exit_door:
                    won = True
                    print("ТИ ВТІК!")
            else:
                show_msg("🔒 Замкнено (потрібен ключ)")
        else:
            opening = not obj.open
            obj.open = opening
            if opening:
                show_msg("🚪 Відчинено")
                if obj.bathroom and not video_triggered:
                    video_triggered = True

                    stop_ambient()

                    print(f"📹 Bathroom video — {VIDEO_DURATION} сек")
                    play_bathroom_video(VIDEO_DURATION)

                    play_ambient("scary")

                    show_msg("...що це було?", 2.5)
            else:
                show_msg("🚪 Зачинено")

    elif kind == 'item':
        obj.picked = True
        if obj.kind.startswith('key_'):
            inventory[obj.kind] = True
            show_msg("🔑 Знайдено ключ!")
        elif obj.kind == 'medkit':
            hp = min(MAX_HP, hp + 40)
            show_msg("💊 +40 HP")
        elif obj.kind == 'battery':
            flashlight_battery = min(100, flashlight_battery + 50)
            show_msg("🔋 Батарейка +50%")

    elif kind == 'cabinet':
        if hiding_in:
            hiding_in.occupied = False
            hiding_in = None
            show_msg("🚪 Вийшов")
        else:
            hiding_in = obj
            obj.occupied = True
            player_x = obj.tx + 0.5
            player_y = obj.ty + 0.5
            show_msg("🚪 Заховався")

    elif kind == 'stairs':
        player_floor = obj.tfloor
        player_x = obj.ttx + 0.5
        player_y = obj.tty + 0.5
        show_msg(f"🪜 Поверх {player_floor}")

# ============================================================
#  МОНСТР
# ============================================================
def get_stairs_on_floor(floor):
    for s in stairs:
        if s.floor == floor:
            return s
    return None

def wander_bathroom(m, dt):
    if m.target is None or not in_bathroom(m.target[0], m.target[1]):
        m.idle_timer -= dt
        if m.idle_timer <= 0:
            m.target = (
                random.uniform(BATH['x1'] + 0.5, BATH['x2'] + 0.5),
                random.uniform(BATH['y1'] + 0.5, BATH['y2'] + 0.5)
            )
            m.idle_timer = 3.0
    else:
        tx, ty = m.target
        dx, dy = tx - m.x, ty - m.y
        dl = math.hypot(dx, dy)
        if dl < 0.3:
            m.target = None
            m.idle_timer = 2.0
        else:
            nx = m.x + (dx / dl) * m.speed * 0.5 * dt
            ny = m.y + (dy / dl) * m.speed * 0.5 * dt
            if in_bathroom(nx, ny):
                m.x, m.y = nx, ny
            else:
                m.target = None
                m.idle_timer = 1.0


def wander_generic(m, dt):
    """Звичайне блукання по поточному поверху."""
    if m.target is None:
        m.idle_timer -= dt
        if m.idle_timer <= 0:
            m.target = (random.uniform(2, MAP_W - 3),
                        random.uniform(2, MAP_H - 3))
            m.idle_timer = 4.0
    else:
        tx, ty = m.target
        dx, dy = tx - m.x, ty - m.y
        dl = math.hypot(dx, dy)
        if dl < 0.4:
            m.target = None
            m.idle_timer = 3.0
        else:
            m.x += (dx / dl) * m.speed * 0.6 * dt
            m.y += (dy / dl) * m.speed * 0.6 * dt


def update_monster(m, dt):
    global hp

    if not m.activated:
        if video_triggered:
            m.activated = True
            print("👹 Монстр прокинувся після відео!")
        return

    # Кулдаун на зміну поверху
    if m.floor_change_cd > 0:
        m.floor_change_cd -= dt

    # ==========================================
    #  МОНСТР НА ІНШОМУ ПОВЕРСІ — ЙДЕ ДО СХОДІВ
    # ==========================================
    if m.floor != player_floor:
        s = get_stairs_on_floor(m.floor)
        if s is None:
            return

        # Рухаємось до сходів
        dx = (s.tx + 0.5) - m.x
        dy = (s.ty + 0.5) - m.y
        dl = math.hypot(dx, dy)

        if dl < 0.6 and m.floor_change_cd <= 0:
            # Дійшли — переходимо на інший поверх
            m.floor = s.tfloor
            m.x = s.ttx + 0.5
            m.y = s.tty + 0.5
            m.left_bathroom = True
            m.target = None
            m.floor_change_cd = MONSTER_FLOOR_COOLDOWN
            print(f"👹 Монстр перейшов на поверх {m.floor}!")
            show_msg("👹 Кроки зі сходів...", 2.0)
        else:
            if dl > 0.01:
                m.x += (dx / dl) * m.speed * dt
                m.y += (dy / dl) * m.speed * dt
        return

    # ==========================================
    #  МОНСТР НА ОДНОМУ ПОВЕРСІ З ГРАВЦЕМ
    # ==========================================
    if hiding_in is not None:
        sees = False
    else:
        d = dist_tiles(m.x, m.y, player_x, player_y)
        sees = d < 12 and has_los(m.x, m.y, player_x, player_y, m.floor)

    if sees:
        m.left_bathroom = True
        m.target = None
        dx, dy = player_x - m.x, player_y - m.y
        dl = math.hypot(dx, dy)
        if dl > 0.05:
            m.x += (dx / dl) * m.speed * dt
            m.y += (dy / dl) * m.speed * dt
    else:
        if m.target is not None:
            tx, ty = m.target
            dx, dy = tx - m.x, ty - m.y
            dl = math.hypot(dx, dy)
            if dl < 0.4:
                m.target = None
                m.idle_timer = 3.0
                m.left_bathroom = False
            else:
                m.x += (dx / dl) * m.speed * 0.7 * dt
                m.y += (dy / dl) * m.speed * 0.7 * dt
        else:
            if not m.left_bathroom and m.bathroom:
                wander_bathroom(m, dt)
            else:
                wander_generic(m, dt)

    # Атака
    m.damage_cd = max(0, m.damage_cd - dt)
    d = dist_tiles(m.x, m.y, player_x, player_y)
    if d < 1.0 and m.damage_cd <= 0 and hiding_in is None:
        hp -= MONSTER_DAMAGE
        m.damage_cd = MONSTER_DAMAGE_CD
        show_msg(f"💥 Удар! -{MONSTER_DAMAGE} HP", 1.5)

# ============================================================
#  МАЛЮВАННЯ
# ============================================================
def draw_map():
    m = MAPS[player_floor]
    for ty in range(MAP_H):
        for tx in range(MAP_W):
            x, y = t2s(tx, ty)
            if m[ty][tx] == '1':
                pygame.draw.rect(screen, C_WALL, (x, y, TILE, TILE))
                pygame.draw.rect(screen, (40, 35, 30), (x, y, TILE, TILE), 2)
            else:
                if player_floor == 2 and in_bathroom(tx, ty):
                    col = (75, 100, 120) if (tx + ty) % 2 == 0 else C_FLOOR_BATH
                else:
                    col = C_FLOOR_A if (tx + ty) % 2 == 0 else C_FLOOR_B
                pygame.draw.rect(screen, col, (x, y, TILE, TILE))

    if player_floor == 2:
        pulse = 50 + 40 * abs(math.sin(pygame.time.get_ticks() / 500))
        red = pygame.Surface((WIDTH, HEIGHT), pygame.SRCALPHA)
        for ty in range(MAP_H):
            for tx in range(MAP_W):
                if in_bathroom(tx, ty):
                    x, y = t2s(tx, ty)
                    pygame.draw.rect(red, (255, 0, 0, int(pulse)),
                                     (x, y, TILE, TILE))
        screen.blit(red, (0, 0))

def draw_objects():
    for d in doors:
        if d.floor != player_floor:
            continue
        x, y = t2s(d.tx, d.ty)
        if d.open:
            pygame.draw.rect(screen, C_DOOR_OP, (x, y, TILE, TILE))
            pygame.draw.rect(screen, (200, 150, 90), (x, y, TILE, TILE), 2)
        else:
            col = C_DOOR_LK if d.locked else (C_DOOR_BATH if d.bathroom else C_DOOR)
            pygame.draw.rect(screen, col, (x + 3, y + 3, TILE - 6, TILE - 6))
            pygame.draw.rect(screen, (60, 40, 25),
                             (x + 3, y + 3, TILE - 6, TILE - 6), 2)
            pygame.draw.circle(screen, (230, 200, 80),
                               (x + TILE - 12, y + TILE // 2), 3)

    for it in items:
        if it.floor != player_floor or it.picked:
            continue
        x, y = t2s(it.tx, it.ty)
        cx, cy = x + TILE // 2, y + TILE // 2
        if it.kind == 'key_red':
            pygame.draw.circle(screen, C_KEY_RED, (cx, cy), 10)
            pygame.draw.circle(screen, (255, 200, 200), (cx, cy), 4)
        elif it.kind == 'medkit':
            pygame.draw.rect(screen, C_MEDKIT, (cx - 10, cy - 10, 20, 20))
            pygame.draw.rect(screen, (200, 20, 20), (cx - 3, cy - 8, 6, 16))
            pygame.draw.rect(screen, (200, 20, 20), (cx - 8, cy - 3, 16, 6))
        elif it.kind == 'battery':
            pygame.draw.rect(screen, C_BATTERY, (cx - 8, cy - 10, 16, 20))
            pygame.draw.rect(screen, (60, 60, 60), (cx - 3, cy - 14, 6, 4))

    for c in cabinets:
        if c.floor != player_floor:
            continue
        x, y = t2s(c.tx, c.ty)
        pygame.draw.rect(screen, C_CABINET, (x + 4, y + 4, TILE - 8, TILE - 8))
        pygame.draw.rect(screen, (40, 25, 15),
                         (x + 4, y + 4, TILE - 8, TILE - 8), 2)
        pygame.draw.line(screen, (40, 25, 15),
                         (x + TILE // 2, y + 4),
                         (x + TILE // 2, y + TILE - 4), 2)
        if c.occupied:
            pygame.draw.rect(screen, (255, 200, 100),
                             (x + 4, y + 4, TILE - 8, TILE - 8), 3)

    for s in stairs:
        if s.floor != player_floor:
            continue
        x, y = t2s(s.tx, s.ty)
        pygame.draw.rect(screen, (35, 30, 25), (x, y, TILE, TILE))
        for i in range(4):
            yy = y + 6 + i * 10
            pygame.draw.rect(screen, C_STAIRS,
                             (x + 8 + i * 2, yy, TILE - 16 - i * 4, 6))
        arrow = "▲" if s.tfloor > s.floor else "▼"
        txt = F_HINT.render(arrow, True, (255, 255, 100))
        screen.blit(txt, (x + TILE // 2 - 8, y + TILE - 22))

def draw_monsters():
    for m in monsters:
        if m.floor != player_floor or not m.activated:
            continue
        mx, my = t2s(m.x, m.y)
        aura = pygame.Surface((80, 80), pygame.SRCALPHA)
        pygame.draw.circle(aura, (200, 200, 220, 70), (40, 40), 35)
        screen.blit(aura, (mx - 40, my - 40))
        pygame.draw.circle(screen, m.color, (int(mx), int(my)), 16)
        pygame.draw.circle(screen, (60, 60, 80), (int(mx), int(my)), 16, 3)
        pygame.draw.circle(screen, (255, 40, 40), (int(mx - 5), int(my - 4)), 3)
        pygame.draw.circle(screen, (255, 40, 40), (int(mx + 5), int(my - 4)), 3)

def draw_player():
    px, py = t2s(player_x, player_y)
    col = (180, 180, 200) if hiding_in else C_PLAYER
    pygame.draw.circle(screen, col, (int(px), int(py)), P_RADIUS)
    pygame.draw.circle(screen, (100, 100, 120),
                       (int(px), int(py)), P_RADIUS, 2)
    if not hiding_in:
        ex = px + math.cos(player_angle) * (P_RADIUS + 8)
        ey = py + math.sin(player_angle) * (P_RADIUS + 8)
        pygame.draw.line(screen, (255, 220, 100), (px, py), (ex, ey), 3)

def draw_light():
    px, py = t2s(player_x, player_y)
    dark = pygame.Surface((WIDTH, HEIGHT), pygame.SRCALPHA)
    dark.fill((0, 0, 0, 245))

    rad = 130 if not hiding_in else 60
    for r in range(rad, 0, -6):
        alpha = int(245 * (1 - r / rad))
        pygame.draw.circle(dark, (0, 0, 0, alpha), (int(px), int(py)), r)

    if flashlight_on and flashlight_battery > 0 and not hiding_in:
        length = 280
        ha = math.radians(38)
        p1 = (px, py)
        p2 = (px + math.cos(player_angle - ha) * length,
              py + math.sin(player_angle - ha) * length)
        p3 = (px + math.cos(player_angle + ha) * length,
              py + math.sin(player_angle + ha) * length)
        cone = pygame.Surface((WIDTH, HEIGHT), pygame.SRCALPHA)
        intensity = int(90 * (flashlight_battery / 100))
        pygame.draw.polygon(cone, (255, 235, 170, intensity), [p1, p2, p3])
        screen.blit(cone, (0, 0))
    screen.blit(dark, (0, 0))

def draw_interact_hint():
    if game_over or won:
        return
    if hiding_in:
        t = F_HINT.render("[E] Вийти", True, (255, 240, 150))
        screen.blit(t, (WIDTH // 2 - t.get_width() // 2, HEIGHT - 80))
        return
    target = find_interactive()
    if not target:
        return
    kind, obj = target
    label = None
    if kind == 'door':
        if obj.locked:
            if inventory.get(f'key_{obj.key}', False):
                label = "[E] Відчинити ключем"
            else:
                label = "🔒 Потрібен ключ"
        else:
            if obj.bathroom:
                label = "[E] Відчинити двері у ванну" if not obj.open else "[E] Зачинити"
            elif obj.exit_door:
                label = "[E] Вихід"
            else:
                label = "[E] Відчинити" if not obj.open else "[E] Зачинити"
    elif kind == 'item':
        names = {'key_red': 'червоний ключ',
                 'medkit': 'аптечка', 'battery': 'батарейка'}
        label = f"[E] Взяти {names.get(obj.kind, obj.kind)}"
    elif kind == 'cabinet':
        label = "[E] Заховатись"
    elif kind == 'stairs':
        label = f"[E] Сходи на поверх {obj.tfloor}"
    if label:
        t = F_HINT.render(label, True, (255, 240, 150))
        bg = pygame.Surface((t.get_width() + 20, t.get_height() + 10),
                            pygame.SRCALPHA)
        bg.fill((0, 0, 0, 180))
        bx = WIDTH // 2 - t.get_width() // 2 - 10
        by = HEIGHT - 90
        screen.blit(bg, (bx, by))
        screen.blit(t, (WIDTH // 2 - t.get_width() // 2, by + 5))

def draw_location():
    if not loc_new:
        return
    y = 15

    if loc_old and loc_crossfade < 1.0:
        alpha = int(220 * (1 - loc_crossfade))
        surf_old = F_LOC.render(loc_old, True, (180, 180, 180))
        surf_old.set_alpha(alpha)
        screen.blit(surf_old, (WIDTH // 2 - surf_old.get_width() // 2, y))

    alpha = int(255 * loc_crossfade)
    col = (255, 60, 60) if loc_new == "ВАННА" else (255, 220, 100)
    surf_new = F_LOC.render(loc_new, True, col)
    surf_new.set_alpha(alpha)
    screen.blit(surf_new, (WIDTH // 2 - surf_new.get_width() // 2, y))

def draw_hud():
    pygame.draw.rect(screen, (40, 10, 10), (15, 15, 220, 22))
    hp_w = int(216 * (hp / MAX_HP))
    pygame.draw.rect(screen, (200, 40, 40), (17, 17, hp_w, 18))
    screen.blit(F_SM.render(f"HP {int(hp)}", True, (255, 255, 255)), (20, 18))

    pygame.draw.rect(screen, (10, 30, 10), (15, 45, 220, 22))
    st_w = int(216 * (stamina / MAX_STAM))
    pygame.draw.rect(screen, (80, 200, 80), (17, 47, st_w, 18))
    screen.blit(F_SM.render(f"STM {int(stamina)}", True, (255, 255, 255)), (20, 48))

    pygame.draw.rect(screen, (40, 35, 5), (15, 75, 220, 22))
    bat_w = int(216 * (flashlight_battery / 100))
    pygame.draw.rect(screen, (240, 210, 60), (17, 77, bat_w, 18))
    screen.blit(F_SM.render(f"BAT {int(flashlight_battery)}%",
                            True, (255, 255, 255)), (20, 78))

    keys = []
    if inventory['key_red']:
        keys.append("RED")
    info = F_MED.render(f"Ключі: {' '.join(keys) or '—'}",
                        True, (220, 220, 220))
    screen.blit(info, (WIDTH - info.get_width() - 15, 15))

    fps = F_SM.render(f"{int(clock.get_fps())} FPS", True, (150, 150, 150))
    screen.blit(fps, (WIDTH - fps.get_width() - 15, HEIGHT - 25))

    hint = F_SM.render(
        "WASD — рух  |  Shift — біг  |  E — взаємодія  |  F — ліхтарик  |  ESC — вихід",
        True, (180, 180, 180))
    screen.blit(hint, (WIDTH // 2 - hint.get_width() // 2, HEIGHT - 25))

    y = HEIGHT // 2 + 100
    for msg, t in messages[-3:]:
        alpha = min(255, int(255 * (t / 2.5)))
        surf = F_MED.render(msg, True, (255, 255, 200))
        surf.set_alpha(alpha)
        screen.blit(surf, (WIDTH // 2 - surf.get_width() // 2, y))
        y += 35

def draw_end_screen():
    overlay = pygame.Surface((WIDTH, HEIGHT), pygame.SRCALPHA)
    if won:
        overlay.fill((0, 60, 0, 180))
        txt = "ТИ ВТІК!"
        col = (100, 255, 100)
    else:
        overlay.fill((80, 0, 0, 200))
        txt = "ТЕБЕ З'ЇЛИ"
        col = (255, 40, 40)
    screen.blit(overlay, (0, 0))
    t = F_BIG.render(txt, True, col)
    screen.blit(t, (WIDTH // 2 - t.get_width() // 2, HEIGHT // 2 - 60))
    t2 = F_MED.render("ESC — вихід", True, (255, 255, 255))
    screen.blit(t2, (WIDTH // 2 - t2.get_width() // 2, HEIGHT // 2 + 40))

# ============================================================
#  СТАРТ
# ============================================================
play_ambient("normal")

# ============================================================
#  ГОЛОВНИЙ ЦИКЛ
# ============================================================
prev_time = pygame.time.get_ticks() / 1000
running = True

while running:
    now = pygame.time.get_ticks() / 1000
    dt = min(now - prev_time, 0.05)
    prev_time = now

    for msg in messages:
        msg[1] -= dt
    messages[:] = [m for m in messages if m[1] > 0]

    for event in pygame.event.get():
        if event.type == pygame.QUIT:
            running = False
        if event.type == pygame.KEYDOWN:
            if event.key == pygame.K_ESCAPE:
                running = False
            if event.key == pygame.K_e and not game_over and not won:
                interact()
            if event.key == pygame.K_f and not game_over and not won and flashlight_battery > 0:
                flashlight_on = not flashlight_on
                show_msg("🔦 Увімк" if flashlight_on else "🔦 Вимк", 1.2)
        if event.type == pygame.MOUSEMOTION and not game_over and not won and hiding_in is None:
            mx, my = pygame.mouse.get_pos()
            px, py = t2s(player_x, player_y)
            player_angle = math.atan2(my - py, mx - px)

    if not game_over and not won:
        keys = pygame.key.get_pressed()
        dx = dy = 0
        if keys[pygame.K_w] or keys[pygame.K_UP]:    dy -= 1
        if keys[pygame.K_s] or keys[pygame.K_DOWN]:  dy += 1
        if keys[pygame.K_a] or keys[pygame.K_LEFT]:  dx -= 1
        if keys[pygame.K_d] or keys[pygame.K_RIGHT]: dx += 1

        running_key = keys[pygame.K_LSHIFT] or keys[pygame.K_RSHIFT]
        can_run = stamina > 5

        if hiding_in is None and (dx or dy):
            dl = math.hypot(dx, dy)
            dx, dy = dx / dl, dy / dl

            speed = P_SPEED
            if running_key and can_run:
                speed *= RUN_MULT
                stamina = max(0, stamina - STAM_DRAIN * dt)
            else:
                stamina = min(MAX_STAM, stamina + STAM_WALK * dt)

            move_player(dx * speed * dt, dy * speed * dt)

            step_interval = 0.28 if (running_key and can_run) else 0.42
            step_timer -= dt
            if step_timer <= 0:
                play_step()
                step_timer = step_interval
                for m in monsters:
                    if m.activated and m.floor == player_floor and hiding_in is None:
                        if dist_tiles(m.x, m.y, player_x, player_y) < 8:
                            m.target = (player_x, player_y)
        else:
            step_timer = 0
            stamina = min(MAX_STAM, stamina + STAM_IDLE * dt)

        if flashlight_on and flashlight_battery > 0:
            flashlight_battery = max(0, flashlight_battery - BATTERY_DRAIN * dt)
            if flashlight_battery <= 0:
                flashlight_on = False
                show_msg("🔋 Батарейка сіла!", 2)

        for m in monsters:
            update_monster(m, dt)

        if hp <= 0 and not game_over:
            game_over = True
            print("🔊 Death sound!")
            if death_sound:
                death_sound.play()

    update_location(dt)

    screen.fill((0, 0, 0))
    draw_map()
    draw_objects()
    draw_monsters()
    draw_player()
    draw_light()
    draw_interact_hint()
    draw_location()
    draw_hud()

    if game_over or won:
        draw_end_screen()

    pygame.display.flip()
    clock.tick(60)

pygame.quit()
sys.exit()