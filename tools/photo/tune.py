# 행사·현장 사진을 같은 기준으로 보정하고, 얼굴을 가려 WebP 로 내보냅니다 (2027-01-02)
#
#   python3 -I tools/photo/tune.py <원본폴더> --init
#       원본 폴더에 spots.json 을 만듭니다. 사진마다 가릴 곳과 걷을 빛줄기를 적습니다.
#   python3 -I tools/photo/tune.py <원본폴더> --preview <미리보기.jpg>
#       저장소에는 아무것도 쓰지 않고, 보정 전후를 나란히 놓은 그림만 만듭니다.
#   python3 -I tools/photo/tune.py <원본폴더> --out assets/img/events/<새폴더>
#       photo-01.webp(긴 변 2000) · thumb-01.webp(긴 변 1080) 를 만듭니다.
#   python3 -I tools/photo/tune.py --measure <사진폴더>
#       이미 올린 사진이 기준 안에 있는지 재기만 합니다.
#
# spots.json : { "IMG_001.jpg": { "faces": [[x, y, 너비, 높이], …], "streaks": [[x1, y1, x2, y2, 폭], …] },
#                "IMG_002.jpg": { "faces": [] } }
#   · faces   : 가릴 얼굴·명찰·글자. streaks : 걷을 빛줄기(전등 쪽 점 → 끝 점, 줄기 폭). 없으면 빼도 됩니다.
#   · 좌표는 휴대폰에서 보이는 방향(회전 반영) 그대로의 화소입니다.
#   · 가릴 곳이 없는 사진도 "faces": [] 로 적어야 합니다. 빠뜨린 사진이 있으면 멈춥니다.
#
# 순서는 늘 같습니다: 크기 맞추기 → 빛번짐 → 검은색·밝기 → 채도 → 선명도 → 얼굴 모자이크.
# 강도는 사진을 재서 정하고 상한을 둡니다. 행사마다 손으로 바꾸지 않습니다. 기준을 바꿀 때는 STD 만 고칩니다.
import json, os, sys, warnings
import numpy as np
from PIL import Image, ImageFilter, ImageOps

ROOT = os.path.realpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..'))
EXT = ('.jpg', '.jpeg', '.png', '.webp')
# 목표 톤은 운영자가 고른 뷔페 사진(assets/img/events/20261102-folder/photo-02-redacted.jpg)을 잰 값입니다.
#   검은색은 깊고 색이 끼지 않게, 중간 밝기는 따뜻하고 진하게, 흰 테이블보는 환하게.
STD = {
    'photo': 2000, 'thumb': 1080, 'min_long': 1600,   # 긴 변. 원본이 작으면 키우지 않습니다
    'glare': .9,                                      # 빛번짐을 걷는 세기
    'curve': ((1, 3), (10, 14), (25, 28), (50, 80), (75, 155), (95, 207)),   # (밝기 순위 %, 목표 밝기)
    'curve_mix': .62,    # 목표로 다가가는 정도. 1이면 모든 사진이 똑같은 밝기 분포가 됩니다
    'lift_max': 1.7,     # 어두운 곳을 밝히는 상한(넘으면 잡티가 뜹니다)
    'sat': 93, 'sat_max': 2.0, 'sat_cool': 1.12,     # 파랑·보라 조명은 덜 올립니다
    'sharp': 42, 'sharp_max': .9,
    'quality': 84,
}
# 올려도 되는 범위. 벗어나면 알려 줍니다
OK = {'선명도': (18, 62), '검은색': (0, 14), '밝기': (65, 150), '채도': (0, 118)}
W = np.array([.299, .587, .114], np.float32)


def stop(msg):
    sys.exit('멈춤: ' + msg)


def arr(im): return np.asarray(im, np.float32)
def img(a): return Image.fromarray(np.clip(a + .5, 0, 255).astype(np.uint8))
def blur(ch, r): return arr(img(ch).filter(ImageFilter.GaussianBlur(r)))


def fit(im, long):
    im = im.copy()
    if max(im.size) > long: im.thumbnail((long, long), Image.LANCZOS)
    return im


def measure(im):
    s = fit(im, 1000); L = arr(s) @ W
    lap = 4 * L[1:-1, 1:-1] - L[:-2, 1:-1] - L[2:, 1:-1] - L[1:-1, :-2] - L[1:-1, 2:]
    return {'선명도': float(lap.std()), '검은색': float(np.percentile(L, 1)), '밝기': float(L.mean()),
            '채도': float(arr(s.convert('HSV'))[..., 1].mean())}


