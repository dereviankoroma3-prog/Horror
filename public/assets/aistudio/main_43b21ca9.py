import sys
import subprocess
import importlib
import os

# ============================================================
#  АВТОМАТИЧНЕ ВСТАНОВЛЕННЯ БІБЛІОТЕК
# ============================================================
def auto_install():
    required = {
        'pygame': 'pygame',
        'cv2': 'opencv-python',
        'soundfile': 'soundfile',
        'numpy': 'numpy'
    }
    
    missing = []
    for module, package in required.items():
        try:
            importlib.import_module(module)
        except ImportError:
            missing.append(package)
            
    if missing:
        print("=" * 60)
        print(f"🔍 Знайдено відсутні бібліотеки: {', '.join(missing)}")
        print("⏳ Починаю автоматичне встановлення (це може зайняти 1-2 хвилини)...")
        print("=" * 60)
        
        try:
            # Використовуємо sys.executable, щоб точно встановити в поточний Python
            subprocess.check_call([sys.executable, "-m", "pip", "install", *missing])
            print("\n✅ Всі бібліотеки успішно встановлено!")
            print("🔄 Перезапуск гри...\n")
            
            # Автоматичний перезапуск скрипта
            os.execv(sys.executable, ['python'] + sys.argv)
            
        except subprocess.CalledProcessError as e:
            print(f"\n❌ Помилка встановлення: {e}")
            print("Спробуйте встановити вручну в терміналі:")
            print(f"pip install {' '.join(missing)}")
            input("Натисніть Enter для виходу...")
            sys.exit(1)
        except Exception as e:
            print(f"\n❌ Не вдалося запустити pip: {e}")
            print("Схоже, pip не встановлено або Python встановлено неправильно.")
            input("Натисніть Enter для виходу...")
            sys.exit(1)

# Запускаємо перевірку перед усім іншим
auto_install()

# ============================================================
#  ОСНОВНИЙ КОД ГРИ (тепер бібліотеки точно є)
# ============================================================
import pygame
import cv2

pygame.init()
pygame.mixer.init()

# Повний екран — розмір = роздільність монітора
info = pygame.display.Info()
WIDTH, HEIGHT = info.current_w, info.current_h
screen = pygame.display.set_mode((WIDTH, HEIGHT), pygame.FULLSCREEN)
pygame.display.set_caption("BATHROOM")
clock = pygame.time.Clock()

BASE_DIR = os.path.dirname(os.path.abspath(__file__))

# ---- Шрифти ----
font_small  = pygame.font.SysFont("arial", 32)
font_title  = pygame.font.SysFont("arial", 96, bold=True)
font_button = pygame.font.SysFont("arial", 48, bold=True)
font_skip   = pygame.font.SysFont("arial", 24, bold=True)

# ---- Кольори ----
BLACK = (0, 0, 0)
WHITE = (255, 255, 255)
RED   = (180, 0, 0)
GRAY  = (120, 120, 120)

# ---- Шляхи ----
intro_sound_path = os.path.join(BASE_DIR, "assets", "bathroom_sound.mp3")
menu_music_path  = os.path.join(BASE_DIR, "assets", "menu_music.mp3")
video_path       = os.path.join(BASE_DIR, "assets", "intro_video.mp4")
video_audio_path = os.path.join(BASE_DIR, "assets", "intro_video_audio.mp3")
game_script      = os.path.join(BASE_DIR, "game.py")

# ---- Безпечне завантаження інтро-звуку ----
intro_sound = None
if os.path.exists(intro_sound_path):
    try:
        intro_sound = pygame.mixer.Sound(intro_sound_path)
        print("🔊 bathroom_sound.mp3 завантажено")
    except Exception as e:
        print(f"❌ bathroom_sound.mp3: {e}")
else:
    print(f"⚠️  Немає bathroom_sound.mp3 — інтро без звуку")

# ---- Перевірка інших файлів ----
if not os.path.exists(menu_music_path):
    print("⚠️  Немає menu_music.mp3 — меню без музики")
if not os.path.exists(video_path):
    print("⚠️  Немає intro_video.mp4 — відео буде пропущено")
if not os.path.exists(video_audio_path):
    print("⚠️  Немає intro_video_audio.mp3 — відео без звуку")

has_video_audio = os.path.exists(video_audio_path)

# ---- Тайминги інтро (мс) ----
T_START, T_ROMA, T_CLEAR, T_TITLE, T_END = 0, 1000, 2500, 3000, 6000

# ---- Стани ----
STATE_INTRO, STATE_MENU, STATE_VIDEO, STATE_GAME = "intro", "menu", "video", "game"
state = STATE_INTRO
start_time = pygame.time.get_ticks()
sound_played = False
menu_music_started = False

