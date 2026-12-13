## 0.5.2

- **3D models stay offline.** An FBX, DAE or 3DS file can point to textures by URL or path. unbox
  used to let three.js load those, so a model could make a network request when you opened it. Now
  only textures inside the file load, and the rest show as blank.
- **Privacy and permissions** in the README says what unbox does with the network, the vault file
  list, the clipboard and the bundled WebAssembly.
- **CONTRIBUTING.md** says how to report a format and send a change.
