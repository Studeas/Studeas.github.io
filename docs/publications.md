# Publication sources

Dr. Grasp-RL is displayed on the homepage. To temporarily hide a publication while retaining its metadata and media, set `"hidden": true` in `src/data/publications.json`; remove that flag or set it to `false` to restore the entry.

The two arXiv entries added on 2026-11-26 use the titles, author order, year and project links from the papers. Both are labelled arXiv preprints; no conference acceptance is implied.

| Entry | Metadata | Local figure | Original figure |
| --- | --- | --- | --- |
| AsymEEF | https://arxiv.org/abs/2611.20557 | `public/publications/asymeef.png` | https://arxiv.org/html/2611.20557v1/teaser-v2.png |
| Dr. Grasp-RL | https://arxiv.org/abs/2611.29610 | `public/publications/dr-grasp-rl.png` | https://arxiv.org/html/2611.29610v1/teaser_fig.png |

AsymEEF marks Xiaokang Sun and Ningyue Wang as equal contributors in its HTML author affiliations. Their names retain the existing site's asterisk convention. Original figure files are stored locally without recompression.

Dex-Eval uses the title and author order from the linked OpenReview record (`https://openreview.net/forum?id=BodnUvLpnI`). Its current status, supplied by the author on 2026-12-01, is double-blind review following resubmission to ICRA. The homepage displays only `Under Double-Blind Review, 2026`; the linked record is an earlier public version.

## Animated publication previews

The homepage uses muted, inline, looping MP4 previews in `public/publications/previews/`. `sources.json` records the official source URLs, original/output SHA-256 hashes and encoding settings. The original static figures remain as fallback images. Attention-based HAPPO stays static.

| Preview | Source selection | Playback | Duration | Video size |
| --- | --- | --- | --- | --- |
| UniOcc | Official homepage background, cropped to the occupied road region | 1× | 17.29 s | 4.36 MB |
| AsymEEF | All six Real-world Demonstrations: Toy Sorting, Handover, Motherboard, CPU Installation, Screwdriver Bit, Laptop & Mouse | Concatenated, 4× original footage speed | 34.67 s | 2.01 MB |
| Dr. Grasp-RL | Five physical robot demos: Cup 01, Camera 01, Duck 02, Shovel 01, UMI grip 02 | Concatenated, 5× original footage speed | 37.00 s | 4.39 MB |
| Dex-Eval | Four real-world evaluation excerpts from the author-provided `ICRA27_2491_dexeval.mp4`: grasping, selection among 3 objects, selection among 6 objects, and water pouring | Source video's 10× speed, no further acceleration | 11.08 s | 1.38 MB |

Dex-Eval uses source intervals 64.5–67.5 s, 70.2–72.8 s, 76.7–79.5 s, and 82.2–84.9 s. Each excerpt is cropped to x=800, y=220, width=1056, height=660, focusing on the physical arm, hand and manipulated objects, then resized to 640×400. The poster and static fallback are taken from the first frame of the resulting preview. The original submission video is unchanged and is not published with the website.

AsymEEF originals were reused from the local project; their fingerprinted filenames and order match the live `media-files.js` and `data.js`. The source files were not modified. All derivatives use H.264, 24 fps, yuv420p, no audio, and MP4 faststart. Dr. Grasp-RL and AsymEEF use CRF 20; UniOcc uses CRF 23 to limit the size of its detailed point-cloud footage. AsymEEF remains 640×360; the other two previews are 640×400.

UniOcc crops the original 1920×1080 frame to x=400, y=380, width=1120, height=700, removing the empty area above the road and the outer margins. Dr. Grasp-RL concatenates five complete clips from the official `media/realworld/catalog.json`. Each is autorotated and cropped around the hand and object before accelerating 5×; the camera, duck, and UMI crops move upward during the final lift to keep the grasped object visible. Exact source files, crop expressions, original hashes and output hashes are recorded per clip in `sources.json`. The Dr. Grasp poster is taken at output time 4 s; the others are at 0.5 s.

UniOcc is reused under the official site's MIT permission notice (Copyright 2025 Yuping Wang); see the source homepage for the full license.

`PublicationPreview.jsx` loads the video source near the viewport, plays while nearby and the tab is visible, and pauses offscreen. Previews are visual-only: no pause/play buttons, native controls, picture-in-picture or click behavior. Reduced-motion preferences show a static poster and skip video loading. Video load errors fall back to the original figure. All videos, posters and static thumbnails use `object-cover` with no padding, filling the rounded 16:10 window edge to edge. The HAPPO thumbnail is a derivative PNG that trims only the outer white margin; the original remains untouched.

### Reproduce derivatives

Install FFmpeg/ffprobe. Download the twelve source MP4s listed under `clips` in `previews/sources.json` into one directory, using each clip's `url` and local `file` name. The manifest is also the encoding/crop configuration read by the builder. Then run:

```sh
python3 scripts/build-publication-previews.py /absolute/path/to/source-directory
npm run build
```

To rebuild only selected videos, add `--only dr-grasp-rl uniocc`. The builder updates output duration, size and source/output hashes after encoding.

For Dex-Eval, keep `ICRA27_2491_dexeval.mp4` in the source directory and run `python3 scripts/build-publication-previews.py /absolute/path/to/source-directory --only dex-eval`. Its manifest records the source time ranges and SHA-256 so the excerpts can be reproduced.

Browser checks should confirm timeline advancement (not just a loaded poster), muted looping inline playback, absence of playback controls, offscreen pause, mobile layout and static fallback.
