"""Build cropped, accelerated previews from the recorded source clips."""

import argparse
import hashlib
import json
from pathlib import Path
import subprocess
import tempfile

root = Path(__file__).resolve().parents[1]
out = root / 'public/publications/previews'
manifest_path = out / 'sources.json'
manifest = json.loads(manifest_path.read_text())

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('source_dir', type=Path)
parser.add_argument('--only', nargs='+', choices=[item['name'] for item in manifest['previews']])
args = parser.parse_args()
source_dir = args.source_dir.resolve()


def run(*args):
    subprocess.run(['ffmpeg', '-y', '-hide_banner', '-loglevel', 'error', *map(str, args)], check=True)


def sha256(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


for item in manifest['previews']:
    if args.only and item['name'] not in args.only:
        continue
    encoding = item['encoding']
    with tempfile.TemporaryDirectory(prefix='publication-preview-') as temporary:
        directory = Path(temporary)
        segments = []
        for index, clip in enumerate(item['clips']):
            source = source_dir / clip['file']
            input_options = []
            if 'start_seconds' in clip:
                input_options.extend(['-ss', clip['start_seconds']])
            if 'end_seconds' in clip:
                duration = clip['end_seconds'] - clip.get('start_seconds', 0)
                if duration <= 0:
                    raise ValueError(f'Invalid time range for {source.name}')
                input_options.extend(['-t', duration])
            filters = []
            if crop := clip.get('crop'):
                filters.append(f"crop={crop['width']}:{crop['height']}:{crop['x']}:'{crop['y']}'")
            filters.extend([
                f"setpts=(PTS-STARTPTS)/{item['speed']}",
                f"scale={encoding['width']}:{encoding['height']}:flags=lanczos",
                f"fps={encoding['fps']}",
                'setsar=1',
            ])
            segment = directory / f'{index}.mp4'
            run(*input_options, '-i', source, '-vf', ','.join(filters), '-an', '-c:v', 'libx264',
                '-preset', 'slow', '-crf', encoding['crf'], '-pix_fmt', 'yuv420p', segment)
            clip['source_sha256'] = sha256(source)
            segments.append(segment)

        # Normalize clips before joining: recordings differ in resolution and rotation.
        concat = directory / 'concat.txt'
        concat.write_text(''.join(f"file '{segment.name}'\n" for segment in segments))
        destination = out / item['output']
        run('-f', 'concat', '-safe', '0', '-i', concat, '-c', 'copy',
            '-movflags', '+faststart', destination)
        run('-ss', item['poster_time_seconds'], '-i', destination, '-frames:v', '1',
            '-q:v', '2', destination.with_suffix('.jpg'))
        info = json.loads(subprocess.check_output([
            'ffprobe', '-v', 'error', '-show_entries', 'format=duration,size',
            '-of', 'json', str(destination),
        ]))['format']
        item['output_sha256'] = sha256(destination)
        item['duration_seconds'] = float(info['duration'])
        item['size_bytes'] = int(info['size'])
        print(item['name'], info, flush=True)

manifest_path.write_text(json.dumps(manifest, indent=2) + '\n')
if not args.only:
    # Preserve the original HAPPO figure and trim only its outer white margin.
    run('-i', root / 'public/GRF2.png', '-vf', 'crop=720:460:19:25',
        '-frames:v', '1', out / 'attention.png')
