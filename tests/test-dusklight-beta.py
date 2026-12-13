"""Check the built Dusklight beta page against its downloads and measured FPS data."""
from html.parser import HTMLParser
import json
import re
from pathlib import Path
import unittest
import zipfile

ROOT = Path(__file__).resolve().parents[1]
DIST = ROOT / 'dist'
DUMP_ENDPOINT = 'https://estebansforge.estebanpdn.chatgpt.site'
CIA = 'https://github.com/EstebanPdN/dusklight-3ds/releases/download/beta-03/DuskLight-Public-Beta-03.cia'


class Page(HTMLParser):
    """Collect ids, links, the policy and the text inside every table cell."""

    def __init__(self, source):
        super().__init__()
        self.ids, self.links, self.cells, self.attributes = set(), [], [], []
        self.policy = self.refresh = None
        self.cell = None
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
        if tag in ('th', 'td'):
            self.cell = []

    def handle_endtag(self, tag):
        if tag in ('th', 'td') and self.cell is not None:
            self.cells.append(''.join(self.cell).strip())
            self.cell = None

    def handle_data(self, data):
        if self.cell is not None:
            self.cell.append(data)


def built(name):
    path = DIST / name
    if not path.is_file():
        raise unittest.SkipTest('Run tools/build.py first')
    return path.read_text()


class DusklightBetaTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.source = built('dusklight-beta-03.html')
        cls.page = Page(cls.source)
        cls.data = json.loads((ROOT / 'public/data/dusklight-beta-03-fps.json').read_text())

    def test_only_the_beta_page_may_reach_the_dump_endpoint(self):
        self.assertIn(DUMP_ENDPOINT, self.page.policy)
        self.assertNotIn(DUMP_ENDPOINT, Page(built('dusklight.html')).policy)
        for old in ('dusklight-beta-01.html', 'dusklight-beta-02.html'):
            self.assertNotIn(DUMP_ENDPOINT, Page(built(old)).policy)

    def test_downloads_and_install_qr(self):
        self.assertIn(CIA, self.page.links)
        self.assertIn('https://github.com/EstebanPdN/dusklight-3ds/releases/tag/beta-03', self.page.links)
        self.assertIn('https://github.com/EstebanPdN/forge-3ds-converter/releases/latest', self.page.links)
        self.assertIn('assets/dusklight/public-beta-03-qr.png', self.source)
        self.assertIn('downloads/dusklight-beta-02-extractor.zip', self.page.links)
        for name in ('dusklight-beta-01-extractor.zip', 'dusklight-beta-02-extractor.zip'):
            with zipfile.ZipFile(ROOT / 'public/downloads' / name) as archive:
                self.assertEqual(sorted(archive.namelist()), ['LICENSE.md', 'twilight_pack.py'])

    def test_hero_buttons_and_old_anchors_reach_their_sections(self):
        for target in ('whats-new', 'install', 'extractor', 'report', 'fps-report', 'install-title', 'extractor-title', 'report-title'):
            self.assertIn(target, self.page.ids)
        for target in ('#whats-new', '#install', '#extractor', '#report'):
            self.assertIn(target, self.page.links)
        start = self.source.index('id="sd-files"')
        sd_files = self.source[start:self.source.index('</div', start)]
        for name in ('/3ds/DuskLight/', 'zelda.twilight', 'zelda.lod'):
            self.assertIn(name, sd_files)

    def test_comparison_matches_the_release_notes(self):
        cells = self.page.cells
        for row in self.data['comparison']:
            self.assertIn(row['measure'], cells)
            self.assertIn(row['beta_02'], cells)
            self.assertIn(row['beta_03'], cells)
        counts = [attrs['data-count'] for tag, attrs in self.page.attributes if 'data-count' in attrs]
        self.assertEqual(counts, ['28.0', '28.8', '31', '1'])
        self.assertIn(f"same {self.data['rooms_compared']} rooms", self.source)
        self.assertIn('Palace of Twilight near 18', self.source)

    def test_captures_exist_at_native_size(self):
        shots = re.findall(r'src="(assets/dusklight/beta-03/[a-z-]+-(top|bottom)\.webp)"\s+width="(\d+)"\s+height="(\d+)"', self.source)
        self.assertEqual(len(shots), 12)
        for path, screen, width, height in shots:
            self.assertTrue((ROOT / 'public' / path).is_file(), path)
            self.assertEqual((width, height), ('400' if screen == 'top' else '320', '240'))
        self.assertIn('https://github.com/igawa6/dusklight', self.page.links)
        self.assertIn('L+R+SELECT', self.source)

    def test_old_beta_addresses_move_to_beta_03(self):
        for name in ('dusklight-beta-01.html', 'dusklight-beta-02.html'):
            old = Page(built(name))
            self.assertTrue(old.refresh.endswith('url=dusklight-beta-03.html'))
            self.assertIn('dusklight-beta-03.html', old.links)


if __name__ == '__main__':
    unittest.main()
