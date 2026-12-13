# Third-party software

This project is licensed GPL-3.0-or-later. Copyright 2026 Sealed Message contributors.

The distributed application uses these packages; exact versions and transitive dependencies are recorded in package-lock.json. Copyrights, source and licenses remain with their respective authors.

| Package | Version | License | Source |
| --- | --- | --- | --- |
| snarkjs | 0.7.6 | GPL-3.0 | https://github.com/iden3/snarkjs |
| circomlib / circomlibjs | 2.0.5 / 0.1.7 | GPL-3.0 | https://github.com/iden3/circomlib / https://github.com/iden3/circomlibjs |
| ffjavascript | 0.3.1 (also 0.2.63 transitively) | GPL-3.0 | https://github.com/iden3/ffjavascript |
| @noble/post-quantum | 0.5.4 | MIT | https://github.com/paulmillr/noble-post-quantum |
| @noble/ciphers | 1.3.0 | MIT | https://github.com/paulmillr/noble-ciphers |
| buffer | 6.0.3 | MIT | https://github.com/feross/buffer |

Build tools: Circom compiler via circom2 0.2.22 (compiler 2.2.2), Vite and Playwright. The public Hermez Powers of Tau parameters are referenced by the artifact manifest and the snarkjs project. The setup contribution here is local to the demo.

The application source archive is served with the demo. Dependency source, licenses and notices are available in the exact npm package distributions referenced by the lockfile and the repositories above.
