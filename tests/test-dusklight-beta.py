"""Check the built Dusklight beta page against its downloads and measured FPS data."""
from html.parser import HTMLParser
import json
from pathlib import Path
import unittest
import zipfile

ROOT = Path(__file__).resolve().parents[1]
DIST = ROOT / 'dist'
DUMP_ENDPOINT = 'https://estebansforge.estebanpdn.chatgpt.site'
CIA = 'https://github.com/EstebanPdN/dusklight-3ds/releases/download/beta-02/DuskLight-Public-Beta-02.cia'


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
        cls.source = built('dusklight-beta-02.html')
        cls.page = Page(cls.source)
        cls.data = json.loads((ROOT / 'public/data/dusklight-beta-02-fps.json').read_text())

    def test_only_the_beta_page_may_reach_the_dump_endpoint(self):
        self.assertIn(DUMP_ENDPOINT, self.page.policy)
        self.assertNotIn(DUMP_ENDPOINT, Page(built('dusklight.html')).policy)
        self.assertNotIn(DUMP_ENDPOINT, Page(built('dusklight-beta-01.html')).policy)

    def test_downloads_and_install_qr(self):
        self.assertIn(CIA, self.page.links)
        self.assertIn('https://github.com/EstebanPdN/dusklight-3ds/releases/tag/beta-02', self.page.links)
        self.assertIn('https://github.com/EstebanPdN/forge-3ds-converter/releases/latest', self.page.links)
        self.assertIn('assets/dusklight/public-beta-02-qr.png', self.source)
        self.assertIn('downloads/dusklight-beta-02-extractor.zip', self.page.links)
        for name in ('dusklight-beta-01-extractor.zip', 'dusklight-beta-02-extractor.zip'):
            with zipfile.ZipFile(ROOT / 'public/downloads' / name) as archive:
                self.assertEqual(sorted(archive.namelist()), ['LICENSE.md', 'twilight_pack.py'])

    def test_hero_buttons_and_old_anchors_reach_their_sections(self):
        for target in ('install', 'extractor', 'report', 'fps-report', 'install-title', 'extractor-title', 'report-title'):
            self.assertIn(target, self.page.ids)
        for target in ('#install', '#extractor', '#report', '#fps-report'):
            self.assertIn(target, self.page.links)
        start = self.source.index('id="sd-files"')
        sd_files = self.source[start:self.source.index('</div', start)]
        for name in ('/3ds/DuskLight/', 'zelda.twilight', 'zelda.lod'):
            self.assertIn(name, sd_files)

    def test_report_tables_match_the_measured_data(self):
        cells = self.page.cells
        for row in self.data['distribution']:
            self.assertIn(str(row['rooms']), cells)
        for row in self.data['by_area']:
            self.assertIn(row['area'], cells)
            self.assertIn(str(row['fps']), cells)
        for row in self.data['by_activity']:
            self.assertIn(row['activity'], cells)
            self.assertIn(str(row['fps']), cells)
        for row in self.data['examples']:
            self.assertIn(row['room'], cells)
            self.assertIn(f"{row['before']:.2f}", cells)
            self.assertIn(f"{row['after']:.2f}", cells)
        counts = [attrs['data-count'] for tag, attrs in self.page.attributes if 'data-count' in attrs]
        overall = self.data['overall']
        self.assertEqual(
            counts,
            [str(overall['mean_fps_per_room']), str(self.data['rooms_passing_full_target']['passing']),
             f"{overall['median_fps']:.1f}", str(overall['cap_fps'])],
        )
        self.assertIn(f"{overall['rooms_measured']} rooms ({overall['hours_measured']} hours of play)", self.source)
        self.assertIn('16–20 FPS', self.source)

    def test_public_beta_01_address_moves_to_beta_02(self):
        old = Page(built('dusklight-beta-01.html'))
        self.assertTrue(old.refresh.endswith('url=dusklight-beta-02.html'))
        self.assertIn('dusklight-beta-02.html', old.links)


if __name__ == '__main__':
    unittest.main()
