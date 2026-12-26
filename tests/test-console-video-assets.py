"""Verify that mobile playback never needs to crop a paired recording in an SVG."""
from pathlib import Path
import json
import re
import subprocess

root = Path(__file__).resolve().parents[1]
source = (root / 'src/features/collection/dual.js').read_text()
files = sorted(set(re.findall(r"'(captures/[^']+\.mp4)'", source)))
assert len(files) == 7
for name in files:
    paired = root / 'public/assets' / name
    poster = paired.with_suffix('.webp')
    assert poster.is_file(), f'Missing fallback: {poster}'
    assert str(poster.relative_to(root / 'public/assets')) in source, poster
    durations, scales, timelines = [], set(), set()
    for side, width in [('top', 400), ('bottom', 320)]:
        path = paired.with_name(paired.stem + '-' + side + '.mp4')
        metadata = json.loads(subprocess.check_output([
            'ffprobe', '-v', 'error', '-show_streams', '-show_format', '-of', 'json', str(path)
        ]))
        stream = metadata['streams'][0]
        assert len(metadata['streams']) == 1, f'{path}: unexpected audio track'
        scale = stream['height'] // 240
        assert scale in (1, 2) and (stream['width'], stream['height']) == (width * scale, 240 * scale), path
        scales.add(scale)
        assert stream['sample_aspect_ratio'] == '1:1', path
        assert stream['codec_name'] == 'h264' and stream['pix_fmt'] == 'yuv420p', path
        assert float(stream['start_time']) == 0 and int(stream['nb_frames']) > 1, path
        timelines.add((stream['nb_frames'], stream['avg_frame_rate'], stream['duration']))
        durations.append(float(metadata['format']['duration']))
    assert len(timelines) == 1, f'{name}: frame count, rate or duration differ'
    assert len(scales) == 1, f'{name}: mismatched pair scale'
    assert abs(durations[0] - durations[1]) < .04, name
print('PASS: seven synchronized pairs, separate 400×240 / 320×240 frames (or 2×), square pixels, no audio.')
