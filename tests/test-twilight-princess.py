"""Check the built Twilight Princess 3D page against its downloads and measured FPS data."""
from html.parser import HTMLParser
import json
import re
from pathlib import Path
import unittest
import zipfile

ROOT = Path(__file__).resolve().parents[1]
DIST = ROOT / 'dist'
DUMP_ENDPOINT = 'https://estebansforge.estebanpdn.chatgpt.site'
REPOSITORY = 'https://github.com/EstebanPdN/twilight-princess-3d'
CURRENT = json.loads((ROOT / 'public/data/port-releases.json').read_text())['ports']['dusklight']['stable']
OLD_ADDRESSES = ('dusklight.html', 'dusklight-beta-01.html', 'dusklight-beta-02.html', 'dusklight-beta-03.html')


class Page(HTMLParser):
    """Collect ids, links, attributes and the policy."""

    def __init__(self, source):
        super().__init__()
        self.ids, self.links, self.attributes = set(), [], []
        self.policy = self.refresh = None
        self.feed(source)

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        self.attributes.append((tag, attrs))
        if 'id' in attrs:
            self.ids.add(attrs['id'])
        if tag == 'a':
            self.links.append(attrs.get('href', ''))
        if tag == 'meta' and attrs.get('http-equiv') == 'Content-Security-Policy':
            self.policy = attrs['content']
        if tag == 'meta' and attrs.get('http-equiv') == 'refresh':
            self.refresh = attrs['content']


def built(name):
    path = DIST / name
    if not path.is_file():
        raise unittest.SkipTest('Run tools/build.py first')
    return path.read_text()


class TwilightPrincessTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.source = built('twilight-princess-3d.html')
        cls.page = Page(cls.source)
        cls.data = json.loads((ROOT / 'public/data/twilight-princess-3d-fps.json').read_text())

    def test_only_the_game_page_may_reach_the_dump_endpoint(self):
        self.assertIn(DUMP_ENDPOINT, self.page.policy)
        for file in DIST.glob('*.html'):
            if file.name != 'twilight-princess-3d.html':
                self.assertNotIn(DUMP_ENDPOINT, Page(file.read_text()).policy or '', file.name)

    def test_downloads_and_install_qr(self):
        for link in (CURRENT['cia'], CURRENT['url'], 'https://github.com/EstebanPdN/forge-3ds-converter/releases/latest'):
            self.assertIn(link, self.page.links)
        tag = CURRENT['version']
        self.assertIn(f'install-qr/dusklight-{tag}.png', self.source)
        self.assertIn(f'Download {tag}', self.source)
        self.assertIn(f'Install {tag}', self.source)
        self.assertRegex(self.source, r'<li class="is-current"\s*><strong>' + re.escape(tag) + '</strong>')
        # The releases of the public betas stay online, and so do their extractors.
        for tag in ('beta-01', 'beta-02', 'beta-03'):
            self.assertIn(f'{REPOSITORY}/releases/tag/{tag}', self.page.links)
        for name in ('dusklight-beta-01-extractor.zip', 'dusklight-beta-02-extractor.zip'):
            with zipfile.ZipFile(ROOT / 'public/downloads' / name) as archive:
                self.assertEqual(sorted(archive.namelist()), ['LICENSE.md', 'twilight_pack.py'])

    def test_links_from_older_release_notes_reach_their_sections(self):
        for target in ('whats-new', 'install', 'extractor', 'report', 'fps-report', 'install-title', 'extractor-title', 'report-title', 'sd-files'):
            self.assertIn(target, self.page.ids)
        for target in ('#whats-new', '#performance', '#install', '#original-hardware'):
            self.assertIn(target, self.page.links)
        start = self.source.index('id="sd-files"')
        self.assertIn('/3ds/zeldatp/data.twilight', self.source[start:self.source.index('</div', start)])
        self.assertIn('L+R+SELECT', self.source)
        self.assertIn('https://github.com/igawa6/dusklight', self.page.links)

    def test_every_version_has_a_tab_and_shares_the_measured_bars(self):
        versions = self.data['versions']
        self.assertEqual([version['id'] for version in versions], ['beta-1', 'beta-2', 'beta-3', 'full-release'])
        self.assertEqual(len(self.data['rooms']), 10)
        figure = lambda value: '30' if value == 30 else f'{value:.1f}'
        for version in versions:
            tab = re.search(rf'id="speed-tab-{version["id"]}".*?</button', self.source, re.S)[0]
            self.assertIn(f'>{figure(version["average"])}<', tab)
        panel = self.source[self.source.index('id="speed-panel"'):self.source.index('</section', self.source.index('id="speed-panel"'))]
        bars = [values.split() for values in re.findall(r'data-values="([^"]+)"', panel)]
        rooms = [[figure(room[version['id']]) for version in versions] for room in self.data['rooms']]
        percent = lambda version, count: round(100 * version[count] / version['rooms_measured'])
        slow = [percent(version, 'rooms_under_20') for version in versions]
        full = [percent(version, 'rooms_at_30') for version in versions]
        middle = [100 - low - high for low, high in zip(slow, full)]
        self.assertEqual(bars, [[str(value) for value in row] for row in (slow, middle, full)] + rooms)
        for room in self.data['rooms']:
            self.assertIn(f'>{room["room"]}<', panel)
        # Without scripts the page shows the full release: every bar at 30, in green.
        self.assertEqual(re.findall(r'--fps: ([\d.]+)', panel), ['30'] * 10)
        self.assertEqual(panel.count('class="is-green" style="--fps'), 10)

    def test_sections_follow_the_order_of_the_page(self):
        order = ['install', 'extractor', 'performance', 'whats-new', 'project-captures', 'project-journal', 'original-hardware', 'project-status', 'questions', 'report']
        positions = [self.source.index(f'id="{name}"') for name in order]
        self.assertEqual(positions, sorted(positions))

    def test_captures_exist_at_native_size(self):
        pictures = [attrs for tag, attrs in self.page.attributes if tag == 'img' and re.search(r'v1\.0/(?:.*-(?:top|bottom|eye)|console-.*)\.webp', attrs.get('src', ''))]
        console = {attrs['src'] for attrs in pictures if 'console-' in attrs['src']}
        self.assertEqual(len(console), 24)
        for picture in pictures:
            file = ROOT / 'public' / picture['src']
            self.assertTrue(file.is_file(), picture['src'])
            # Lossless WebP: both sizes minus one, 14 bits each, after the signature.
            header = file.read_bytes()[:25]
            self.assertEqual(header[12:16], b'VP8L', picture['src'])
            bits = int.from_bytes(header[21:25], 'little')
            size = ((bits & 0x3FFF) + 1, (bits >> 14 & 0x3FFF) + 1)
            self.assertEqual(size, (int(picture['width']), int(picture['height'])), picture['src'])
            self.assertEqual(size[0], 320 if '-bottom' in picture['src'] else 400)

    def test_old_addresses_open_the_game_page(self):
        for name in OLD_ADDRESSES:
            old = Page(built(name))
            self.assertTrue(old.refresh.endswith('url=twilight-princess-3d.html'), name)
            self.assertIn('twilight-princess-3d.html', old.links, name)


if __name__ == '__main__':
    unittest.main()
