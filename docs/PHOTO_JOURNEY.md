# Photo Journey

Open Social Posts → Photo Journey with a writable owner session. Select 2–12 JPEG, PNG or WebP images in chronological order. Use one clear portrait per photo, with similar framing across adjacent shots. Use the arrows to reorder. Review each pair, scrub the timeline and choose Dissolve if a face changes shape unnaturally. The transition choice travels with the outgoing photo.

Age or year labels, a title, optional Jumping Jax text and a music file are editable. Music loops and fades out. Make MP4 records the 720 × 1280 preview in real time. Keep this tab visible. Use a recent MP4-capable browser. Local downloads use the browser's codecs. If saving exceeds 3.9 MB, shorten the journey. The editor has no project autosave.

Auto-select scans up to 1,000 photos locally. It uses EXIF capture dates or file dates, compares sharpness and exposure, removes visually similar frames, and spreads up to 12 picks across the timeline. Use a single-subject album. It does not identify a person. Review the picks and dates before replacing a timeline. Reordering or removing an endpoint discards the associated AI transition.

Local effects, facial coordinates and music stay in browser memory. Cinematic AI requires separate approval for every pair, including redos. It sends two reformatted JPEGs through the owner API to [Seedance 1 Pro on Replicate](https://replicate.com/bytedance/seedance-1-pro/api/schema) as image and last_frame_image. The fixed birthday campaign prompt is screened before generation. Each 720p, five-second render is estimated at $0.30 at the reviewed price. No automatic generation retries. Keep the editor open while it polls for the result. A network interruption can leave a billable render at Replicate. Check provider activity before trying again. Only the rendered MP4, title, caption and permission confirmation go to the server on Save reel draft. The server verifies the owner session and origin, limits submissions, converts the recording to H.264 with optional AAC and stores the result in the public social-media bucket. Anyone with the media URL can access it. The draft targets Facebook and Instagram reels. Saving does not schedule or publish a post.

## What Echoes discloses

- [Growing videos](https://your-echoes.com/blog/age-morphing-video) use consecutive start and end photographs. Each transition runs about five seconds. Users review individual clips and can remake them before assembly with music, titles and an opening. Classic animation also accommodates groups. They support multiple output shapes.
- [Echoes](https://your-echoes.com/) offers automated selection and ordering from up to 1,000 photos, an AI opening and retries.
- [Privacy disclosures](https://your-echoes.com/privacy) describe third-party video generation, optional provider fallback, AWS for album selection and identity assistance, and Anthropic for tasks including animation direction, retry instructions and short highlights. Providers listed include Runway, Atlas Cloud, Higgsfield, Kling, MiniMax and KIE AI. Exact routing, prompts and model settings are undisclosed. This review used public information without a paid render.

## Implementation and checks

This editor uses local face detection and 68 landmarks from the tiny Face API models. It triangulates the midpoint of each pair of landmark sets, then interpolates the corresponding vertices and samples both images in WebGL. The local mesh cannot synthesize new poses or predict future appearances. Missing or multiple detections and unsupported graphics use a dissolve. Upscaling and automatic highlights are outside this version.

Run the normal dev or prebuild command to stage the two local models and compressed venue encoder. Run `node --import tsx --test src/lib/social-posts/{photo-journey,play-scene}.test.mts` for geometry and scene regression tests. For browser acceptance, check a portrait pair, a nonportrait, reordering, a cancelled recording and both silent and music exports. Verify a draft only with cleared media. Verify anonymous and read-only users cannot save.