# ---- Кнопки ----
button_rect = pygame.Rect(0, 0, 260, 80)
button_rect.center = (WIDTH // 2, HEIGHT // 2 + 40)
skip_rect = pygame.Rect(WIDTH - 160, 20, 140, 44)

# ---- Відео ----
cap = None
video_started = False
video_fps = 30


def start_video():
    global cap, video_started, video_fps
    if not os.path.exists(video_path):
        return False
    cap = cv2.VideoCapture(video_path)
    if not cap.isOpened():
        print(f"❌ Не вдалося відкрити відео")
        return False
    video_fps = cap.get(cv2.CAP_PROP_FPS) or 30
    video_started = True

    if has_video_audio:
        try:
            pygame.mixer.music.load(video_audio_path)
            pygame.mixer.music.set_volume(0.8)
            pygame.mixer.music.play()
        except Exception as e:
            print(f"❌ audio: {e}")

    return True


def stop_video():
    global cap, video_started
    if cap is not None:
        cap.release()
        cap = None
    video_started = False
    try:
        pygame.mixer.music.stop()
    except:
        pass


def draw_video_frame():
    global cap
    if cap is None:
        return False
    ret, frame = cap.read()
    if not ret:
        return False
    frame = cv2.cvtColor(frame, cv2.COLOR_BGR2RGB)
    frame = cv2.resize(frame, (WIDTH, HEIGHT))
    surface = pygame.surfarray.make_surface(frame.swapaxes(0, 1))
    screen.blit(surface, (0, 0))
    return True


def draw_skip_button(mouse_pos):
    hovered = skip_rect.collidepoint(mouse_pos)
    bg_color = (60, 0, 0) if hovered else (20, 20, 20)
    pygame.draw.rect(screen, bg_color, skip_rect, border_radius=8)
    pygame.draw.rect(screen, WHITE, skip_rect, 2, border_radius=8)
    screen.blit(font_skip.render("→", True, WHITE), (skip_rect.x + 12, skip_rect.y + 8))
    screen.blit(font_skip.render("E  Skip", True, WHITE), (skip_rect.x + 45, skip_rect.y + 10))


def draw_centered_text(surf, y_center):
    rect = surf.get_rect(center=(WIDTH // 2, y_center))
    screen.blit(surf, rect)


def start_menu_music():
    global menu_music_started
    if menu_music_started:
        return
    if not os.path.exists(menu_music_path):
        menu_music_started = True
        return
    try:
        pygame.mixer.music.load(menu_music_path)
        pygame.mixer.music.set_volume(0.6)
        pygame.mixer.music.play(-1)
        menu_music_started = True
    except Exception as e:
        print(f"❌ menu music: {e}")
        menu_music_started = True


def launch_2d_game():
    """Запускає game.py."""
    print("🎮 Запускаю 2D гру...")
    try:
        pygame.mixer.music.stop()
    except:
        pass
    stop_video()
    pygame.quit()

    if not os.path.exists(game_script):
        print(f"❌ Не знайдено game.py: {game_script}")
        sys.exit()

    try:
        subprocess.run([sys.executable, game_script], check=True)
    except FileNotFoundError:
        print(f"❌ Не знайдено: {game_script}")
    except subprocess.CalledProcessError as e:
        print(f"❌ game.py помилка: {e}")

    sys.exit()


running = True
while running:
    mouse_pos = pygame.mouse.get_pos()

    for event in pygame.event.get():
        if event.type == pygame.QUIT:
            running = False

        if event.type == pygame.KEYDOWN:
            if event.key == pygame.K_ESCAPE:
                running = False
            if state == STATE_VIDEO and event.key == pygame.K_e:
                stop_video()
                launch_2d_game()

            if state == STATE_INTRO and pygame.time.get_ticks() - start_time >= T_END:
                state = STATE_MENU

        if event.type == pygame.MOUSEBUTTONDOWN and event.button == 1:
            if state == STATE_MENU and button_rect.collidepoint(mouse_pos):
                pygame.mixer.music.fadeout(800)
                menu_music_started = False
                if start_video():
                    state = STATE_VIDEO
                else:
                    launch_2d_game()

            if state == STATE_VIDEO and skip_rect.collidepoint(mouse_pos):
                stop_video()
                launch_2d_game()

    # ============ ІНТРО ============
    if state == STATE_INTRO:
        elapsed = pygame.time.get_ticks() - start_time
        screen.fill(BLACK)

        if T_START <= elapsed < T_CLEAR:
            draw_centered_text(font_small.render("Game by", True, WHITE), HEIGHT // 2 - 60)
        if T_ROMA <= elapsed < T_CLEAR:
            draw_centered_text(font_small.render("RomaStudio", True, WHITE), HEIGHT // 2 + 60)
        if elapsed >= T_TITLE:
            if not sound_played:
                if intro_sound:
                    intro_sound.play()
                sound_played = True
            draw_centered_text(font_title.render("BATHROOM", True, RED), HEIGHT // 2)
        if elapsed >= T_END:
            state = STATE_MENU

    # ============ МЕНЮ ============
    elif state == STATE_MENU:
        start_menu_music()
        screen.fill(BLACK)
        draw_centered_text(font_title.render("BATHROOM", True, RED), HEIGHT // 2 - 200)

        hovered = button_rect.collidepoint(mouse_pos)
        color = RED if hovered else GRAY
        pygame.draw.rect(screen, color, button_rect, border_radius=10)
        pygame.draw.rect(screen, WHITE, button_rect, 3, border_radius=10)
        play_surf = font_button.render("PLAY", True, WHITE)
        screen.blit(play_surf, play_surf.get_rect(center=button_rect.center))

        draw_centered_text(font_small.render("ESC — вихід", True, GRAY), HEIGHT - 60)

    # ============ ВІДЕО ============
    elif state == STATE_VIDEO:
        screen.fill(BLACK)

        if video_started:
            if not draw_video_frame():
                stop_video()
                launch_2d_game()

        if state == STATE_VIDEO:
            draw_skip_button(mouse_pos)

        clock.tick(video_fps)

    pygame.display.flip()

    if state != STATE_VIDEO:
        clock.tick(60)

stop_video()
pygame.quit()
sys.exit()