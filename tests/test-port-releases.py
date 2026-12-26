"""Check release labels independently of page layout and development progress."""
from pathlib import Path
import json
import sys
import unittest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'tools'))
from port_releases import render_release_metadata


class PortReleaseTests(unittest.TestCase):
    def test_stable_and_experimental_channels_are_distinct(self):
        html = render_release_metadata('<!-- port-release: minish -->', ROOT)
        self.assertIn('Stable release · v2.2', html)
        self.assertIn('Experimental · v2.2-E1', html)
        self.assertIn('/releases/tag/v2.2-E1', html)

    def test_completion_does_not_hide_public_version(self):
        self.assertEqual(render_release_metadata('<!-- port-status: alttp completed -->', ROOT), 'Completed · v4.1')

    def test_viper_beta_links_to_install_and_warns_about_replacement(self):
        html = render_release_metadata('<!-- port-release: viper -->', ROOT)
        self.assertIn('red-viper-color.html#install', html)
        self.assertIn('Public Beta 01', html)
        guide = (ROOT / 'src/pages/red-viper-color.html').read_text()
        self.assertIn('id="install"', guide)
        self.assertIn('/red-viper-color-3ds/releases/tag/beta-01', guide)
        self.assertIn('CIA replaces Red Viper', guide)
        self.assertNotIn('UNRELEASED', guide)

    def test_twilight_princess_links_its_full_release(self):
        html = render_release_metadata('<!-- port-release: dusklight -->', ROOT)
        self.assertIn('EstebanPdN/twilight-princess-3d/releases/tag/v1.1', html)
        self.assertIn('Stable release · v1.1', html)
        self.assertNotIn('Beta', html)
        self.assertEqual(render_release_metadata('<!-- port-status: dusklight completed -->', ROOT), 'Completed · v1.1')

    def test_public_beta_links_its_local_page_without_claiming_a_release(self):
        html = render_release_metadata('<!-- port-release: worms -->', ROOT)
        self.assertNotIn('Stable release', html)
        self.assertEqual(
            render_release_metadata('<!-- port-status: worms -->', ROOT),
            'In development · Public Beta 02',
        )

    def test_worms_beta_opens_its_installation_guide(self):
        html = render_release_metadata('<!-- port-release: worms -->', ROOT)
        self.assertIn('href="worms-3d.html#install"', html)
        self.assertIn('Public Beta 02', html)

    def test_mario_stable_links_to_its_release(self):
        html = render_release_metadata('<!-- port-release: sm64ds -->', ROOT)
        self.assertIn('EstebanPdN/super-mario-64-3ds/releases/tag/v1.0', html)
        self.assertIn('Stable release · v1.0', html)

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
