"""Export Android 7 and adaptive launchers from the transparent portrait and native field."""
from pathlib import Path
import re
from xml.etree import ElementTree as ET

from PIL import Image, ImageChops, ImageColor, ImageDraw


HERE = Path(__file__).resolve().parent
RES = HERE.parent / 'app' / 'res'
SCALE = 12
SIDE = 108 * SCALE
DENSITIES = {'mdpi': 48, 'hdpi': 72, 'xhdpi': 96, 'xxhdpi': 144, 'xxxhdpi': 192}
ANDROID = '{http://schemas.android.com/apk/res/android}'


def render_field():
    """Render the vector's linear gradient and straight polygon paths for legacy launchers."""
    root = ET.parse(RES / 'drawable-v26/launcher_field.xml').getroot()
    grad = root.find('.//gradient')
    x0, y0, x1, y1 = [float(grad.attrib[ANDROID + k]) * SCALE
                      for k in ('startX', 'startY', 'endX', 'endY')]
    dx, dy = x1 - x0, y1 - y0
    norm = dx * dx + dy * dy
    ramp = Image.linear_gradient('L').transform(
        (SIDE, SIDE), Image.Transform.AFFINE,
        (0, 0, 128, 255 * dx / norm, 255 * dy / norm,
         -(x0 * dx + y0 * dy) * 255 / norm),
        resample=Image.Resampling.BILINEAR)
    # PIL fills coordinates outside the ramp with black. Clamp the far end to white.
    far = ImageDraw.Draw(ramp)
    edge_y = lambda x: (norm + x0 * dx + y0 * dy - x * dx) / dy
    far.polygon(((0, edge_y(0)), (SIDE, edge_y(SIDE)), (SIDE, SIDE), (0, SIDE)), fill=255)
    start, end = [ImageColor.getrgb(grad.attrib[ANDROID + k]) for k in ('startColor', 'endColor')]
    palette = [round(a + (b - a) * i / 255) for i in range(256) for a, b in zip(start, end)]
    ramp.putpalette(palette)
    image = ramp.convert('RGBA')
    draw = ImageDraw.Draw(image)
    for path in root.findall('path')[1:]:
        coords = [float(n) * SCALE for n in re.findall(r'-?\d+(?:\.\d+)?', path.attrib[ANDROID + 'pathData'])]
        draw.polygon(coords, fill=path.attrib[ANDROID + 'fillColor'])
    return image


def render_portrait():
    subject = Image.open(HERE / 'launcher-duo.png').convert('RGBA')
    bounds = subject.getchannel('A').point(lambda v: 255 if v > 48 else 0).getbbox()
    if bounds is None:
        raise ValueError('Portrait is empty')
    # Size by the visible figures, leaving any faint antialiased edges intact.
    # The belt line falls just outside the 72dp static viewport.
    left, _, right, bottom = bounds
    scale = 70.5 * SCALE / (right - left)
    layer = Image.new('RGBA', (SIDE, SIDE))
    subject = subject.resize(tuple(round(v * scale) for v in subject.size), Image.Resampling.LANCZOS)
    offset = (round(SIDE / 2 - (left + right) * scale / 2), round(90.5 * SCALE - bottom * scale))
    layer.alpha_composite(subject, dest=offset)
    return layer


def export():
    foreground = render_portrait()
    adaptive = RES / 'drawable-nodpi'
    adaptive.mkdir(exist_ok=True)
    foreground.resize((432, 432), Image.Resampling.LANCZOS).save(adaptive / 'launcher_portrait.png', optimize=True)
    field = render_field()
    field.alpha_composite(foreground)
    inset = 18 * SCALE
    square = field.crop((inset, inset, SIDE - inset, SIDE - inset))
    square.convert('RGB').resize((512, 512), Image.Resampling.LANCZOS).save(RES / '_icon512.png', optimize=True)
    for basename, round_mask in (('ic_launcher', False), ('ic_launcher_round', True)):
        mask = Image.new('L', square.size)
        pen = ImageDraw.Draw(mask)
        box = (0, 0, square.width - 1, square.height - 1)
        if round_mask:
            pen.ellipse(box, fill=255)
        else:
            pen.rounded_rectangle(box, radius=square.width * .21, fill=255)
        icon = square.copy()
        icon.putalpha(ImageChops.multiply(icon.getchannel('A'), mask))
        for density, size in DENSITIES.items():
            icon.resize((size, size), Image.Resampling.LANCZOS).save(
                RES / f'mipmap-{density}' / f'{basename}.png', optimize=True)


if __name__ == '__main__':
    export()
