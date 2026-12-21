#!/usr/bin/env python3
"""Build link-preview images and crawler-readable track links.

Run from any directory: python3 scripts/build_sharing.py [track-id ...]
With track ids, only those cards and pages are rebuilt.
Requires Pillow. index.html is the source of truth for tracks.
A card with class is-beat (a "solo beat", title still ciphered) gets green accents
instead of red; with data-cipher it keeps the cipher shown in index.html as its title.
"""
from html import escape
from html.parser import HTMLParser
from hashlib import sha256
from pathlib import Path
from urllib.parse import unquote, urlsplit

import sys

from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parents[1]
SITE = 'https://' + (ROOT / 'CNAME').read_text().strip()
SITE_NAME = 'RocciaMusic.com'
ALBUM_TITLE = 'SUPERPERSONA'
OUTPUT = ROOT / 'assets' / 'share'
RED = '#f22443'
GREEN = '#3bff55'


class Tracks(HTMLParser):
    def __init__(self):
        super().__init__()
        self.items = []
        self.current = None
        self.depth = 0
        self.track_depth = 0
        self.version = None
        self.in_title = False

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        if tag == 'div':
            self.depth += 1
        if 'giradischi-item' in a.get('class', '').split() and 'data-unreleased' not in a:
            self.current = {'id': a['data-track-id'], 'title': '', 'beat': 'is-beat' in a['class'].split(), 'cipher': 'data-cipher' in a}
            self.track_depth = self.depth
            self.has_versions = False
        if self.current is None:
            return
        if tag == 'h2' and 'track-title' in a.get('class', '').split():
            self.in_title = True
        if tag == 'button' and 'data-version' in a:
            self.version = {**self.current, 'id': a['data-version'], 'title': a['data-title']}
            self.has_versions = True
        if tag in ('img', 'audio'):
            target = self.version or self.current
            target['image' if tag == 'img' else 'audio'] = unquote(urlsplit(a['src']).path)

    def handle_endtag(self, tag):
        if tag == 'button' and self.version:
            self.items.append(self.version)
            self.version = None
        if tag == 'h2':
            self.in_title = False
        if tag == 'div':
            if self.current is not None and self.depth == self.track_depth:
                self.current['title'] = self.current['title'].strip()
                if not self.has_versions:
                    self.items.append(self.current)
                self.current = None
            self.depth -= 1

    def handle_data(self, data):
        if self.current is not None and self.in_title:
            self.current['title'] += data


def font(size, bold=False):
    names = (
        '/System/Library/Fonts/Supplemental/Arial Bold.ttf' if bold else '/System/Library/Fonts/Supplemental/Arial.ttf',
        '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf' if bold else '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf',
    )
    for name in names:
        if Path(name).exists():
            return ImageFont.truetype(name, size)
    raise RuntimeError('Install Arial or DejaVu Sans to generate sharing cards.')


def mono(size):
    for name in ('/System/Library/Fonts/Menlo.ttc', '/usr/share/fonts/truetype/dejavu/DejaVuSansMono-Bold.ttf'):
        if Path(name).exists():
            return ImageFont.truetype(name, size, index=1) if name.endswith('.ttc') else ImageFont.truetype(name, size)
    return font(size, True)


def split_title(track):
    # Released: "Artist - Title". Solo beat: "CIPHER — Subject".
    title, _, subtitle = track['title'].partition(' — ' if track['beat'] else ' - ')
    return title.strip(), subtitle.strip()


def share_title(track):
    title, subtitle = split_title(track)
    return f'{title} — {subtitle} · Solo beat' if track['beat'] else track['title']


