import { buildBn128 } from 'ffjavascript';
// Keep setup and tests bounded on large shared hosts; verification reuses it.
globalThis.curve_bn128 = await buildBn128(true);
