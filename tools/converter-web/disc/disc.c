// What reading a GameCube disc in the browser needs in WebAssembly: Zstandard
// (zstd's own decoder), the padding that RVZ stores as a seed, and SHA-256.
// public/converter/disc.js holds the rest of the RVZ reader.
#include <emscripten.h>
#include <stdint.h>
#include <stdlib.h>
#include <string.h>
#include <zstd.h>

#define API EMSCRIPTEN_KEEPALIVE

static uint32_t be32(const uint8_t* p) { return (uint32_t)p[0] << 24 | p[1] << 16 | p[2] << 8 | p[3]; }

// Bytes written, or -1.
API int unzstd(const uint8_t* in, size_t size, uint8_t* out, size_t room) {
    const size_t n = ZSTD_decompress(out, room, in, size);
    return ZSTD_isError(n) ? -1 : (int)n;
}

enum { K = 521, J = 32, SEED = 17, BLOCK = 0x8000 };

static void step(uint32_t* b) {
    for (int i = 0; i < J; ++i) b[i] ^= b[i + K - J];
    for (int i = J; i < K; ++i) b[i] ^= b[i - J];
}

// The padding Nintendo's tools put between files, `at` bytes into its block.
static void padding(const uint8_t* seed, uint32_t at, uint8_t* out, uint32_t size) {
    uint32_t b[K];
    for (int i = 0; i < SEED; ++i) b[i] = be32(seed + i * 4);
    for (int i = SEED; i < K; ++i) b[i] = b[i - 17] << 23 ^ b[i - 16] >> 9 ^ b[i - 1];
    for (int i = 0; i < K; ++i) b[i] = __builtin_bswap32((b[i] & 0xff00ffff) | (b[i] >> 2 & 0x00ff0000));
    for (int i = 0; i < 4; ++i) step(b);
    for (; at >= sizeof b; at -= sizeof b) step(b);
    while (size) {
        const uint32_t n = size < sizeof b - at ? size : sizeof b - at;
        memcpy(out, (const uint8_t*)b + at, n);
        out += n;
        size -= n;
        at = 0;
        step(b);
    }
}

// Expands a packed group that starts at `disc` (its offset, modulo BLOCK) to exactly `room` bytes.
API int unpack(const uint8_t* in, uint32_t size, uint8_t* out, uint32_t room, uint32_t disc) {
    uint32_t at = 0, done = 0;
    while (done < room) {
        if (size - at < 4) return -1;
        const uint32_t word = be32(in + at), n = word & 0x7fffffff;
        at += 4;
        if (n > room - done) return -1;
        if (word >> 31) {
            if (size - at < SEED * 4) return -1;
            padding(in + at, (disc + done) % BLOCK, out + done, n);
            at += SEED * 4;
        } else {
            if (n > size - at) return -1;
            memcpy(out + done, in + at, n);
            at += n;
        }
        done += n;
    }
    return (int)done;
}

typedef struct { uint32_t h[8]; uint64_t size; uint8_t tail[64]; } Sha;
static const uint32_t k256[64] = {
    0x428a2f98,0x71374491,0xb5c0fbcf,0xe9b5dba5,0x3956c25b,0x59f111f1,0x923f82a4,0xab1c5ed5,0xd807aa98,0x12835b01,0x243185be,0x550c7dc3,0x72be5d74,0x80deb1fe,0x9bdc06a7,0xc19bf174,
    0xe49b69c1,0xefbe4786,0x0fc19dc6,0x240ca1cc,0x2de92c6f,0x4a7484aa,0x5cb0a9dc,0x76f988da,0x983e5152,0xa831c66d,0xb00327c8,0xbf597fc7,0xc6e00bf3,0xd5a79147,0x06ca6351,0x14292967,
    0x27b70a85,0x2e1b2138,0x4d2c6dfc,0x53380d13,0x650a7354,0x766a0abb,0x81c2c92e,0x92722c85,0xa2bfe8a1,0xa81a664b,0xc24b8b70,0xc76c51a3,0xd192e819,0xd6990624,0xf40e3585,0x106aa070,
    0x19a4c116,0x1e376c08,0x2748774c,0x34b0bcb5,0x391c0cb3,0x4ed8aa4a,0x5b9cca4f,0x682e6ff3,0x748f82ee,0x78a5636f,0x84c87814,0x8cc70208,0x90befffa,0xa4506ceb,0xbef9a3f7,0xc67178f2};

static uint32_t ror(uint32_t v, int n) { return v >> n | v << (32 - n); }
static void block(Sha* s, const uint8_t* p) {
    uint32_t w[64], v[8];
    for (int i = 0; i < 16; ++i) w[i] = be32(p + i * 4);
    for (int i = 16; i < 64; ++i)
        w[i] = w[i - 16] + w[i - 7] + (ror(w[i - 15], 7) ^ ror(w[i - 15], 18) ^ w[i - 15] >> 3) +
               (ror(w[i - 2], 17) ^ ror(w[i - 2], 19) ^ w[i - 2] >> 10);
    memcpy(v, s->h, sizeof v);
    for (int i = 0; i < 64; ++i) {
        const uint32_t a = v[7] + (ror(v[4], 6) ^ ror(v[4], 11) ^ ror(v[4], 25)) + ((v[4] & v[5]) ^ (~v[4] & v[6])) + k256[i] + w[i];
        const uint32_t b = (ror(v[0], 2) ^ ror(v[0], 13) ^ ror(v[0], 22)) + ((v[0] & v[1]) ^ (v[0] & v[2]) ^ (v[1] & v[2]));
        v[7] = v[6]; v[6] = v[5]; v[5] = v[4]; v[4] = v[3] + a; v[3] = v[2]; v[2] = v[1]; v[1] = v[0]; v[0] = a + b;
    }
    for (int i = 0; i < 8; ++i) s->h[i] += v[i];
}

API Sha* shaNew(void) {
    static const uint32_t first[8] = {0x6a09e667,0xbb67ae85,0x3c6ef372,0xa54ff53a,0x510e527f,0x9b05688c,0x1f83d9ab,0x5be0cd19};
    Sha* s = calloc(1, sizeof *s);
    memcpy(s->h, first, sizeof first);
    return s;
}
API void shaAdd(Sha* s, const uint8_t* p, size_t n) {
    size_t held = s->size % 64;
    s->size += n;
    if (held) {
        const size_t take = n < 64 - held ? n : 64 - held;
        memcpy(s->tail + held, p, take);
        p += take; n -= take; held += take;
        if (held < 64) return;
        block(s, s->tail);
    }
    for (; n >= 64; p += 64, n -= 64) block(s, p);
    memcpy(s->tail, p, n);
}
// Writes the 32 bytes to `out` and frees `s`.
API void shaEnd(Sha* s, uint8_t* out) {
    const uint64_t bits = s->size * 8;
    uint8_t end[72] = {0x80};
    const size_t held = s->size % 64, fill = (held < 56 ? 56 : 120) - held;
    for (int i = 0; i < 8; ++i) end[fill + i] = bits >> (56 - i * 8);
    shaAdd(s, end, fill + 8);
    for (int i = 0; i < 32; ++i) out[i] = s->h[i / 4] >> (24 - i % 4 * 8);
    free(s);
}
