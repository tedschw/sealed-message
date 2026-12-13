# Sealed Message

Sealed Message demonstrates how a messaging service can enforce a list of disallowed keywords while keeping messages private. Messages are encrypted, meaning their contents are scrambled. The service forwards a message only after checking proof that it contains none of the listed words. It can check this proof without reading the message itself.

In the demo, Alice writes a message for Joe and confirms that it follows the service's rules. Her confirmation alone does not allow delivery. If the proof confirms that no prohibited word is present, the encrypted message is passed to Joe, who can decrypt it. If a prohibited word is present, or the proof cannot be verified, delivery is blocked.

A zero-knowledge proof is a way to show that a statement is true without revealing the private information used to check it. In this application, Alice's browser generates a proof of whether her message contains any word from the agreed dictionary, linking that result to the exact encrypted message she wants to send. The Messaging Application checks the proof without reading her message or receiving its secret key, and forwards the message to Joe only when the proof confirms that none of the prohibited words is present.

A working local-browser demonstration with Alice (sender), a The Messaging Application (verifying relay), and Joe (recipient). Alice's click authorizes a real zero-knowledge proof about the encrypted message and the agreed dictionary. The The Messaging Application verifies the evidence without receiving the plaintext or message decryption key. A valid proof of a dictionary match contradicts Alice's no-match assertion and blocks delivery. Joe independently verifies accepted evidence and decrypts the same ciphertext.

![Sealed Message demonstration showing Alice composing a private message, the Messaging Application verifying policy compliance, and Joe receiving and decrypting the accepted message.](public/docs/sealed-message-demo.png)

## Application process flow

The session first establishes a secret encryption key shared by Alice and Joe. Each message then requires a fresh challenge and a proof that binds the dictionary result to the exact encrypted message.

![Sequence diagram showing Alice, the Messaging Application, and Joe establishing keys, verifying the encrypted message, and delivering or blocking it.](public/docs/application-flow.svg)

[Open the full-size diagram](public/docs/application-flow.svg) · [Editable diagram source](docs/application-flow.mmd) · [Regeneration instructions](docs/README.md)

The arrows represent communication between the three browser workers, routed by the page controller. Joe's **Session keys** button shows his ML-KEM public key; the message itself is decrypted with the **shared ChaCha20 session key** that Alice and Joe independently derive. Joe's private ML-KEM key recovers the shared secret used for that derivation.

The The Messaging Application worker learns the dictionary match bit, message length, ciphertext and public session metadata, without receiving the plaintext or secret keys. The page itself displays Alice's input and Joe's output: this is a single-browser role simulation. The dictionary check is literal, and the Groth16 proof and key commitment use classical security assumptions.

## Try it

After installing dependencies with `npm ci`, build and start (or restart) the local application:

```sh
./bin/start
```

Run this from `sealed-message/`, then open <http://127.0.0.1:5173>. The script runs the preview in the background and prints the listening port to stdout; build output goes to stderr. It uses port `5173` by default. To choose another port, run `./bin/start 5174` or set `PORT=5174`. Server logs are written to `.cache/sealed-message/preview.log`.

The desktop view places Alice's phone on the left and Joe's phone on the right, with the Messaging Application's verification view beneath them. Each phone identifies its owner; Alice's phone contains the message input. A large animated spinner between the phones and an activity bar appear while Alice's proof is being created; they show activity rather than an estimated percentage. The main workflow fits the desktop viewport; keys, receipts, tampering tests and detailed explanations open in dialogs. Narrow screens stack the participants vertically.

1. Select **Start session**. The application creates independent participant workers, exchanges an ML-KEM capsule and confirms the same key with Joe's signed acknowledgment.
2. In Alice's chat, choose **Allowed example**, select **Send**, review consent and the linked dictionary, and select **Agree & prove**. The first proof loads approximately 59 MiB of public artifacts. A modern desktop browser took approximately 11 seconds to prove in development; results depend on the device.
3. Choose **Prohibited-word example** and agree again. The benign example about bomb disposal training contains a literal dictionary entry, so the proof is valid and the relay blocks it. This deliberately demonstrates the distinction between word matching and intent.
4. Open **Test tampering** to test ciphertext alteration, a changed result, a substituted policy input, or replay. Altered evidence is re-signed with Alice's legitimate signing key so the proof and protocol checks are tested beyond signature verification.
5. Inspect or download the public receipt: ciphertext, proof, public inputs, dictionary, signed key confirmation and verification outcome. It contains no plaintext, encryption key, witness, matching word, match count or location.

## Exact statement

The circuit proves knowledge of `key[8]` and `message[64]` such that:

```text
Poseidon8(key words) = Joe's confirmed public key commitment
ChaCha20(key, The Messaging Application's nonce, counter=1, padded message) = public ciphertext
message is supported ASCII; bytes after its public length are zero
case-insensitive whole-token membership in the pinned dictionary = match
```

All of these constraints are inside the same circuit. The verifier checks the entire 326-element public input vector against the session and envelope. Merely proving a separately supplied word list or plaintext hash would not establish this relationship.

The Groth16 circuit has 121,891 constraints (Circom `--O1`), 325 public inputs, one public output and 72 private inputs. Public signal order is: match; key commitment; three nonce words; 64 ciphertext bytes; actual length; 256 packed dictionary entries. Key and nonce words are unsigned 32-bit little endian. Dictionary entries are lowercase ASCII encoded as base-128 integers. Empty dictionary slots are zero. The circuit rejects tokens longer than 16 characters instead of truncating them.

## Protocol and trust