def card(track):
    image = Image.new('RGB', (1080, 1080), '#09090c')
    draw = ImageDraw.Draw(image)
    draw.rounded_rectangle((28, 28, 1052, 1052), radius=32, outline='#29292f', width=2)
    accent = GREEN if track['beat'] else RED
    draw.rounded_rectangle((60, 61, 68, 87), radius=4, fill=accent)
    draw.text((84, 55), ALBUM_TITLE, font=font(30, True), fill='#f5f5f7')
    if track['beat']:
        label = 'SOLO BEAT'
        label_font = mono(20)
        width = draw.textlength(label, font=label_font) + 64
        draw.rounded_rectangle((1020 - width, 50, 1020, 96), radius=23, fill='#0c1f0f', outline='#1f7a2b', width=2)
        draw.ellipse((1020 - width + 20, 67, 1020 - width + 32, 79), fill=accent)
        draw.text((1000, 73), label, font=label_font, fill='#7cff8a', anchor='rm')
    else:
        draw.text((1020, 61), 'ASCOLTA IL BRANO', font=font(21), fill='#a6a6b2', anchor='ra')
    sprite = Image.open(ROOT / track['image']).convert('RGBA')
    sprite = sprite.crop(sprite.getchannel('A').getbbox())
    sprite.thumbnail((760, 680), Image.Resampling.LANCZOS)
    image.paste(sprite, ((1080 - sprite.width) // 2, 122 + (680 - sprite.height) // 2), sprite)
    title, subtitle = split_title(track)
    # Only a still-secret title uses the monospace cipher look; a public beat title stays in the album font.
    title_font = mono if track['cipher'] else (lambda size: font(size, True))
    size = 76
    while draw.textlength(title, font=title_font(size)) > 940:
        size -= 1
    draw.text((60, 822), title, font=title_font(size), fill='#ffffff')
    draw.text((62, 916), subtitle, font=font(36), fill='#c5c5cf')
    draw.line((60, 985, 1020, 985), fill='#34343d', width=2)
    draw.text((62, 1004), SITE_NAME, font=font(22), fill='#a6a6b2')
    draw.text((1020, 1004), 'PREMI PLAY', font=font(22, True), fill=accent, anchor='ra')
    image.save(OUTPUT / f"{track['id']}.jpg", quality=93, optimize=True)


def page(track):
    track_id = track['id']
    title = escape(share_title(track), quote=True)
    if track['beat'] and track['cipher']:
        description = escape(f"Ascolta il beat {split_title(track)[1]} su {SITE_NAME}. Titolo non ancora annunciato: apri e premi play.", quote=True)
    elif track['beat']:
        description = escape(f"Ascolta il beat {track['title']} su {SITE_NAME}. Apri il brano e premi play.", quote=True)
    else:
        description = escape(f"Ascolta {track['title']} su {SITE_NAME}. Apri il brano e premi play.", quote=True)
    url = f'{SITE}/brani/{track_id}/'
    image_version = sha256((OUTPUT / f'{track_id}.jpg').read_bytes()).hexdigest()[:12]
    image_path = f'assets/share/{track_id}.jpg?v={image_version}'
    image_url = f'{SITE}/{image_path}'
    destination = f'../../?track={track_id}'
    directory = ROOT / 'brani' / track_id
    directory.mkdir(parents=True, exist_ok=True)
    # Real metadata in static HTML is essential: chat crawlers do not run main.js.
    # Visitors never see this page: the redirect runs first, the page is empty and dark, and the
    # tab keeps the site's usual title. The track title lives only in the preview metadata.
    # A plain link remains if JS is off.
    (directory / 'index.html').write_text(f'''<!doctype html>
<html lang="it" prefix="og: https://ogp.me/ns#">
  <head>
    <meta charset="utf-8" />
    <script>window.location.replace('{destination}');</script>
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>{SITE_NAME}</title>
    <meta name="description" content="{description}" />
    <link rel="canonical" href="{url}" />
    <meta property="og:site_name" content="{SITE_NAME}" />
    <meta property="og:locale" content="it_IT" />
    <meta property="og:type" content="music.song" />
    <meta property="og:title" content="{title}" />
    <meta property="og:description" content="{description}" />
    <meta property="og:url" content="{url}" />
    <meta property="og:image" content="{image_url}" />
    <meta property="og:image:secure_url" content="{image_url}" />
    <meta property="og:image:type" content="image/jpeg" />
    <meta property="og:image:width" content="1080" />
    <meta property="og:image:height" content="1080" />
    <meta property="og:image:alt" content="Giradischi e copertina di {title}" />
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:title" content="{title}" />
    <meta name="twitter:description" content="{description}" />
    <meta name="twitter:image" content="{image_url}" />
    <meta name="theme-color" content="#09090c" />
    <style>
      :root {{ color-scheme: dark; }}
      html, body {{ margin: 0; min-height: 100%; background: #09090c; }}
      a {{ display: block; padding: 24px; color: #fff; font: 16px/1.5 system-ui, sans-serif; text-align: center; }}
    </style>
  </head>
  <body>
    <noscript><a href="{destination}">{SITE_NAME}</a></noscript>
  </body>
</html>
''')


def main():
    tracks = Tracks()
    tracks.feed((ROOT / 'index.html').read_text())
    OUTPUT.mkdir(parents=True, exist_ok=True)
    only = set(sys.argv[1:])
    for track in tracks.items:
        if only and track['id'] not in only:
            continue
        card(track)
        page(track)
        print(f"Built link preview: {track['title']}", flush=True)


if __name__ == '__main__':
    main()
