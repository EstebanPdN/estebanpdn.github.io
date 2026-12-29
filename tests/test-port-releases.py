"""Check release labels independently of page layout and development progress."""
from pathlib import Path
import json
import sys
import unittest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'tools'))
from port_releases import render_release_metadata, render_collection


class PortReleaseTests(unittest.TestCase):
    def test_channel_labels_match_the_registry_and_installation_links(self):
        ports = json.loads((ROOT / 'public/data/port-releases.json').read_text())['ports']
        for key, entry in ports.items():
            if not entry.get('page'):
                continue
            with self.subTest(project=key):
                html = render_release_metadata(f'<!-- port-release: {key} -->', ROOT)
                status = render_release_metadata(f'<!-- port-status: {key} completed -->', ROOT)
                guide = (ROOT / 'dist' / entry['page']).read_text()
                self.assertNotIn('{{release:', guide)
                release = entry.get('stable') or entry.get('beta')
                if not release:
                    self.assertIn('No public release yet', html)
                    continue
                self.assertIn(release['url'], guide)
                if entry.get('stable'):
                    self.assertIn('Stable release · ' + release['version'], html)
                    self.assertEqual(status, 'Completed · ' + release['version'])
                    if entry.get('experimental'):
                        self.assertIn('Experimental · ' + entry['experimental']['version'], html)
                        self.assertIn(entry['experimental']['url'], html)
                else:
                    self.assertNotIn('Stable release', html)
                    self.assertIn(entry['page'] + '#install', html)
                    label = 'Beta ' + release['version'].split('-')[1]
                    self.assertEqual(status, 'In development · ' + label)
                    self.assertIn(f'>{label} · Play now</a>', html)
                    self.assertNotIn('public beta', guide.casefold())
                    self.assertIn('id="install"', guide)
        viper = (ROOT / 'dist/red-viper-color.html').read_text()
        self.assertIn('CIA replaces Red Viper', viper)
        self.assertNotIn('UNRELEASED', viper)

    def test_beta_promotion_moves_the_card_and_enables_the_carousel(self):
        ports = json.loads((ROOT / 'public/data/port-releases.json').read_text())['ports']
        source = (ROOT / 'src/pages/index.html').read_text()
        ports['worms'] = {'stable': None, 'beta': {'version': 'beta-03'}}
        self.assertNotIn('data-console="worms"', render_collection(source, ports))
        ports['worms'] = {'stable': {'version': 'v1.0'}}
        html = render_collection(source, ports)
        self.assertIn('data-console="worms"', html)
        self.assertIn('game-channel game-worms', html.split('class="library-heading-row development-heading"')[0])
        self.assertEqual(html.count('game-channel game-worms'), 1)

    def test_download_buttons_use_all_files_and_keep_the_port_identity(self):
        snapshot = json.loads((ROOT / 'public/data/port-downloads.json').read_text())
        total = 0
        for project, record in snapshot.items():
            subtotal = sum(f['count'] for version in record['versions'] for f in version['files'])
            total += subtotal
            if project == 'mutiny':
                continue  # The catalog lists it but there is no standalone page.
            markup = render_release_metadata(f'<!-- port-release: {project} -->', ROOT)
            self.assertIn(f'data-dl-open="{project}"', markup)
            self.assertIn(f'data-dl-count>{subtotal:,}</strong>', markup)
        overview = render_release_metadata('<!-- port-downloads -->', ROOT)
        self.assertIn('data-dl-open="all"', overview)
        self.assertIn(f'data-dl-count>{total:,}</strong>', overview)

    def test_unknown_project_fails_the_build(self):
        with self.assertRaises(KeyError):
            render_release_metadata('<!-- port-release: unknown -->', ROOT)


if __name__ == '__main__':
    unittest.main()