- Joe generates an ML-KEM-768 identity and an ML-DSA-65 signing identity. Alice encapsulates to Joe; HKDF-SHA-256 derives a 256-bit ChaCha20 key using a random salt and session domain.
- Joe decapsulates, computes the same Poseidon commitment, and signs the complete session transcript including Alice's signing identity, recipient identity, capsule, policy digest and key commitment. The Messaging Application pins this acknowledgment. Real separate-device deployments also need authenticated identity distribution.
- The Messaging Application issues a fresh random 96-bit ChaCha nonce and 128-bit challenge ID with a five-minute expiration. Alice refuses to encrypt twice under the same key/nonce. An edited or retried message requests a new challenge.
- Alice encrypts one 64-byte padded block with standard ChaCha20, counter 1, produces the proof, and signs the complete canonical envelope with ML-DSA-65. ChaCha20's ciphertext integrity is provided by this mandatory signed envelope; this is not an AEAD API.
- The Messaging Application verifies the pinned session, signature, all public inputs, challenge and proof. Only `valid proof && match == 0 && fresh challenge` permits delivery. An invalid or missing proof establishes no affirmative keyword result.
- Joe verifies the signature, binding and proof before decrypting. Historical tampering audits are explicitly non-delivering. Replay exercises the actual one-use transport decision.

The Messaging Application's worker never receives plaintext or a secret key. The UI controller necessarily has Alice's input and displays Joe's output. All three workers share a single trusted application origin: **this is a participant simulation, not protection against a malicious application operator, browser extension or page script**. No relay backend, persistence, analytics or message upload is implemented. Session keys disappear when the page closes or a session is replaced.

## Boundaries

- Messages: 1–64 printable ASCII bytes, plus TAB/LF/CR; alphanumeric tokens at most 16 characters.
- Dictionary: 1–256 unique public alphanumeric entries, at most 16 characters each, normalized and sorted. Editing it replaces the session and produces a new policy digest.
- The Messaging Application learns one match bit, actual message length, public dictionary, ciphertext and session metadata. Multiple independently authorized policies could reveal more; this demo authorizes one agreed policy per message. It does not implement unrestricted search.
- Literal matching cannot prove that a message directs malicious action, that a sender intends deception, or that general communication is safe. Encoding, euphemisms, secret codes, hidden inner encryption, or colluding sender/recipient can bypass any inference about semantic content. The proof concerns only the defined decryption under the confirmed key.
- **The complete system is not post-quantum secure.** ML-KEM and ML-DSA are PQ components, but Groth16/BN254 and the Poseidon commitment used here have classical security assumptions. A PQ proof backend requires a separate implementation and performance assessment.
- The circuit and protocol are experimental and have not received an independent cryptographic audit. No proprietary EMPIC implementation, data or credentials are used.

## Setup provenance and reproduction

Requires Node 22+, npm, and a desktop browser supporting workers, WebAssembly and Web Crypto. The `bin/start` helper uses Linux process information to restart the local server safely. Run `npm ci`, then `./bin/start` to build and serve the local demo. For live editing, `npm run dev` starts the Vite development server. The checked-in public proof artifacts are sufficient to use the demo without generating new keys. Run `npm run circuit:compile`, then `npm test` for parser, binding and direct circuit witness tests. `node scripts/browser-test.mjs` tests a preview at `http://127.0.0.1:5173` with locally installed Chrome; set `DEMO_URL` to use another origin.

To compile and create a new circuit-specific proving/verification key:

```sh
curl -L --fail -o /tmp/powersOfTau28_hez_final_17.ptau https://circom.info/powersOfTau28_hez_final_17.ptau
PTAU_PATH=/tmp/powersOfTau28_hez_final_17.ptau npm run circuit:build
```

The script verifies the parameter file against the BLAKE2b-512 digest published in the [snarkjs documentation](https://github.com/iden3/snarkjs), generates Groth16 circuit-specific keys, adds fresh OS-random entropy without logging or persisting it, exports the verification key, and splits the proving key into 8 MiB files. The public manifest records the circuit SHA-256, complete artifact digests and every chunk digest. The browser checks downloaded bytes before using them. These hashes detect inconsistent downloads; their authenticity depends on trusting the application and manifest distribution.

This uses the public Hermez Powers of Tau 17 ceremony plus a fresh **local circuit-specific contribution**. Soundness assumes the setup environment discarded the contribution secret. It is a demo setup, not an independently operated multi-party phase-two ceremony. Regenerating keys changes the manifest and verifier; deploy all artifacts together. Do not publish a private witness or setup entropy.

The RFC 8439 ChaCha20 circuit was implemented independently for this demo and cross-checked against Noble. The Poseidon circuit comes from circomlib. No Reclaim circuit source is included.

## Files

- `circuits/policy.circom`: encryption, canonical message format, key commitment and dictionary predicate.
- `src/role.worker.js`: role-scoped key exchange, challenges, proving, verification and decryption.
- `src/protocol.js`: canonical serialization, parser, policy digest and public-input binding.
- `src/proof.js`: checked artifact loading and snarkjs integration.
- `tests/`: boundary and adversarial witness/public-input tests.
- `scripts/browser-test.mjs`: actual browser proof, decryption and adversarial checks.
- `public/proof/manifest.json`: setup and artifact provenance.

Project source is GPL-3.0-or-later, consistent with snarkjs/circomlib use. See LICENSE and THIRD_PARTY_NOTICES.md. Dependencies and lockfile are pinned; no automatic dependency upgrades run in the app. The static deployment contains no Node server or npm development tooling. Circomlibjs's unused Ethereum dependency tree includes legacy advisory findings; its wallet, provider and elliptic-signature APIs are not used in this application. Treat independent review as necessary before adapting this research demo for sensitive messages.