def warn(m): return [f'{k} {m[k]:.0f} (기준 {a}~{b})' for k, (a, b) in OK.items() if not a <= m[k] <= b]


def small(a, w=500):
    im = img(a); return im.resize((w, max(1, round(im.height * w / im.width))), Image.LANCZOS) if im.width > w else im


def deglare(a, streaks, scale):
    """적어 준 빛줄기만 뺍니다. 띠를 세로로 펴서 양옆 밝기를 기준으로 삼고, 그보다 밝은 만큼만 덜어 냅니다.
    (자동으로 찾게 해 보니 옷·기둥·화면에 얼룩이 생겨, 사람이 확인한 자리만 처리합니다.)"""
    H, Wd = a.shape[:2]; a = a.copy()
    for x1, y1, x2, y2, w in streaks:
        p = np.array([x1, y1], np.float64) * scale; q = np.array([x2, y2], np.float64) * scale; w = max(8., w * scale * .6)
        n = float(np.hypot(*(q - p))); u = (q - p) / max(n, 1); v = np.array([-u[1], u[0]])
        half = 1.5 * w; size = (int(2 * half) + 1, int(n) + 1); o = p - v * half
        m = (v[0], u[0], o[0], v[1], u[1], o[1])            # 편 그림의 (가로, 세로) → 사진 좌표
        band = np.stack([np.asarray(Image.fromarray(a[..., c]).transform(size, Image.AFFINE, m, Image.BILINEAR, fillcolor=-1)) for c in range(3)], -1)
        t = (np.arange(size[0]) - half) / w; side = [(t < -.95), (t > .95)]
        rows = max(3, min(60, size[1] // 24)); cut = np.linspace(0, size[1], rows + 1).astype(int); ex = np.zeros((rows, size[0], 3), np.float32)
        for r in range(rows):
            b = np.where(band[cut[r]:cut[r + 1]] < 0, np.nan, band[cut[r]:cut[r + 1]])
            with warnings.catch_warnings():
                warnings.simplefilter('ignore')     # 사진 밖으로 나간 칸
                prof = np.nanpercentile(b, 40, axis=0); ends = [np.nanpercentile(prof[k], 40, axis=0) for k in side]
            ends = [np.where(np.isnan(e), ends[1 - i], e) for i, e in enumerate(ends)]
            mix = np.clip((t + 1) / 2, 0, 1)[:, None]
            ex[r] = np.nan_to_num(np.clip(prof - (ends[0] * (1 - mix) + ends[1] * mix), 0, 95))
        for _ in range(3): ex = (np.pad(ex, ((1, 1), (0, 0), (0, 0)), mode='edge')[:-2] + 2 * ex + np.pad(ex, ((1, 1), (0, 0), (0, 0)), mode='edge')[2:]) / 4
        k = max(3, int(w * .16) | 1); c = np.cumsum(np.pad(ex, ((0, 0), (k // 2 + 1, k // 2), (0, 0)), mode='edge'), 1); ex = (c[:, k:] - c[:, :-k]) / k
        y = np.linspace(0, 1, size[1]); fade = np.clip(y / .03, 0, 1) * np.clip((1 - y) / .12, 0, 1)
        fade = fade[:, None] * np.clip((1.05 - np.abs(t)) / .25, 0, 1)
        inv = np.linalg.inv(np.array([[m[0], m[1], m[2]], [m[3], m[4], m[5]], [0, 0, 1]])).ravel()[:6]
        L = a @ W; sun = 1 - np.clip((L - 195) / 45, 0, 1)   # 전구 자체는 그대로
        for c in range(3):
            e = np.asarray(Image.fromarray(ex[..., c].astype(np.float32)).resize(size, Image.BICUBIC)) * fade
            e = np.asarray(Image.fromarray(e.astype(np.float32)).transform((Wd, H), Image.AFFINE, tuple(inv), Image.BILINEAR))
            a[..., c] -= np.clip(e * STD['glare'], 0, a[..., c] * .85) * sun
    return np.clip(a, 0, 255)


def tone(a):
    L = a @ W; t = arr(small(a)) @ W
    q = np.percentile(t, [p for p, _ in STD['curve']]); goal = np.array([g for _, g in STD['curve']], np.float32)
    bright = np.median(t) > 120
    mix = np.full(len(q), STD['curve_mix'], np.float32)
    mix[0] = 1                                            # 검은색은 늘 맞춥니다. 여기가 뜨면 뿌옇습니다
    if bright: mix[2:] = 0                                # 흰 홀 사진은 검은색만 잡고 밝기는 그대로
    y = q + (goal - q) * mix
    y = np.minimum(y, q * STD['lift_max'] + 1)            # 어두운 곳을 무리하게 밝히지 않습니다
    y[0] = min(y[0], q[0])                                # 이미 검은 곳은 다시 띄우지 않습니다
    x = np.concatenate([[0], q, [255]]); y = np.concatenate([[0], y, [255]])
    for i in range(1, len(x)):                            # 순서가 뒤집히거나 계단이 생기지 않게
        x[i] = max(x[i], x[i - 1] + .5); y[i] = max(y[i], y[i - 1] + .25 * (x[i] - x[i - 1]))
    lut = np.interp(np.arange(256), x, np.minimum(y, 255))
    k = np.exp(-np.linspace(-2, 2, 33) ** 2); lut = np.convolve(np.pad(lut, 16, mode='reflect', reflect_type='odd'), k / k.sum(), 'valid')
    n = np.interp(L, np.arange(256), np.clip(lut, 0, 255))
    return np.clip(a * (n / np.maximum(L, 1))[..., None], 0, 255)


def color(a):
    s = measure(img(a))['채도']; g = float(np.clip(STD['sat'] / max(s, 1), 1, STD['sat_max']))
    if np.median(arr(small(a)) @ W) > 120: g = min(g, 1.15)   # 흰 홀에 색이 끼지 않게
    L = a @ W; c = a - L[..., None]; amp = np.abs(c).max(-1)
    warm = np.clip((a[..., 0] - a[..., 2]) / 24 + .5, 0, 1)
    k = (min(g, STD['sat_cool']) - 1) * (1 - warm) + (g - 1) * warm
    k *= 1 - np.clip(amp / 150, 0, 1)                     # 이미 진한 색은 덜
    k = 1 + k * np.clip((L - 22) / 40, 0, 1) - .35 * np.clip((30 - L) / 30, 0, 1)   # 검은색에서는 색을 뺍니다
    return np.clip(L[..., None] + c * k[..., None], 0, 255)


def sharpen(im):
    now = measure(im)['선명도']
    k = float(np.clip((STD['sharp'] - now) / 26, 0, STD['sharp_max']))
    if k < .05: return im
    a = arr(im); L = a @ W; d = L - blur(L, max(im.size) / 2000 * 1.5)
    d = np.sign(d) * np.maximum(np.abs(d) - 1.5, 0)       # 잡티는 키우지 않습니다
    return img(a + np.clip(d * k, -14, 14)[..., None])


def mosaic(im, boxes, scale):
    """가릴 곳마다 평균색 네모로 덮습니다. 흐림 처리와 달리 되돌릴 수 없고 둘레가 뿌옇게 번지지 않습니다."""
    im = im.copy()
    for x, y, w, h in boxes:
        px, py = w * .1, h * .1
        b = [int(max(0, (x - px) * scale)), int(max(0, (y - py) * scale)),
             int(min(im.width, np.ceil((x + w + px) * scale))), int(min(im.height, np.ceil((y + h + py) * scale)))]
        if b[2] <= b[0] or b[3] <= b[1]: stop(f'가릴 곳이 사진 밖입니다: {[x, y, w, h]}')
        size = (b[2] - b[0], b[3] - b[1]); cell = max(size) / 6
        n = (max(1, round(size[0] / cell)), max(1, round(size[1] / cell)))
        im.paste(im.crop(b).resize(n, Image.BOX).resize(size, Image.NEAREST), b[:2])
    return im


def load(path):
    with Image.open(path) as im:
        return ImageOps.exif_transpose(im).convert('RGB')  # 위치 정보 같은 EXIF 는 내보내지 않습니다


def process(src, spot):
    im = fit(src, STD['photo']); scale = im.width / src.width
    a = color(tone(deglare(arr(im), spot.get('streaks', []), scale)))
    return mosaic(sharpen(img(a)), spot['faces'], scale)


def photos(d):
    if not os.path.isdir(d): stop('폴더가 없습니다: ' + d)
    return sorted(f for f in os.listdir(d) if f.lower().endswith(EXT))


def read_spots(d, names):
    p = os.path.join(d, 'spots.json')
    if not os.path.isfile(p): stop('spots.json 이 없습니다. 먼저 --init 으로 만들고 가릴 곳을 적어 주세요')
    with open(p, encoding='utf-8') as f: spots = json.load(f)
    miss = [n for n in names if not isinstance(spots.get(n), dict) or not isinstance(spots[n].get('faces'), list)]
    if miss: stop('가릴 곳을 확인하지 않은 사진: ' + ', '.join(miss) + ' (없으면 "faces": [] 로 적기)')
    for n in names:
        for key, size in (('faces', 4), ('streaks', 5)):
            for b in spots[n].get(key, []):
                if not (isinstance(b, list) and len(b) == size and all(isinstance(v, (int, float)) for v in b) and min(b[2:] if size == 4 else b[4:]) > 0):
                    stop(f'{n} 의 {key} 형식이 잘못됐습니다: {b}')
    return spots


def line(name, im, extra=()):
    m = measure(im); w = list(extra) + warn(m)
    print(f'{name}  {im.width}x{im.height}  ' + '  '.join(f'{k} {v:.0f}' for k, v in m.items()) + ('   ! ' + ', '.join(w) if w else ''))
    return bool(w)


def main(v):
    if len(v) == 2 and v[0] == '--measure':
        bad = sum(line(n, load(os.path.join(v[1], n))) for n in photos(v[1])); print(f'기준을 벗어난 사진 {bad}장'); return
    if not v or v[0].startswith('-'): stop('쓰는 법은 이 파일 맨 위에 있습니다')
    src = os.path.realpath(v[0]); names = photos(src)
    if not names:
        stop('읽을 수 있는 사진이 없습니다. 아이폰 HEIC 는 JPG 로 바꿔 주세요')
    if src == ROOT or src.startswith(ROOT + os.sep):
        stop('원본은 저장소 밖에 두세요. 공개 저장소에 원본이 올라가거나, 이미 보정한 사진을 또 보정하게 됩니다')
    if v[1:] == ['--init']:
        p = os.path.join(src, 'spots.json')
        if os.path.exists(p): stop('spots.json 이 이미 있습니다')
        with open(p, 'w', encoding='utf-8') as f: json.dump({n: {'faces': None, 'streaks': []} for n in names}, f, ensure_ascii=False, indent=1)
        print(f'{p} 를 만들었습니다. 사진 {len(names)}장의 null 을 가릴 곳 목록으로 바꿔 주세요'); return
    if len(v) != 3 or v[1] not in ('--preview', '--out'): stop('--init · --preview <그림> · --out <새폴더> 가운데 하나를 쓰세요')
    spots = read_spots(src, names); dst = os.path.realpath(v[2])
    if v[1] == '--out' and os.path.exists(dst) and os.listdir(dst):
        stop('이미 사진이 있는 폴더입니다. 사진은 1년 캐시되므로 새 폴더 이름(-v2 등)을 쓰세요')
    if v[1] == '--preview' and dst.startswith(ROOT + os.sep): stop('미리보기는 저장소 밖에 만드세요')
    rows = []; bad = 0
    if v[1] == '--out': os.makedirs(dst, exist_ok=True)
    for i, n in enumerate(names, 1):
        raw = load(os.path.join(src, n)); out = process(raw, spots[n])
        small = [f'원본이 작음(긴 변 {max(raw.size)})'] if max(raw.size) < STD['min_long'] else []
        bad += line(f'{i:02} {n}', out, small)
        if v[1] == '--out':
            out.save(os.path.join(dst, f'photo-{i:02}.webp'), 'WEBP', quality=STD['quality'], method=6)
            fit(out, STD['thumb']).save(os.path.join(dst, f'thumb-{i:02}.webp'), 'WEBP', quality=STD['quality'], method=6)
        else:   # 보정 전 칸에도 얼굴은 가립니다
            rows.append([fit(mosaic(fit(raw, STD['photo']), spots[n]['faces'], min(1, STD['photo'] / max(raw.size))), 900), fit(out, 900)])
    if rows:
        H = sum(max(a.height, b.height) + 12 for a, b in rows); sheet = Image.new('RGB', (1812, H), 'white'); y = 0
        for a, b in rows: sheet.paste(a, (0, y)); sheet.paste(b, (912, y)); y += max(a.height, b.height) + 12
        os.makedirs(os.path.dirname(dst), exist_ok=True); sheet.save(dst, quality=90)
        print('왼쪽 보정 전, 오른쪽 보정 후:', dst)
    print(f'사진 {len(names)}장 · 기준을 벗어난 사진 {bad}장')


if __name__ == '__main__': main(sys.argv[1:])
