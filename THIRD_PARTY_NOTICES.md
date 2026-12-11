# Third-party code

- Three.js 0.180.0: the unmodified browser modules and their MIT license are in
  [static/vendor/three](static/vendor/three). Its README records the source URLs.
- @noble/hashes 2.5.0: the hosted password implementation uses its standard
  PBKDF2 implementation when the platform limits native Web Crypto. The
  [pinned package](https://www.npmjs.com/package/@noble/hashes/v/2.5.0) is MIT
  licensed, copyright 2022 Paul Miller. The build includes its complete license
  in the generated Worker. The dependency and integrity are pinned in the lockfile.
- esbuild 0.28.2 is a build tool under the MIT license and is not included as
  runtime application code. Python dependencies retain their package licenses.

The project’s weapon models, hands, room, animations, game logic, and generated
sounds are original work. Gameplay references are recorded in SPEC.md; no
Call of Duty models, textures, animations, or sound files are distributed.
