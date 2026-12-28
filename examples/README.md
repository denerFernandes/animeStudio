# Examples

The videos, scenes and characters of the project. Every video is rendered from a script in this folder;
the [documentation site](https://denerfernandes.github.io/animeStudio/) has them as a gallery. The files themselves
are not in the repository (`*.mp4` is git-ignored): they are on YouTube or attached to a release.

## Videos

[`getting-started`](getting-started) is the tutorial "Your first cartoon" (2:40, [YouTube](https://youtu.be/NhwuAEDXeuY)): from an
empty folder to a cartoon with voices, asking Claude Code for it. Maya presents it, and every element on
screen appears on the word she says (from the voice's character timings). The cartoon it makes is
[`cartoon/make.mjs`](getting-started/cartoon/make.mjs), a scene of two friends at a bus stop in the three
versions of the lesson. `pnpm tutorial` renders the video and its subtitles (`.srt`);
`narration.mjs` generates the voices.

[`story-0.5`](story-0.5) is "Out of Line", a 3-minute short film ([YouTube](https://youtu.be/uuXYDwaCGdM)):
a doodle girl chases her dog through the worlds of the engine, and every world redraws her in its own
style. Voices, score and sound effects are generated with ElevenLabs (`eleven.ts`, cached); the
synthesized score in `sound.ts` is the offline fallback. `pnpm story:0.5` renders it.

[`examples/promo-0.4`](promo-0.4) is the 0.4 promo (1920 × 1080, 53 s): sixteen shots cut on
the music's beats (`beats.ts` finds the tempo and the downbeat of the track with ffmpeg), from an
anime clash with afterimages and a silhouette impact frame to the anime faces and chibi, walks and
falls, lip sync, props in hand, rigid bodies, the effects library, the creature parade, deformers,
compositing, `toon video`, the tools and the end card. `pnpm promo:0.4` renders it with `renderVideo`.

[`examples/motion-0.7`](motion-0.7) is a 30-second video of the motion-quality work
([mp4](https://github.com/denerFernandes/animeStudio/releases/download/v0.7.0/animestudio-motion-0.7.mp4)): foot locking shown as the same slow dog walk before and
after, with a print left where each paw comes down; spring easing next to a plain `easeOut`; and
`toon check` catching a dog that turns round mid-walk, its real report on screen.
`npx tsx examples/motion-0.7/build.ts video` renders it.

[`examples/promo`](promo) is the first promo, a 16:9 promo (1920 × 1080, 29 s) of the engine's main features,
one shot each: characters built from a short description (`cartoonCharacter`) turning through their
drawn angles, emotions and lip sync from an ElevenLabs voice's timestamps, personality walks, rigid
bodies and cartoon FX (a punch, a K.O.), lighting with cel shading and a camera push-in, and the end
card. Every shot is a plain scene document written in TypeScript (`shots.ts`); it renders without a
browser (`frameToSVG` → `rsvg-convert` → ffmpeg):

```bash
pnpm promo                                          # examples/promo/animestudio-promo.mp4 (needs rsvg-convert, ffmpeg, ImageMagick)
npx tsx examples/promo/render.ts preview 2:2.6,4:3  # contact sheet of shot:time frames
npx tsx examples/promo/sound.ts                     # voice, effects and music (cached in audio/; ELEVENLABS_API_SECRET in .env.test)
```

[`examples/whats-new-0.3`](whats-new-0.3) is the same kind of video for a release: what
changed in 0.3, with the promo's cast, sets and sounds. It writes a scene per shot and a sequence,
and renders them with `toon video`'s `renderVideo`, one music track carried across the shots with
`sound.from` (`pnpm whats-new` → `examples/whats-new-0.3/whats-new.mp4`;
`npx tsx examples/whats-new-0.3/build.ts preview 1.5,9,16.8` for a contact sheet).
[`examples/whats-new`](whats-new) is 0.2's.

[`desktop-demo`](desktop-demo) walks through animeStudio Desktop with "The Queue", a city short made in
the app. It is the app's own UI, recorded with a script (see its [README](desktop-demo/README.md);
[mp4](https://github.com/denerFernandes/animeStudio/releases/download/v0.6.2/animestudio-desktop-demo.mp4)).

## Scenes and characters

- [`characters`](characters) and [`scenes`](scenes): "Pip", a character authored in code, and the "hello" scene (`pnpm examples` rebuilds them, with the audio from macOS `say` and the lip sync cues).
- [`anime-0.4`](anime-0.4): one short scene per anime feature.
- [`matrix`](matrix): digital rain with a character made of code, built only from documented scene features.
- [`robot-chicken`](robot-chicken): "Tinpeck", a chicken with the kit's robot trim, and its model sheet.

## Voices, sounds and licences

- **Example voices and sounds** were generated for this project, not taken from elsewhere:
  - `scenes/audio/*.wav` — the hello scene's three lines, spoken by macOS's `say`
    text-to-speech and converted with ffmpeg by `pnpm examples` (see
    [`examples/build.ts`](build.ts); the `*.cues.json` next to them are lip sync cues
    computed from those files).
  - `examples/promo/audio/*.mp3` — Maya's line, the effects and the music bed of the promo
    (also used by `examples/whats-new`), generated with the ElevenLabs text-to-speech and
    sound-generation APIs from the voice and prompts listed in
    [`examples/promo/sound.ts`](promo/sound.ts). The terms of those services apply to
    their output; see them (and `sound.ts`) before reusing these files outside the project.
  - `examples/desktop-demo/project/audio/*.mp3` — the sound effects and the music of "The
    Queue", generated with the ElevenLabs sound-generation and music APIs from the prompts in
    [`examples/desktop-demo/story/sound.ts`](desktop-demo/story/sound.ts), and
    `examples/desktop-demo/audio/` — the demo video's narration, from the ElevenLabs
    text-to-speech API. The same terms apply.
  - `examples/getting-started/audio/*.mp3` — the tutorial's narration and the two lines of its
    cartoon, from the ElevenLabs text-to-speech API with the stock voices named in
    [`narration.json`](getting-started/narration.json). The same terms apply.
- **What you render is your responsibility**: animeStudio draws whatever characters, voices and
  music you give it. Make sure you have the rights to the characters, voices (real people's
  voices included), music and other material in your scenes, and to publish the videos you make.
